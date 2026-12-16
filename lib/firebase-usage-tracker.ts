export interface FirestoreQuotaWindow {
  ptDateKey: string;
  startIso: string;
  nowIso: string;
  nextResetIso: string;
}

export interface FirebaseQuotaTotals {
  reads: number;
  writes: number;
  deletes: number;
}

export interface FirebaseQuotaHourlyPoint {
  hourIso: string;
  reads: number;
  writes: number;
  deletes: number;
}

export type FirebaseQuotaApiStatus =
  | "ok"
  | "not_configured"
  | "permission_denied"
  | "api_disabled"
  | "error";

export type QuotaGuardDecision = "none" | "cache_only" | "allow_billing";

export type QuotaGuardMode =
  | "protected"
  | "cache_only"
  | "allow_billing"
  | "decision_required"
  | "unprotected";

export interface QuotaGuardStatePayload {
  enabled: boolean;
  safetyBufferPercent: number;
  manualCacheOnly: boolean;
  decision: QuotaGuardDecision;
  decisionDateKey: string | null;
  effectiveMode: QuotaGuardMode;
  safetyLimits: FirebaseQuotaTotals;
}

export interface FirebaseQuotaApiResponse {
  status: FirebaseQuotaApiStatus;
  projectId: string;
  fetchedAt: string;
  window: FirestoreQuotaWindow;
  credentialSource?: "service_account_json" | "client_email_key" | "application_default";
  clientEmail?: string;
  cached?: boolean;
  message?: string;
  totals?: FirebaseQuotaTotals;
  hourly?: FirebaseQuotaHourlyPoint[];
  serverTracked?: FirebaseQuotaTotals;
  guardState?: QuotaGuardStatePayload;
}

export const SPARK_DAILY_LIMITS = {
  reads: 50_000,
  writes: 20_000,
  deletes: 20_000,
} as const;

export const BLAZE_FREE_TIER_DAILY_LIMITS = SPARK_DAILY_LIMITS;

export function isFirestoreQuotaError(error: unknown): boolean {
  if (!error) return false;
  const record = typeof error === "object" ? (error as { code?: unknown; status?: unknown; message?: unknown }) : null;
  const code = typeof record?.code === "string" ? record.code.toLowerCase() : "";
  const status = typeof record?.status === "number" ? record.status : Number(record?.status);
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof record?.message === "string"
        ? record.message.toLowerCase()
        : String(error).toLowerCase();

  return (
    status === 429 ||
    code.includes("resource-exhausted") ||
    code.includes("quota") ||
    message.includes("resource-exhausted") ||
    message.includes("quota") ||
    message.includes("too many requests") ||
    message.includes("429")
  );
}

export type FirestoreOpType = "read" | "write" | "delete";

export interface LocalFirestoreOpLog {
  at: string;
  op: FirestoreOpType;
  count: number;
  source: string;
}

export interface LocalFirestoreUsage {
  ptDateKey: string;
  reads: number;
  writes: number;
  deletes: number;
  lastUpdatedAt: string | null;
  recentOps: LocalFirestoreOpLog[];
}

export const FIRESTORE_USAGE_STORAGE_KEY = "aegis_firestore_local_usage_v1";
export const FIRESTORE_USAGE_EVENT = "aegis:firestore-usage-updated";

const PT_TIMEZONE = "America/Los_Angeles";
const MAX_RECENT_OPS = 25;

function getZonedDateParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = Number(part.value);
    }
  }

  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

function zonedMidnightUtc(year: number, month: number, day: number, timeZone: string): Date {
  const targetAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
  let utcMs = Date.UTC(year, month - 1, day, 8, 0, 0);

  for (let i = 0; i < 4; i++) {
    const p = getZonedDateParts(new Date(utcMs), timeZone);
    const localAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = targetAsUtc - localAsUtc;
    if (diff === 0) break;
    utcMs += diff;
  }

  return new Date(utcMs);
}

export function getFirestoreQuotaWindow(now: Date = new Date()): FirestoreQuotaWindow {
  const ptParts = getZonedDateParts(now, PT_TIMEZONE);
  const ptDateKey = `${String(ptParts.year).padStart(4, "0")}-${String(ptParts.month).padStart(2, "0")}-${String(ptParts.day).padStart(2, "0")}`;

  const startDate = zonedMidnightUtc(ptParts.year, ptParts.month, ptParts.day, PT_TIMEZONE);
  const tomorrowProbe = new Date(Date.UTC(ptParts.year, ptParts.month - 1, ptParts.day + 1, 12, 0, 0));
  const nextResetDate = zonedMidnightUtc(
    tomorrowProbe.getUTCFullYear(),
    tomorrowProbe.getUTCMonth() + 1,
    tomorrowProbe.getUTCDate(),
    PT_TIMEZONE,
  );

  return {
    ptDateKey,
    startIso: startDate.toISOString(),
    nowIso: now.toISOString(),
    nextResetIso: nextResetDate.toISOString(),
  };
}

function createEmptyLocalUsage(ptDateKey: string): LocalFirestoreUsage {
  return {
    ptDateKey,
    reads: 0,
    writes: 0,
    deletes: 0,
    lastUpdatedAt: null,
    recentOps: [],
  };
}

export function getLocalFirestoreUsage(): LocalFirestoreUsage {
  const { ptDateKey } = getFirestoreQuotaWindow();
  if (typeof window === "undefined") {
    return createEmptyLocalUsage(ptDateKey);
  }

  try {
    const raw = window.localStorage.getItem(FIRESTORE_USAGE_STORAGE_KEY);
    if (!raw) return createEmptyLocalUsage(ptDateKey);

    const parsed = JSON.parse(raw) as Partial<LocalFirestoreUsage>;
    if (!parsed || parsed.ptDateKey !== ptDateKey) {
      return createEmptyLocalUsage(ptDateKey);
    }

    return {
      ptDateKey,
      reads: Number(parsed.reads) || 0,
      writes: Number(parsed.writes) || 0,
      deletes: Number(parsed.deletes) || 0,
      lastUpdatedAt: typeof parsed.lastUpdatedAt === "string" ? parsed.lastUpdatedAt : null,
      recentOps: Array.isArray(parsed.recentOps) ? parsed.recentOps.slice(0, MAX_RECENT_OPS) : [],
    };
  } catch {
    return createEmptyLocalUsage(ptDateKey);
  }
}

export function recordFirestoreUsage(op: FirestoreOpType, count: number, source: string): void {
  if (typeof window === "undefined" || !Number.isFinite(count) || count <= 0) {
    return;
  }

  const normalizedCount = Math.round(count);
  if (normalizedCount <= 0) return;

  const current = getLocalFirestoreUsage();
  const nowIso = new Date().toISOString();

  const updated: LocalFirestoreUsage = {
    ...current,
    reads: op === "read" ? current.reads + normalizedCount : current.reads,
    writes: op === "write" ? current.writes + normalizedCount : current.writes,
    deletes: op === "delete" ? current.deletes + normalizedCount : current.deletes,
    lastUpdatedAt: nowIso,
    recentOps: [{ at: nowIso, op, count: normalizedCount, source }, ...current.recentOps].slice(0, MAX_RECENT_OPS),
  };

  try {
    window.localStorage.setItem(FIRESTORE_USAGE_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }

  window.dispatchEvent(new CustomEvent(FIRESTORE_USAGE_EVENT, { detail: updated }));
}

export function resetLocalFirestoreUsage(): void {
  if (typeof window === "undefined") return;
  const { ptDateKey } = getFirestoreQuotaWindow();
  const empty = createEmptyLocalUsage(ptDateKey);

  try {
    window.localStorage.setItem(FIRESTORE_USAGE_STORAGE_KEY, JSON.stringify(empty));
  } catch {
    // Ignore storage quota errors
  }

  window.dispatchEvent(new CustomEvent(FIRESTORE_USAGE_EVENT, { detail: empty }));
}
