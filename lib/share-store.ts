import { promises as fs } from "fs";
import path from "path";
import { getAdminFirestore } from "@/lib/mcp/firebase-admin";
import type { PublicSharePayload } from "@/lib/share-payload";

export { buildPublicSharePayload, type PublicSharePayload } from "@/lib/share-payload";

const PUBLIC_SHARES_COLLECTION = "aegis_public_shares";
const LOCAL_SHARES_FILE = path.join(process.cwd(), ".aegis-local-shares.json");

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
): Promise<{ storage: "admin" | "firestore_rest" | "local" }> {
  const adminDb = getAdminFirestore();
  if (adminDb) {
    await adminDb.collection(PUBLIC_SHARES_COLLECTION).doc(payload.token).set(payload);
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
        return { storage: "firestore_rest" };
      }
    } catch (err) {
      console.warn("[Aegis Share] Firestore REST save fallback to local:", err);
    }
  }

  const localMap = await readLocalShares();
  localMap[payload.token] = payload;
  await writeLocalShares(localMap);
  return { storage: "local" };
}

export async function updatePublicShareStatus(
  token: string,
  ownerId: string,
  action: "revoke" | "delete",
  userBearerToken?: string,
): Promise<void> {
  const adminDb = getAdminFirestore();
  if (adminDb) {
    const docRef = adminDb.collection(PUBLIC_SHARES_COLLECTION).doc(token);
    const snap = await docRef.get();
    if (snap.exists) {
      const existing = snap.data() as PublicSharePayload;
      if (existing.ownerId === ownerId) {
        if (action === "delete") {
          await docRef.delete();
        } else {
          await docRef.set({ ...existing, active: false, updatedAt: new Date().toISOString() }, { merge: true });
        }
      }
    }
  } else if (userBearerToken) {
    try {
      const url = `${firestoreBaseUrl()}/${PUBLIC_SHARES_COLLECTION}/${encodeURIComponent(token)}`;
      if (action === "delete") {
        await fetch(url, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${userBearerToken}` },
        });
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
}

export async function getPublicShareByToken(token: string): Promise<PublicSharePayload | null> {
  if (!token) return null;

  const adminDb = getAdminFirestore();
  if (adminDb) {
    const snap = await adminDb.collection(PUBLIC_SHARES_COLLECTION).doc(token).get();
    if (snap.exists) {
      const d = snap.data() as Record<string, unknown>;
      if (typeof d.payloadJson === "string") {
        const parsed = JSON.parse(d.payloadJson) as PublicSharePayload;
        return { ...parsed, active: typeof d.active === "boolean" ? d.active : parsed.active };
      }
      return d as unknown as PublicSharePayload;
    }
  }

  // Try public Firestore REST API (no auth required if rules allow read: if true)
  try {
    const url = `${firestoreBaseUrl()}/${PUBLIC_SHARES_COLLECTION}/${encodeURIComponent(token)}`;
    const res = await fetch(url, { cache: "no-store" });
    if (res.ok) {
      const doc = (await res.json()) as {
        fields?: {
          payloadJson?: { stringValue?: string };
          active?: { booleanValue?: boolean };
        };
      };
      if (doc.fields?.payloadJson?.stringValue) {
        const parsed = JSON.parse(doc.fields.payloadJson.stringValue) as PublicSharePayload;
        return {
          ...parsed,
          active: doc.fields.active?.booleanValue ?? parsed.active,
        };
      }
    }
  } catch {
    // Fallback to local
  }

  const localMap = await readLocalShares();
  return localMap[token] ?? null;
}
