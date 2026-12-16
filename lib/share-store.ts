import { promises as fs } from "fs";
import path from "path";
import {
  checkServerFirestoreAllowed,
  recordServerFirestoreOp,
} from "@/lib/firebase-quota-guard-server";
import { getAdminFirestore } from "@/lib/mcp/firebase-admin";
import type { PublicSharePayload } from "@/lib/share-payload";

export { buildPublicSharePayload, type PublicSharePayload } from "@/lib/share-payload";

const PUBLIC_SHARES_COLLECTION = "aegis_public_shares";
const LOCAL_SHARES_FILE = path.join(process.cwd(), ".aegis-local-shares.json");
const SHARE_CACHE_TTL_MS = 60_000;
const SHARE_CACHE_MAX_ENTRIES = 100;
const publicShareCache = new Map<string, { value: PublicSharePayload | null; expiresAt: number }>();

function getCachedPublicShare(token: string): PublicSharePayload | null | undefined {
  const entry = publicShareCache.get(token);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    publicShareCache.delete(token);
    return undefined;
  }
  return entry.value;
}

function setCachedPublicShare(token: string, value: PublicSharePayload | null): void {
  if (publicShareCache.size >= SHARE_CACHE_MAX_ENTRIES && !publicShareCache.has(token)) {
    const oldestKey = publicShareCache.keys().next().value;
    if (oldestKey !== undefined) {
      publicShareCache.delete(oldestKey);
    }
  }
  publicShareCache.set(token, { value, expiresAt: Date.now() + SHARE_CACHE_TTL_MS });
}

function invalidateCachedPublicShare(token: string): void {
  publicShareCache.delete(token);
}

function firestoreBaseUrl() {
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    "murub-1eb94";
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
}

export function sanitizeShareForViewer(payload: PublicSharePayload): PublicSharePayload {
  if (!payload.hideValues) return payload;
  return {
    ...payload,
    totalValue: null,
    categoryBreakdown: payload.categoryBreakdown.map((item) => ({ ...item, value: null })),
    platformBreakdown: payload.platformBreakdown.map((item) => ({ ...item, value: null })),
    topHoldings: payload.topHoldings.map((item) => ({ ...item, value: null })),
    historyPoints: payload.historyPoints.map((pt) => ({ ...pt, totalValue: null })),
  };
}

async function readLocalShares(): Promise<Record<string, PublicSharePayload>> {
  try {
    const raw = await fs.readFile(LOCAL_SHARES_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function writeLocalShares(map: Record<string, PublicSharePayload>): Promise<void> {
  try {
    await fs.writeFile(LOCAL_SHARES_FILE, JSON.stringify(map, null, 2), "utf8");
  } catch (err) {
    console.warn("[Aegis Share] Local share store write warning:", err);
  }
}

export async function savePublicShare(
  payload: PublicSharePayload,
  userBearerToken?: string,
): Promise<{ storage: "admin" | "firestore_rest" | "local"; quotaGuardBlocked?: boolean; guardMode?: string }> {
  const guard = checkServerFirestoreAllowed("write", 1, "share:publish");
  if (!guard.allowed) {
    const localMap = await readLocalShares();
    localMap[payload.token] = payload;
    await writeLocalShares(localMap);
    return { storage: "local", quotaGuardBlocked: true, guardMode: guard.mode };
  }

  const adminDb = getAdminFirestore();
  if (adminDb) {
    await adminDb.collection(PUBLIC_SHARES_COLLECTION).doc(payload.token).set(payload);
    recordServerFirestoreOp("write", 1);
    setCachedPublicShare(payload.token, payload);
    return { storage: "admin" };
  }

  // Try Firestore REST API with user's Firebase ID token
  if (userBearerToken) {
    try {
      const url = `${firestoreBaseUrl()}/${PUBLIC_SHARES_COLLECTION}/${encodeURIComponent(payload.token)}`;
      const res = await fetch(url, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${userBearerToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          fields: {
            token: { stringValue: payload.token },
            ownerId: { stringValue: payload.ownerId },
            active: { booleanValue: payload.active },
            hideValues: { booleanValue: payload.hideValues },
            label: { stringValue: payload.label },
            createdAt: { stringValue: payload.createdAt },
            updatedAt: { stringValue: payload.updatedAt },
            ...(payload.expiresAt ? { expiresAt: { stringValue: payload.expiresAt } } : {}),
            payloadJson: { stringValue: JSON.stringify(payload) },
          },
        }),
      });
      if (res.ok) {
        recordServerFirestoreOp("write", 1);
        setCachedPublicShare(payload.token, payload);
        return { storage: "firestore_rest" };
      }
    } catch (err) {
      console.warn("[Aegis Share] Firestore REST save fallback to local:", err);
    }
  }

  const localMap = await readLocalShares();
  localMap[payload.token] = payload;
  await writeLocalShares(localMap);
  setCachedPublicShare(payload.token, payload);
  return { storage: "local" };
}

export async function updatePublicShareStatus(
  token: string,
  ownerId: string,
  action: "revoke" | "delete",
  userBearerToken?: string,
): Promise<{ quotaGuardBlocked?: boolean }> {
  const guard = checkServerFirestoreAllowed(
    action === "delete" ? "delete" : "write",
    1,
    `share:${action}`,
  );
  const adminDb = guard.allowed ? getAdminFirestore() : null;
  if (guard.allowed && adminDb) {
    const docRef = adminDb.collection(PUBLIC_SHARES_COLLECTION).doc(token);
    const snap = await docRef.get();
    recordServerFirestoreOp("read", 1);
    if (snap.exists) {
      const existing = snap.data() as PublicSharePayload;
      if (existing.ownerId === ownerId) {
        if (action === "delete") {
          await docRef.delete();
          recordServerFirestoreOp("delete", 1);
        } else {
          await docRef.set({ ...existing, active: false, updatedAt: new Date().toISOString() }, { merge: true });
          recordServerFirestoreOp("write", 1);
        }
      }
    }
  } else if (guard.allowed && userBearerToken) {
    try {
      const url = `${firestoreBaseUrl()}/${PUBLIC_SHARES_COLLECTION}/${encodeURIComponent(token)}`;
      if (action === "delete") {
        const res = await fetch(url, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${userBearerToken}` },
        });
        if (res.ok) recordServerFirestoreOp("delete", 1);
      } else {
        const existing = await getPublicShareByToken(token);
        if (existing) {
          await savePublicShare({ ...existing, active: false, updatedAt: new Date().toISOString() }, userBearerToken);
        }
      }
    } catch {
      // Fallback to local
    }
  }

  const localMap = await readLocalShares();
  if (localMap[token]) {
    if (action === "delete") {
      delete localMap[token];
    } else {
      localMap[token] = { ...localMap[token], active: false, updatedAt: new Date().toISOString() };
    }
    await writeLocalShares(localMap);
  }
  invalidateCachedPublicShare(token);
  return guard.allowed ? {} : { quotaGuardBlocked: true };
}

export async function getPublicShareByToken(token: string): Promise<PublicSharePayload | null> {
  if (!token) return null;

  const cached = getCachedPublicShare(token);
  if (cached !== undefined) {
    return cached;
  }

  const guard = checkServerFirestoreAllowed("read", 1, "share:get");
  if (!guard.allowed) {
    const localMap = await readLocalShares();
    return localMap[token] ?? null;
  }

  const adminDb = getAdminFirestore();
  if (adminDb) {
    const snap = await adminDb.collection(PUBLIC_SHARES_COLLECTION).doc(token).get();
    recordServerFirestoreOp("read", 1);
    if (snap.exists) {
      const d = snap.data() as Record<string, unknown>;
      const resolved =
        typeof d.payloadJson === "string"
          ? (() => {
              const parsed = JSON.parse(d.payloadJson) as PublicSharePayload;
              return { ...parsed, active: typeof d.active === "boolean" ? d.active : parsed.active };
            })()
          : (d as unknown as PublicSharePayload);
      setCachedPublicShare(token, resolved);
      return resolved;
    }
  }

  // Try public Firestore REST API (no auth required if rules allow read: if true)
  try {
    const url = `${firestoreBaseUrl()}/${PUBLIC_SHARES_COLLECTION}/${encodeURIComponent(token)}`;
    const res = await fetch(url, { cache: "no-store" });
    if (res.ok || res.status === 404) {
      recordServerFirestoreOp("read", 1);
    }
    if (res.ok) {
      const doc = (await res.json()) as {
        fields?: {
          payloadJson?: { stringValue?: string };
          active?: { booleanValue?: boolean };
        };
      };
      if (doc.fields?.payloadJson?.stringValue) {
        const parsed = JSON.parse(doc.fields.payloadJson.stringValue) as PublicSharePayload;
        const resolved = {
          ...parsed,
          active: doc.fields.active?.booleanValue ?? parsed.active,
        };
        setCachedPublicShare(token, resolved);
        return resolved;
      }
    }
  } catch {
    // Fallback to local
  }

  const localMap = await readLocalShares();
  const localShare = localMap[token] ?? null;
  if (localShare) {
    setCachedPublicShare(token, localShare);
  }
  return localShare;
}
