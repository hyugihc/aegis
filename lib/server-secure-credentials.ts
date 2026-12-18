import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import {
  checkServerFirestoreAllowed,
  recordServerFirestoreOp,
} from "@/lib/firebase-quota-guard-server";

export type SecureCredentialType =
  | "price_service"
  | "auto_portfolio"
  | "ai_service"
  | "news_service";

type FirestoreValue =
  | { stringValue: string }
  | { mapValue: { fields: Record<string, FirestoreValue> } };

export type AuthUserClaims = {
  token: string;
  userId: string;
  fallbackUid?: string;
};

export type SaveCredentialResult =
  | { ok: true }
  | {
      ok: false;
      status: number;
      error: string;
      quotaGuardBlocked?: boolean;
      quotaExceeded?: boolean;
      mode?: "cache_only" | "decision_required";
    };

export type LoadCredentialResult =
  | { ok: true; credentials: Record<string, string> | null }
  | {
      ok: false;
      status: number;
      error: string;
      quotaGuardBlocked?: boolean;
      quotaExceeded?: boolean;
      mode?: "cache_only" | "decision_required";
    };

const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}/databases/(default)/documents`;

function credentialSecret() {
  const secret = process.env.AEGIS_CREDENTIAL_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AEGIS_CREDENTIAL_SECRET must be set to at least 32 characters.");
  }
  return createHash("sha256").update(secret).digest();
}

function encodeTokenSegment(segment: string) {
  return encodeURIComponent(segment).replace(/%2F/gi, "%252F");
}

function documentId(type: SecureCredentialType, connectionId: string) {
  return `${type}_${connectionId}`;
}

export function maskKeyHint(secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 4) return "••••";
  return `••••${trimmed.slice(-4)}`;
}

export function userIdFromBearerToken(request: Request): AuthUserClaims | null {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;

  const payload = token.split(".")[1];
  if (!payload) return null;

  try {
    const normalized = payload
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(payload.length / 4) * 4, "=");
    const claims = JSON.parse(Buffer.from(normalized, "base64").toString("utf8")) as {
      sub?: string;
      user_id?: string;
      email?: string;
    };
    const email = claims.email;
    const userId = email ?? claims.user_id ?? claims.sub;
    const fallbackUid = claims.user_id ?? claims.sub;
    return userId ? { token, userId, fallbackUid } : null;
  } catch {
    return null;
  }
}

function encryptCredentials(credentials: Record<string, string>) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", credentialSecret(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(credentials), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
  };
}

function decryptCredentials(payload: Record<string, string>) {
  const decipher = createDecipheriv("aes-256-gcm", credentialSecret(), Buffer.from(payload.iv, "base64"));
  decipher.setAuthTag(Buffer.from(payload.tag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");

  return JSON.parse(plaintext) as Record<string, string>;
}

function firestoreString(value: string): FirestoreValue {
  return { stringValue: value };
}

function firestoreCredentialPayload(payload: Record<string, string>): FirestoreValue {
  return {
    mapValue: {
      fields: Object.fromEntries(Object.entries(payload).map(([key, value]) => [key, firestoreString(value)])),
    },
  };
}

function firestoreUrl(userId: string, type: SecureCredentialType, connectionId: string) {
  const docId = documentId(type, connectionId);
  return `${FIRESTORE_BASE}/users/${encodeTokenSegment(userId)}/aegis_secure_credentials/${encodeTokenSegment(docId)}`;
}

export async function saveServerSecureCredentials(params: {
  type: SecureCredentialType;
  connectionId: string;
  credentials: Record<string, string>;
  token: string;
  userId: string;
}): Promise<SaveCredentialResult> {
  const { type, connectionId, credentials, token, userId } = params;
  const guard = checkServerFirestoreAllowed("write", 1, `secureCredentials:save:${type}`);
  if (!guard.allowed) {
    return {
      ok: false,
      status: 429,
      quotaGuardBlocked: true,
      mode: guard.mode === "cache_only" ? "cache_only" : "decision_required",
      error: guard.reason ?? "Firestore write blocked by quota guard.",
    };
  }

  const encrypted = encryptCredentials(credentials);
  const response = await fetch(firestoreUrl(userId, type, connectionId), {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      fields: {
        type: firestoreString(type),
        connectionId: firestoreString(connectionId),
        encrypted: firestoreCredentialPayload(encrypted),
        updatedAt: firestoreString(new Date().toISOString()),
      },
    }),
  });

  if (response.status === 429) {
    console.warn("Firestore quota exceeded while saving secure credentials.");
    return {
      ok: false,
      status: 429,
      quotaExceeded: true,
      error: "Firestore quota exceeded while saving secure credentials.",
    };
  }

  if (!response.ok) {
    const payload = await response.text();
    console.warn("Failed to save secure credentials:", response.status, payload);
    return {
      ok: false,
      status: response.status,
      error: "Failed to save secure credentials.",
    };
  }

  recordServerFirestoreOp("write", 1);
  return { ok: true };
}

export async function loadServerSecureCredentials(params: {
  type: SecureCredentialType;
  connectionId: string;
  token: string;
  userId: string;
  fallbackUid?: string;
}): Promise<LoadCredentialResult> {
  const { type, connectionId, token, userId, fallbackUid } = params;
  const guard = checkServerFirestoreAllowed("read", 1, `secureCredentials:get:${type}`);
  if (!guard.allowed) {
    return {
      ok: false,
      status: 429,
      quotaGuardBlocked: true,
      mode: guard.mode === "cache_only" ? "cache_only" : "decision_required",
      error: guard.reason ?? "Firestore read blocked by quota guard.",
    };
  }

  let response = await fetch(firestoreUrl(userId, type, connectionId), {
    headers: { authorization: `Bearer ${token}` },
  });
  recordServerFirestoreOp("read", 1);

  if (response.status === 404 && fallbackUid && fallbackUid !== userId) {
    const fallbackGuard = checkServerFirestoreAllowed("read", 1, `secureCredentials:getFallback:${type}`);
    if (fallbackGuard.allowed) {
      const fallbackResponse = await fetch(firestoreUrl(fallbackUid, type, connectionId), {
        headers: { authorization: `Bearer ${token}` },
      });
      recordServerFirestoreOp("read", 1);
      if (fallbackResponse.ok) {
        response = fallbackResponse;
      }
    }
  }

  if (response.status === 404) {
    return { ok: true, credentials: null };
  }

  if (response.status === 429) {
    console.warn("Firestore quota exceeded while loading secure credentials.");
    return {
      ok: false,
      status: 429,
      quotaExceeded: true,
      error: "Firestore quota exceeded while loading secure credentials.",
    };
  }

  if (!response.ok) {
    const payload = await response.text();
    console.error("Failed to load secure credentials:", payload);
    return {
      ok: false,
      status: response.status,
      error: "Failed to load secure credentials.",
    };
  }

  const document = (await response.json()) as {
    fields?: {
      encrypted?: {
        mapValue?: {
          fields?: Record<string, { stringValue?: string }>;
        };
      };
    };
  };

  const encryptedFields = document.fields?.encrypted?.mapValue?.fields;
  if (!encryptedFields?.ciphertext?.stringValue || !encryptedFields.iv?.stringValue || !encryptedFields.tag?.stringValue) {
    return { ok: true, credentials: null };
  }

  const credentials = decryptCredentials({
    ciphertext: encryptedFields.ciphertext.stringValue,
    iv: encryptedFields.iv.stringValue,
    tag: encryptedFields.tag.stringValue,
  });

  return { ok: true, credentials };
}
