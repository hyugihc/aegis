import { firebaseAuth } from "@/lib/firebase";
import {
  FirebaseQuotaGuardError,
  assertFirestoreAllowed,
  markQuotaExhaustedFromFirestoreError,
} from "@/lib/firebase-quota-guard";
import { recordFirestoreUsage } from "@/lib/firebase-usage-tracker";

export type SecureCredentialType = "price_service" | "auto_portfolio" | "ai_service" | "news_service";

async function secureCredentialRequest<T>(body: Record<string, unknown>) {
  const action = body.action === "save" ? "write" : "read";
  const source = `secureCredentials:${String(body.action ?? "req")}:${String(body.type ?? "")}`;
  assertFirestoreAllowed(action, 1, source);

  const token = await firebaseAuth.currentUser?.getIdToken();
  if (!token) {
    throw new Error("Login diperlukan untuk menyimpan credentials aman.");
  }

  const response = await fetch("/api/secure-credentials", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
    quotaExceeded?: boolean;
    quotaGuardBlocked?: boolean;
    mode?: "cache_only" | "decision_required";
  } & T;

  if (payload.quotaGuardBlocked || payload.quotaExceeded || response.status === 429) {
    const message = payload.error ?? "Kuota Firebase tercapai saat memproses credentials aman.";
    if (payload.mode !== "cache_only") {
      markQuotaExhaustedFromFirestoreError(source, message);
    }
    throw new FirebaseQuotaGuardError(
      message,
      payload.mode === "cache_only" ? "QUOTA_CACHE_ONLY" : "QUOTA_DECISION_REQUIRED",
      action,
      source,
    );
  }

  if (!response.ok) {
    throw new Error(payload.error ?? "Secure credential request failed.");
  }

  recordFirestoreUsage(action, 1, source);
  return payload;
}

export async function saveSecureCredentials(type: SecureCredentialType, connectionId: string, credentials: Record<string, string>) {
  await secureCredentialRequest({ action: "save", type, connectionId, credentials });
}

export async function getSecureCredentials(type: SecureCredentialType, connectionId: string) {
  const result = await secureCredentialRequest<{ credentials: Record<string, string> | null }>({
    action: "get",
    type,
    connectionId,
  });
  return result.credentials;
}
