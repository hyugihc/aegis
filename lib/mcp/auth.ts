import type { NextRequest } from "next/server";
import {
  checkServerFirestoreAllowed,
  recordServerFirestoreOp,
} from "@/lib/firebase-quota-guard-server";
import { getAdminFirestore } from "@/lib/mcp/firebase-admin";
import {
  MCP_CACHE_TTL,
  mcpCacheGet,
  mcpCacheInvalidateKey,
  mcpCacheSet,
} from "@/lib/mcp/cache";
import {
  getRawProfileDocCached,
  primeProfileCache,
  resolveEffectiveUserId,
} from "@/lib/mcp/portfolio-service";

export const mcpCorsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-API-Key, X-User-Id, Last-Event-ID, Mcp-Session-Id, Accept",
  "Access-Control-Expose-Headers": "Content-Type, Authorization, Mcp-Session-Id",
};

interface McpSettingsShape {
  enabled?: boolean;
  apiKey?: unknown;
}

function extractMcpSettings(rawData: Record<string, unknown> | null): McpSettingsShape | undefined {
  const settings = rawData?.settings;
  if (!settings || typeof settings !== "object") return undefined;
  const mcp = (settings as Record<string, unknown>).mcp;
  if (!mcp || typeof mcp !== "object") return undefined;
  return mcp as McpSettingsShape;
}

export async function resolveMcpUserAndAuth(
  request: NextRequest,
): Promise<{ authenticated: boolean; userId: string; error?: string }> {
  const authHeader = request.headers.get("authorization");
  const bearerToken = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const xApiKey = request.headers.get("x-api-key")?.trim();
  const url = new URL(request.url);
  const queryToken = (url.searchParams.get("key") || url.searchParams.get("apiKey") || "").trim();
  const queryUserId = (url.searchParams.get("userId") || request.headers.get("x-user-id") || "").trim();

  const providedToken = bearerToken || xApiKey || queryToken;
  const configuredSecret = process.env.AEGIS_MCP_API_KEY?.trim();
  const defaultUserId = process.env.AEGIS_DEFAULT_USER_ID?.trim();
  const candidateUserId = queryUserId || defaultUserId || "";
  const adminDb = getAdminFirestore();

  // 1. Server-level env secret override if configured
  if (configuredSecret) {
    if (!providedToken) {
      return {
        authenticated: false,
        userId: "",
        error: "Missing API key. Provide via 'Authorization: Bearer <key>', 'x-api-key', or '?key=<key>'.",
      };
    }
    if (providedToken !== configuredSecret) {
      return { authenticated: false, userId: "", error: "Invalid API key provided." };
    }
    if (!candidateUserId) {
      return {
        authenticated: false,
        userId: "",
        error: "Authenticated, but no userId provided. Add '?userId=<your_uid_or_email>' to the URL.",
      };
    }
    return { authenticated: true, userId: candidateUserId };
  }

  // 2. Check user profile MCP settings in Firestore Admin SDK
  if (adminDb) {
    try {
      if (candidateUserId) {
        const effectiveId = await resolveEffectiveUserId(adminDb, candidateUserId);
        const profileData = await getRawProfileDocCached(adminDb, effectiveId);
        if (profileData.exists) {
          const mcpSettings = extractMcpSettings(profileData.rawData);
          if (mcpSettings?.enabled === false) {
            return {
              authenticated: false,
              userId: "",
              error: "MCP connector is disabled for this account in Aegis Settings -> AI Connectors (MCP).",
            };
          }
          const userMcpKey = String(mcpSettings?.apiKey ?? "").trim();
          if (userMcpKey) {
            if (!providedToken) {
              return {
                authenticated: false,
                userId: "",
                error: "MCP Secret Key required. Pass 'Authorization: Bearer <key>', 'X-API-Key', or '?key=<key>'.",
              };
            }
            if (providedToken !== userMcpKey) {
              return { authenticated: false, userId: "", error: "Invalid Aegis MCP Secret Key." };
            }
            return { authenticated: true, userId: effectiveId };
          }
          return { authenticated: true, userId: effectiveId };
        }
      }

      if (providedToken) {
        const tokenCacheKey = `tok:${providedToken}`;
        const cachedUserId = mcpCacheGet<string>(tokenCacheKey);
        if (cachedUserId) {
          const cachedProfile = await getRawProfileDocCached(adminDb, cachedUserId);
          const mcpSettings = extractMcpSettings(cachedProfile.rawData);
          const userMcpKey = String(mcpSettings?.apiKey ?? "").trim();
          if (cachedProfile.exists && userMcpKey === providedToken) {
            if (mcpSettings?.enabled === false) {
              return { authenticated: false, userId: "", error: "MCP connector is disabled for this account." };
            }
            return { authenticated: true, userId: cachedUserId };
          }
          mcpCacheInvalidateKey(tokenCacheKey);
        }

        const guard = checkServerFirestoreAllowed("read", 1, "mcp:auth:listUsers");
        if (!guard.allowed) {
          return {
            authenticated: false,
            userId: "",
            error: guard.reason || "MCP Firestore access blocked by Quota Guard.",
          };
        }

        const usersSnap = await adminDb.collection("users").select().limit(20).get();
        recordServerFirestoreOp("read", Math.max(1, usersSnap.size));
        if (!usersSnap.empty) {
          const profileRefs = usersSnap.docs.map((uDoc) =>
            uDoc.ref.collection("aegis_profile").doc("main"),
          );
          const profileGuard = checkServerFirestoreAllowed("read", profileRefs.length, "mcp:auth:getProfiles");
          if (!profileGuard.allowed) {
            return {
              authenticated: false,
              userId: "",
              error: profileGuard.reason || "MCP Firestore access blocked by Quota Guard.",
            };
          }
          const profileSnaps = await adminDb.getAll(...profileRefs);
          recordServerFirestoreOp("read", profileRefs.length);

          for (let i = 0; i < profileSnaps.length; i++) {
            const profileSnap = profileSnaps[i];
            const uDocId = usersSnap.docs[i].id;
            if (!profileSnap.exists) continue;

            const raw = (profileSnap.data() as Record<string, unknown>) ?? {};
            primeProfileCache(uDocId, true, raw);

            const mcpSettings = extractMcpSettings(raw);
            const userMcpKey = String(mcpSettings?.apiKey ?? "").trim();
            if (userMcpKey && userMcpKey === providedToken) {
              if (mcpSettings?.enabled === false) {
                return { authenticated: false, userId: "", error: "MCP connector is disabled for this account." };
              }
              mcpCacheSet(tokenCacheKey, uDocId, MCP_CACHE_TTL.AUTH_TOKEN_USER);
              return { authenticated: true, userId: uDocId };
            }
          }
        }
      }
    } catch (err) {
      console.warn("[Aegis MCP] Firestore key validation error:", err);
    }
  }

  // 3. Fallback when Admin SDK is unavailable in local dev and candidateUserId is present
  if (candidateUserId) {
    return { authenticated: true, userId: candidateUserId };
  }

  return {
    authenticated: false,
    userId: "",
    error: "Authentication required. Include '?userId=<your_uid_or_email>' in the URL (copy from Settings -> AI Connectors).",
  };
}
