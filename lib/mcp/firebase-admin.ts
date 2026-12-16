import { applicationDefault, cert, getApps, initializeApp, type App, type ServiceAccount } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

export type AdminCredentialSource = "service_account_json" | "client_email_key" | "application_default";

export type AdminAccessTokenResult =
  | {
      ok: true;
      projectId: string;
      accessToken: string;
      credentialSource: AdminCredentialSource;
      clientEmail?: string;
    }
  | {
      ok: false;
      reason: "not_configured" | "init_error";
      projectId: string;
      message: string;
    };

let adminApp: App | null = null;
let adminDb: Firestore | null = null;
let credentialSource: AdminCredentialSource | null = null;
let resolvedProjectId = "";
let resolvedClientEmail: string | undefined;

function getDefaultProjectId() {
  return process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "murub-1eb94";
}

function ensureAdminApp(): { app: App | null; errorMessage?: string } {
  if (adminApp) {
    return { app: adminApp };
  }

  const projectId = getDefaultProjectId();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  let privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (privateKey) {
    // Handle escaped newlines in environment variable
    privateKey = privateKey.replace(/\\n/g, "\n");
  }

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT;

  try {
    if (getApps().length > 0) {
      adminApp = getApps()[0];
      resolvedProjectId = String(adminApp.options.projectId || projectId);
      if (serviceAccountJson) {
        credentialSource = "service_account_json";
        try {
          const parsed = JSON.parse(serviceAccountJson) as { client_email?: string; project_id?: string };
          resolvedClientEmail = parsed.client_email;
          if (parsed.project_id) resolvedProjectId = parsed.project_id;
        } catch {
          // Ignore parse errors for metadata inference
        }
      } else if (clientEmail && privateKey) {
        credentialSource = "client_email_key";
        resolvedClientEmail = clientEmail;
      } else {
        credentialSource = "application_default";
      }
      return { app: adminApp };
    }

    if (serviceAccountJson) {
      const parsed = JSON.parse(serviceAccountJson) as ServiceAccount & {
        project_id?: string;
        client_email?: string;
      };
      resolvedProjectId = parsed.projectId || parsed.project_id || projectId;
      resolvedClientEmail = parsed.clientEmail || parsed.client_email;
      credentialSource = "service_account_json";
      adminApp = initializeApp({
        credential: cert(parsed),
        projectId: resolvedProjectId,
      });
      return { app: adminApp };
    }

    if (clientEmail && privateKey) {
      resolvedProjectId = projectId;
      resolvedClientEmail = clientEmail;
      credentialSource = "client_email_key";
      adminApp = initializeApp({
        credential: cert({
          projectId,
          clientEmail,
          privateKey,
        }),
        projectId,
      });
      return { app: adminApp };
    }

    // Attempt default initialization only if GOOGLE_APPLICATION_CREDENTIALS is present
    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      resolvedProjectId = projectId;
      credentialSource = "application_default";
      adminApp = initializeApp({
        credential: applicationDefault(),
        projectId,
      });
      return { app: adminApp };
    }

    return { app: null };
  } catch (error) {
    console.warn("[Aegis MCP] Firebase Admin init notice:", error);
    return {
      app: null,
      errorMessage: error instanceof Error ? error.message : "Failed to initialize Firebase Admin SDK.",
    };
  }
}

export function getAdminFirestore(): Firestore | null {
  if (adminDb) return adminDb;

  const { app } = ensureAdminApp();
  if (!app) return null;

  try {
    adminDb = getFirestore(app);
    return adminDb;
  } catch (error) {
    console.warn("[Aegis MCP] Firebase Admin Firestore notice:", error);
    return null;
  }
}

export async function getAdminAccessToken(): Promise<AdminAccessTokenResult> {
  const fallbackProjectId = getDefaultProjectId();
  const { app, errorMessage } = ensureAdminApp();

  if (!app) {
    if (errorMessage) {
      return {
        ok: false,
        reason: "init_error",
        projectId: resolvedProjectId || fallbackProjectId,
        message: errorMessage,
      };
    }

    return {
      ok: false,
      reason: "not_configured",
      projectId: fallbackProjectId,
      message:
        "Kredensial Firebase Admin Service Account belum dikonfigurasi di server (.env.local / environment variables).",
    };
  }

  const credential = app.options.credential;
  if (!credential) {
    return {
      ok: false,
      reason: "not_configured",
      projectId: resolvedProjectId || fallbackProjectId,
      message: "Firebase Admin App tidak memiliki credential aktif untuk meminta access token.",
    };
  }

  try {
    const token = await credential.getAccessToken();
    if (!token?.access_token) {
      return {
        ok: false,
        reason: "init_error",
        projectId: resolvedProjectId || fallbackProjectId,
        message: "Access token kosong dari Firebase Admin credential.",
      };
    }

    return {
      ok: true,
      projectId: resolvedProjectId || fallbackProjectId,
      accessToken: token.access_token,
      credentialSource: credentialSource || "application_default",
      clientEmail: resolvedClientEmail,
    };
  } catch (error) {
    return {
      ok: false,
      reason: "init_error",
      projectId: resolvedProjectId || fallbackProjectId,
      message: error instanceof Error ? error.message : "Gagal mengambil Google Cloud access token.",
    };
  }
}
