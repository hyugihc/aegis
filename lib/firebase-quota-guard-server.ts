import fs from "fs";
import path from "path";
import {
  BLAZE_FREE_TIER_DAILY_LIMITS,
  getFirestoreQuotaWindow,
  type FirebaseQuotaTotals,
  type FirestoreOpType,
  type QuotaGuardDecision,
  type QuotaGuardMode,
  type QuotaGuardStatePayload,
} from "@/lib/firebase-usage-tracker";

const GUARD_STATE_FILE = path.join(process.cwd(), ".aegis-quota-guard.json");
const GLOBAL_SERVER_GUARD_KEY = "__aegisServerQuotaGuard__";

interface ServerQuotaGuardStore {
  ptDateKey: string;
  enabled: boolean;
  safetyBufferPercent: number;
  manualCacheOnly: boolean;
  decision: QuotaGuardDecision;
  decisionDateKey: string | null;
  serverTracked: FirebaseQuotaTotals;
  officialTotals: FirebaseQuotaTotals | null;
  officialUpdatedAt: string | null;
  loadedFromDisk: boolean;
}

export interface ServerQuotaCheckResult {
  allowed: boolean;
  mode: QuotaGuardMode;
  reason?: string;
  effectiveTotals: FirebaseQuotaTotals;
  safetyLimits: FirebaseQuotaTotals;
}

export class ServerQuotaGuardError extends Error {
  statusCode = 429;
  code = "QUOTA_GUARD_BLOCKED";
  mode: "cache_only" | "decision_required";

  constructor(message: string, mode: "cache_only" | "decision_required") {
    super(message);
    this.name = "ServerQuotaGuardError";
    this.mode = mode;
  }
}

export function isServerQuotaGuardError(error: unknown): error is ServerQuotaGuardError {
  return (
    error instanceof ServerQuotaGuardError ||
    (typeof error === "object" &&
      error !== null &&
      (error as { code?: unknown }).code === "QUOTA_GUARD_BLOCKED")
  );
}

function sanitizeBufferPercent(value: unknown, fallback = 90): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(50, Math.min(100, Math.round(num)));
}

function emptyTotals(): FirebaseQuotaTotals {
  return { reads: 0, writes: 0, deletes: 0 };
}

function computeSafetyLimits(bufferPercent: number): FirebaseQuotaTotals {
  const factor = sanitizeBufferPercent(bufferPercent) / 100;
  return {
    reads: Math.max(1, Math.floor(BLAZE_FREE_TIER_DAILY_LIMITS.reads * factor)),
    writes: Math.max(1, Math.floor(BLAZE_FREE_TIER_DAILY_LIMITS.writes * factor)),
    deletes: Math.max(1, Math.floor(BLAZE_FREE_TIER_DAILY_LIMITS.deletes * factor)),
  };
}

function opToMetricKey(op: FirestoreOpType): keyof FirebaseQuotaTotals {
  if (op === "write") return "writes";
  if (op === "delete") return "deletes";
  return "reads";
}

function createInitialStore(ptDateKey: string): ServerQuotaGuardStore {
  return {
    ptDateKey,
    enabled: true,
    safetyBufferPercent: 90,
    manualCacheOnly: false,
    decision: "none",
    decisionDateKey: null,
    serverTracked: emptyTotals(),
    officialTotals: null,
    officialUpdatedAt: null,
    loadedFromDisk: false,
  };
}

function readPersistedStore(ptDateKey: string): Partial<ServerQuotaGuardStore> | null {
  try {
    if (!fs.existsSync(GUARD_STATE_FILE)) return null;
    const raw = fs.readFileSync(GUARD_STATE_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<ServerQuotaGuardStore>;
    if (!parsed || typeof parsed !== "object") return null;
    if (parsed.ptDateKey !== ptDateKey) {
      return {
        enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : true,
        safetyBufferPercent: sanitizeBufferPercent(parsed.safetyBufferPercent, 90),
        manualCacheOnly: Boolean(parsed.manualCacheOnly),
        decision: "none",
        decisionDateKey: null,
      };
    }
    return parsed;
  } catch {
    return null;
  }
}

function persistStore(store: ServerQuotaGuardStore): void {
  try {
    const serializable = {
      ptDateKey: store.ptDateKey,
      enabled: store.enabled,
      safetyBufferPercent: store.safetyBufferPercent,
      manualCacheOnly: store.manualCacheOnly,
      decision: store.decision,
      decisionDateKey: store.decisionDateKey,
      serverTracked: store.serverTracked,
      officialTotals: store.officialTotals,
      officialUpdatedAt: store.officialUpdatedAt,
    };
    fs.writeFileSync(GUARD_STATE_FILE, JSON.stringify(serializable, null, 2), "utf8");
  } catch {
    // Ignore read-only filesystem errors (e.g. serverless environments)
  }
}

function getStore(): ServerQuotaGuardStore {
  const { ptDateKey } = getFirestoreQuotaWindow();
  const g = globalThis as typeof globalThis & {
    [GLOBAL_SERVER_GUARD_KEY]?: ServerQuotaGuardStore;
  };

  let store = g[GLOBAL_SERVER_GUARD_KEY];
  if (!store) {
    store = createInitialStore(ptDateKey);
    const persisted = readPersistedStore(ptDateKey);
    if (persisted) {
      store.enabled = typeof persisted.enabled === "boolean" ? persisted.enabled : true;
      store.safetyBufferPercent = sanitizeBufferPercent(persisted.safetyBufferPercent, 90);
      store.manualCacheOnly = Boolean(persisted.manualCacheOnly);
      if (persisted.ptDateKey === ptDateKey) {
        store.decision =
          persisted.decision === "cache_only" || persisted.decision === "allow_billing"
            ? persisted.decision
            : "none";
        store.decisionDateKey =
          typeof persisted.decisionDateKey === "string" ? persisted.decisionDateKey : null;
        if (persisted.serverTracked) {
          store.serverTracked = {
            reads: Math.max(0, Number(persisted.serverTracked.reads) || 0),
            writes: Math.max(0, Number(persisted.serverTracked.writes) || 0),
            deletes: Math.max(0, Number(persisted.serverTracked.deletes) || 0),
          };
        }
        if (persisted.officialTotals) {
          store.officialTotals = {
            reads: Math.max(0, Number(persisted.officialTotals.reads) || 0),
            writes: Math.max(0, Number(persisted.officialTotals.writes) || 0),
            deletes: Math.max(0, Number(persisted.officialTotals.deletes) || 0),
          };
          store.officialUpdatedAt =
            typeof persisted.officialUpdatedAt === "string" ? persisted.officialUpdatedAt : null;
        }
      }
    }
    store.loadedFromDisk = true;
    g[GLOBAL_SERVER_GUARD_KEY] = store;
  }

  // Daily 00:00 PT reset
  if (store.ptDateKey !== ptDateKey) {
    store.ptDateKey = ptDateKey;
    store.decision = "none";
    store.decisionDateKey = null;
    store.serverTracked = emptyTotals();
    store.officialTotals = null;
    store.officialUpdatedAt = null;
    persistStore(store);
  }

  return store;
}

function getEffectiveTotals(store: ServerQuotaGuardStore): FirebaseQuotaTotals {
  return {
    reads: Math.max(store.officialTotals?.reads ?? 0, store.serverTracked.reads),
    writes: Math.max(store.officialTotals?.writes ?? 0, store.serverTracked.writes),
    deletes: Math.max(store.officialTotals?.deletes ?? 0, store.serverTracked.deletes),
  };
}

function resolveEffectiveMode(store: ServerQuotaGuardStore): QuotaGuardMode {
  const activeDecision: QuotaGuardDecision =
    store.decisionDateKey === store.ptDateKey ? store.decision : "none";

  if (store.manualCacheOnly || activeDecision === "cache_only") {
    return "cache_only";
  }
  if (!store.enabled) {
    return "unprotected";
  }
  if (activeDecision === "allow_billing") {
    return "allow_billing";
  }

  const safetyLimits = computeSafetyLimits(store.safetyBufferPercent);
  const effective = getEffectiveTotals(store);
  if (
    effective.reads >= safetyLimits.reads ||
    effective.writes >= safetyLimits.writes ||
    effective.deletes >= safetyLimits.deletes
  ) {
    return "decision_required";
  }

  return "protected";
}

function toGuardStatePayload(store: ServerQuotaGuardStore): QuotaGuardStatePayload {
  const activeDecision: QuotaGuardDecision =
    store.decisionDateKey === store.ptDateKey ? store.decision : "none";
  return {
    enabled: store.enabled,
    safetyBufferPercent: store.safetyBufferPercent,
    manualCacheOnly: store.manualCacheOnly,
    decision: activeDecision,
    decisionDateKey: activeDecision === "none" ? null : store.decisionDateKey,
    effectiveMode: resolveEffectiveMode(store),
    safetyLimits: computeSafetyLimits(store.safetyBufferPercent),
  };
}

export function getServerQuotaGuardSnapshot() {
  const store = getStore();
  return {
    window: getFirestoreQuotaWindow(),
    serverTracked: { ...store.serverTracked },
    officialTotals: store.officialTotals ? { ...store.officialTotals } : null,
    officialUpdatedAt: store.officialUpdatedAt,
    guardState: toGuardStatePayload(store),
  };
}

export function updateServerQuotaGuardPolicy(patch: {
  enabled?: boolean;
  safetyBufferPercent?: number;
  manualCacheOnly?: boolean;
  decision?: QuotaGuardDecision;
}) {
  const store = getStore();
  if (typeof patch.enabled === "boolean") {
    store.enabled = patch.enabled;
  }
  if (patch.safetyBufferPercent !== undefined) {
    store.safetyBufferPercent = sanitizeBufferPercent(patch.safetyBufferPercent, store.safetyBufferPercent);
  }
  if (typeof patch.manualCacheOnly === "boolean") {
    store.manualCacheOnly = patch.manualCacheOnly;
  }
  if (patch.decision !== undefined) {
    if (patch.decision === "none") {
      store.decision = "none";
      store.decisionDateKey = null;
    } else {
      store.decision = patch.decision;
      store.decisionDateKey = store.ptDateKey;
    }
  }
  persistStore(store);
  return getServerQuotaGuardSnapshot();
}

export function recordServerOfficialTotals(ptDateKey: string, totals: FirebaseQuotaTotals): void {
  const store = getStore();
  if (store.ptDateKey !== ptDateKey) return;
  store.officialTotals = {
    reads: Math.max(0, Math.round(totals.reads)),
    writes: Math.max(0, Math.round(totals.writes)),
    deletes: Math.max(0, Math.round(totals.deletes)),
  };
  store.officialUpdatedAt = new Date().toISOString();
  persistStore(store);
}

export function recordServerFirestoreOp(op: FirestoreOpType, count = 1): void {
  if (!Number.isFinite(count) || count <= 0) return;
  const store = getStore();
  const key = opToMetricKey(op);
  store.serverTracked[key] += Math.max(1, Math.round(count));
  persistStore(store);
}

export function checkServerFirestoreAllowed(
  op: FirestoreOpType,
  estimatedCount = 1,
  source = "server",
): ServerQuotaCheckResult {
  const store = getStore();
  const safetyLimits = computeSafetyLimits(store.safetyBufferPercent);
  const effectiveTotals = getEffectiveTotals(store);
  const activeDecision: QuotaGuardDecision =
    store.decisionDateKey === store.ptDateKey ? store.decision : "none";

  if (store.manualCacheOnly || activeDecision === "cache_only") {
    return {
      allowed: false,
      mode: "cache_only",
      reason: `Mode Cache Saja aktif: operasi Firebase (${source}) diblokir agar bebas tagihan.`,
      effectiveTotals,
      safetyLimits,
    };
  }

  if (!store.enabled) {
    return {
      allowed: true,
      mode: "unprotected",
      effectiveTotals,
      safetyLimits,
    };
  }

  if (activeDecision === "allow_billing") {
    return {
      allowed: true,
      mode: "allow_billing",
      effectiveTotals,
      safetyLimits,
    };
  }

  const metricKey = opToMetricKey(op);
  const normalizedCount = Math.max(0, Math.round(estimatedCount));
  const alreadyOver =
    effectiveTotals.reads >= safetyLimits.reads ||
    effectiveTotals.writes >= safetyLimits.writes ||
    effectiveTotals.deletes >= safetyLimits.deletes;
  const wouldExceed = effectiveTotals[metricKey] + normalizedCount > safetyLimits[metricKey];

  if (alreadyOver || wouldExceed) {
    return {
      allowed: false,
      mode: "decision_required",
      reason: `Batas aman kuota gratis Firebase tercapai (${metricKey}: ${effectiveTotals[metricKey].toLocaleString("id-ID")}/${safetyLimits[metricKey].toLocaleString("id-ID")}). Operasi ${source} ditahan untuk mencegah tagihan Blaze.`,
      effectiveTotals,
      safetyLimits,
    };
  }

  return {
    allowed: true,
    mode: "protected",
    effectiveTotals,
    safetyLimits,
  };
}

export function assertServerFirestoreAllowed(
  op: FirestoreOpType,
  estimatedCount = 1,
  source = "server",
): void {
  const check = checkServerFirestoreAllowed(op, estimatedCount, source);
  if (!check.allowed) {
    throw new ServerQuotaGuardError(
      check.reason || "Operasi Firebase diblokir oleh Quota Guard.",
      check.mode === "cache_only" ? "cache_only" : "decision_required",
    );
  }
}
