import { disableNetwork, enableNetwork } from "firebase/firestore";
import { firebaseAuth, firebaseDb } from "@/lib/firebase";
import {
  BLAZE_FREE_TIER_DAILY_LIMITS,
  FIRESTORE_USAGE_EVENT,
  FIRESTORE_USAGE_STORAGE_KEY,
  getFirestoreQuotaWindow,
  getLocalFirestoreUsage,
  type FirebaseQuotaApiResponse,
  type FirebaseQuotaTotals,
  type FirestoreOpType,
  type QuotaGuardDecision,
  type QuotaGuardMode,
} from "@/lib/firebase-usage-tracker";

export const QUOTA_GUARD_STORAGE_KEY = "aegis_firebase_quota_guard_v1";
export const QUOTA_OFFICIAL_STORAGE_KEY = "aegis_firebase_quota_official_v1";
export const QUOTA_GUARD_EVENT = "aegis:firebase-quota-guard-updated";

export interface QuotaGuardConfig {
  enabled: boolean;
  safetyBufferPercent: number;
  manualCacheOnly: boolean;
  decision: QuotaGuardDecision;
  decisionDateKey: string | null;
  forcedExhaustedDateKey: string | null;
  forcedExhaustedReason: string | null;
}

export interface OfficialQuotaSnapshot {
  ptDateKey: string;
  fetchedAt: string | null;
  fetchedAtMs: number;
  status: FirebaseQuotaApiResponse["status"] | null;
  totals: FirebaseQuotaTotals;
  serverTracked: FirebaseQuotaTotals;
  localBaseline: FirebaseQuotaTotals;
}

export interface QuotaGuardModalState {
  open: boolean;
  simulation: boolean;
  reason: string | null;
  source: string | null;
}

export interface QuotaGuardStatus {
  ptDateKey: string;
  nextResetIso: string;
  config: QuotaGuardConfig;
  effectiveMode: QuotaGuardMode;
  isBlocked: boolean;
  isCacheOnly: boolean;
  isBillingAllowed: boolean;
  isDecisionRequired: boolean;
  effectiveUsage: FirebaseQuotaTotals;
  safetyLimits: FirebaseQuotaTotals;
  freeLimits: FirebaseQuotaTotals;
  highestUsagePercent: number;
  exceededMetrics: Array<keyof FirebaseQuotaTotals>;
  nearLimitMetrics: Array<keyof FirebaseQuotaTotals>;
  officialSnapshot: OfficialQuotaSnapshot | null;
  modal: QuotaGuardModalState;
}

export class FirebaseQuotaGuardError extends Error {
  code: "QUOTA_CACHE_ONLY" | "QUOTA_DECISION_REQUIRED";
  op: FirestoreOpType;
  source: string;
  exceededMetrics: Array<keyof FirebaseQuotaTotals>;

  constructor(
    message: string,
    code: "QUOTA_CACHE_ONLY" | "QUOTA_DECISION_REQUIRED",
    op: FirestoreOpType,
    source: string,
    exceededMetrics: Array<keyof FirebaseQuotaTotals> = [],
  ) {
    super(message);
    this.name = "FirebaseQuotaGuardError";
    this.code = code;
    this.op = op;
    this.source = source;
    this.exceededMetrics = exceededMetrics;
  }
}

export function isQuotaGuardError(error: unknown): error is FirebaseQuotaGuardError {
  return (
    error instanceof FirebaseQuotaGuardError ||
    (typeof error === "object" &&
      error !== null &&
      ((error as { code?: unknown }).code === "QUOTA_CACHE_ONLY" ||
        (error as { code?: unknown }).code === "QUOTA_DECISION_REQUIRED"))
  );
}

const DEFAULT_CONFIG: QuotaGuardConfig = {
  enabled: true,
  safetyBufferPercent: 90,
  manualCacheOnly: false,
  decision: "none",
  decisionDateKey: null,
  forcedExhaustedDateKey: null,
  forcedExhaustedReason: null,
};

const ZERO_TOTALS: FirebaseQuotaTotals = { reads: 0, writes: 0, deletes: 0 };

const DEFAULT_MODAL_STATE: QuotaGuardModalState = {
  open: false,
  simulation: false,
  reason: null,
  source: null,
};

const SERVER_QUOTA_GUARD_STATUS: QuotaGuardStatus = {
  ptDateKey: "",
  nextResetIso: "",
  config: DEFAULT_CONFIG,
  effectiveMode: "protected",
  isBlocked: false,
  isCacheOnly: false,
  isBillingAllowed: false,
  isDecisionRequired: false,
  effectiveUsage: ZERO_TOTALS,
  safetyLimits: {
    reads: 45_000,
    writes: 18_000,
    deletes: 18_000,
  },
  freeLimits: { ...BLAZE_FREE_TIER_DAILY_LIMITS },
  highestUsagePercent: 0,
  exceededMetrics: [],
  nearLimitMetrics: [],
  officialSnapshot: null,
  modal: DEFAULT_MODAL_STATE,
};

let modalState: QuotaGuardModalState = { ...DEFAULT_MODAL_STATE };
let networkDisabledState: boolean | null = null;
let inFlightQuotaRefresh: Promise<FirebaseQuotaApiResponse | null> | null = null;
let lastQuotaFetchAttemptMs = 0;

let cachedSnapshotKey = "";
let cachedSnapshotValue: QuotaGuardStatus = SERVER_QUOTA_GUARD_STATUS;

function sanitizeBufferPercent(value: unknown, fallback = 90): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(50, Math.min(100, Math.round(num)));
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

function emitGuardUpdated(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(QUOTA_GUARD_EVENT));
}

function readStoredConfig(ptDateKey: string): QuotaGuardConfig {
  if (typeof window === "undefined") return DEFAULT_CONFIG;
  try {
    const raw = window.localStorage.getItem(QUOTA_GUARD_STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<QuotaGuardConfig>;
    const activeDecision =
      parsed.decisionDateKey === ptDateKey &&
      (parsed.decision === "cache_only" || parsed.decision === "allow_billing")
        ? parsed.decision
        : "none";

    const isForcedToday = parsed.forcedExhaustedDateKey === ptDateKey;

    return {
      enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : true,
      safetyBufferPercent: sanitizeBufferPercent(parsed.safetyBufferPercent, 90),
      manualCacheOnly: Boolean(parsed.manualCacheOnly),
      decision: activeDecision,
      decisionDateKey: activeDecision === "none" ? null : ptDateKey,
      forcedExhaustedDateKey: isForcedToday ? ptDateKey : null,
      forcedExhaustedReason:
        isForcedToday && typeof parsed.forcedExhaustedReason === "string"
          ? parsed.forcedExhaustedReason
          : null,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function writeStoredConfig(next: QuotaGuardConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(QUOTA_GUARD_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

function readStoredOfficialSnapshot(ptDateKey: string): OfficialQuotaSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(QUOTA_OFFICIAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfficialQuotaSnapshot>;
    if (!parsed || parsed.ptDateKey !== ptDateKey) return null;
    return {
      ptDateKey,
      fetchedAt: typeof parsed.fetchedAt === "string" ? parsed.fetchedAt : null,
      fetchedAtMs: Number(parsed.fetchedAtMs) || 0,
      status: parsed.status ?? null,
      totals: {
        reads: Math.max(0, Number(parsed.totals?.reads) || 0),
        writes: Math.max(0, Number(parsed.totals?.writes) || 0),
        deletes: Math.max(0, Number(parsed.totals?.deletes) || 0),
      },
      serverTracked: {
        reads: Math.max(0, Number(parsed.serverTracked?.reads) || 0),
        writes: Math.max(0, Number(parsed.serverTracked?.writes) || 0),
        deletes: Math.max(0, Number(parsed.serverTracked?.deletes) || 0),
      },
      localBaseline: {
        reads: Math.max(0, Number(parsed.localBaseline?.reads) || 0),
        writes: Math.max(0, Number(parsed.localBaseline?.writes) || 0),
        deletes: Math.max(0, Number(parsed.localBaseline?.deletes) || 0),
      },
    };
  } catch {
    return null;
  }
}

function writeStoredOfficialSnapshot(snapshot: OfficialQuotaSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(QUOTA_OFFICIAL_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage errors
  }
}

function syncFirestoreNetworkState(shouldBlock: boolean): void {
  if (typeof window === "undefined") return;
  if (networkDisabledState === shouldBlock) return;
  networkDisabledState = shouldBlock;
  if (shouldBlock) {
    disableNetwork(firebaseDb).catch(() => {});
  } else {
    enableNetwork(firebaseDb).catch(() => {});
  }
}

export function evaluateQuotaGuard(extraOp?: { op: FirestoreOpType; count: number }): QuotaGuardStatus {
  if (typeof window === "undefined") {
    return SERVER_QUOTA_GUARD_STATUS;
  }

  const windowInfo = getFirestoreQuotaWindow();
  const ptDateKey = windowInfo.ptDateKey;
  const config = readStoredConfig(ptDateKey);
  const localUsage = getLocalFirestoreUsage();
  const officialSnapshot = readStoredOfficialSnapshot(ptDateKey);
  const safetyLimits = computeSafetyLimits(config.safetyBufferPercent);
  const freeLimits: FirebaseQuotaTotals = { ...BLAZE_FREE_TIER_DAILY_LIMITS };

  const computeEffective = (key: keyof FirebaseQuotaTotals): number => {
    const localVal = localUsage[key];
    if (!officialSnapshot) return localVal;
    const remoteBase = Math.max(officialSnapshot.totals[key], officialSnapshot.serverTracked[key]);
    const localDelta = Math.max(0, localVal - officialSnapshot.localBaseline[key]);
    return Math.max(localVal, remoteBase + localDelta);
  };

  const effectiveUsage: FirebaseQuotaTotals = {
    reads: computeEffective("reads"),
    writes: computeEffective("writes"),
    deletes: computeEffective("deletes"),
  };

  const projectedUsage: FirebaseQuotaTotals = { ...effectiveUsage };
  if (extraOp && Number.isFinite(extraOp.count) && extraOp.count > 0) {
    const metricKey = opToMetricKey(extraOp.op);
    projectedUsage[metricKey] += Math.round(extraOp.count);
  }

  const metricKeys: Array<keyof FirebaseQuotaTotals> = ["reads", "writes", "deletes"];
  const exceededMetrics = metricKeys.filter((m) =>
    extraOp && opToMetricKey(extraOp.op) === m
      ? projectedUsage[m] > safetyLimits[m] || effectiveUsage[m] >= safetyLimits[m]
      : effectiveUsage[m] >= safetyLimits[m],
  );
  const nearLimitMetrics = metricKeys.filter(
    (m) => safetyLimits[m] > 0 && (effectiveUsage[m] / safetyLimits[m]) * 100 >= 80,
  );

  const highestUsagePercent = Math.max(
    ...metricKeys.map((m) => (safetyLimits[m] > 0 ? (effectiveUsage[m] / safetyLimits[m]) * 100 : 0)),
  );

  const forcedToday = config.forcedExhaustedDateKey === ptDateKey;
  let effectiveMode: QuotaGuardMode = "protected";
  if (config.manualCacheOnly || config.decision === "cache_only") {
    effectiveMode = "cache_only";
  } else if (!config.enabled) {
    effectiveMode = "unprotected";
  } else if (config.decision === "allow_billing") {
    effectiveMode = "allow_billing";
  } else if (exceededMetrics.length > 0 || forcedToday) {
    effectiveMode = "decision_required";
  }

  const isCacheOnly = effectiveMode === "cache_only";
  const isBillingAllowed = effectiveMode === "allow_billing";
  const isDecisionRequired = effectiveMode === "decision_required";
  const isBlocked = isCacheOnly || isDecisionRequired;

  return {
    ptDateKey,
    nextResetIso: windowInfo.nextResetIso,
    config,
    effectiveMode,
    isBlocked,
    isCacheOnly,
    isBillingAllowed,
    isDecisionRequired,
    effectiveUsage,
    safetyLimits,
    freeLimits,
    highestUsagePercent,
    exceededMetrics,
    nearLimitMetrics,
    officialSnapshot,
    modal: { ...modalState },
  };
}

export function isFirestoreCurrentlyBlocked(): boolean {
  if (typeof window === "undefined") return false;
  return evaluateQuotaGuard().isBlocked;
}

export function openQuotaGuardModal(options?: {
  simulation?: boolean;
  reason?: string;
  source?: string;
}): void {
  if (typeof window === "undefined") return;
  modalState = {
    open: true,
    simulation: Boolean(options?.simulation),
    reason: options?.reason ?? null,
    source: options?.source ?? null,
  };
  emitGuardUpdated();
}

export function closeQuotaGuardModal(): void {
  if (typeof window === "undefined") return;
  if (!modalState.open) return;
  modalState = { ...DEFAULT_MODAL_STATE };
  emitGuardUpdated();
}

export function assertFirestoreAllowed(
  op: FirestoreOpType,
  estimatedCount = 1,
  source = "firestore",
): void {
  if (typeof window === "undefined") return;
  const status = evaluateQuotaGuard({ op, count: estimatedCount });

  if (status.isCacheOnly) {
    syncFirestoreNetworkState(true);
    throw new FirebaseQuotaGuardError(
      `Mode Cache Saja aktif (0 operasi Firebase). Operasi ${source} dibatalkan.`,
      "QUOTA_CACHE_ONLY",
      op,
      source,
      status.exceededMetrics,
    );
  }

  if (status.isDecisionRequired) {
    syncFirestoreNetworkState(true);
    const reason =
      status.config.forcedExhaustedReason ||
      `Batas aman kuota gratis harian (${status.config.safetyBufferPercent}%) telah tercapai sebelum operasi ${source}.`;
    openQuotaGuardModal({
      simulation: false,
      reason,
      source,
    });
    throw new FirebaseQuotaGuardError(
      reason,
      "QUOTA_DECISION_REQUIRED",
      op,
      source,
      status.exceededMetrics,
    );
  }

  syncFirestoreNetworkState(false);
}

export function markQuotaExhaustedFromFirestoreError(source: string, message?: string): void {
  if (typeof window === "undefined") return;
  const { ptDateKey } = getFirestoreQuotaWindow();
  const current = readStoredConfig(ptDateKey);
  if (current.decision === "allow_billing" || current.manualCacheOnly) {
    return;
  }

  const next: QuotaGuardConfig = {
    ...current,
    forcedExhaustedDateKey: ptDateKey,
    forcedExhaustedReason:
      message ||
      `Firestore mengembalikan batas kuota / resource-exhausted saat menjalankan ${source}.`,
  };
  writeStoredConfig(next);
  syncFirestoreNetworkState(true);
  openQuotaGuardModal({
    simulation: false,
    reason: next.forcedExhaustedReason ?? undefined,
    source,
  });
  emitGuardUpdated();
}

async function syncPolicyToServer(payload: {
  enabled?: boolean;
  safetyBufferPercent?: number;
  manualCacheOnly?: boolean;
  decision?: QuotaGuardDecision;
}): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const token = await firebaseAuth.currentUser?.getIdToken().catch(() => null);
    if (!token) return;
    await fetch("/api/firebase-quota/guard", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // Best-effort server sync; localStorage remains authoritative in browser
  }
}

export async function chooseQuotaGuardDecision(
  decision: "cache_only" | "allow_billing" | "auto",
  options?: { manualCacheOnly?: boolean },
): Promise<void> {
  if (typeof window === "undefined") return;
  const { ptDateKey } = getFirestoreQuotaWindow();
  const current = readStoredConfig(ptDateKey);

  let next: QuotaGuardConfig;
  let serverPayload: {
    manualCacheOnly?: boolean;
    decision?: QuotaGuardDecision;
  };

  if (decision === "cache_only") {
    const isManual = Boolean(options?.manualCacheOnly);
    next = {
      ...current,
      manualCacheOnly: isManual ? true : current.manualCacheOnly,
      decision: "cache_only",
      decisionDateKey: ptDateKey,
    };
    serverPayload = {
      manualCacheOnly: next.manualCacheOnly,
      decision: "cache_only",
    };
  } else if (decision === "allow_billing") {
    next = {
      ...current,
      manualCacheOnly: false,
      decision: "allow_billing",
      decisionDateKey: ptDateKey,
    };
    serverPayload = {
      manualCacheOnly: false,
      decision: "allow_billing",
    };
  } else {
    next = {
      ...current,
      manualCacheOnly: false,
      decision: "none",
      decisionDateKey: null,
    };
    serverPayload = {
      manualCacheOnly: false,
      decision: "none",
    };
  }

  writeStoredConfig(next);
  modalState = { ...DEFAULT_MODAL_STATE };

  const nextStatus = evaluateQuotaGuard();
  syncFirestoreNetworkState(nextStatus.isBlocked);
  emitGuardUpdated();

  await syncPolicyToServer(serverPayload);
}

export async function updateQuotaGuardSettings(partial: {
  enabled?: boolean;
  safetyBufferPercent?: number;
  manualCacheOnly?: boolean;
}): Promise<void> {
  if (typeof window === "undefined") return;
  const { ptDateKey } = getFirestoreQuotaWindow();
  const current = readStoredConfig(ptDateKey);

  const next: QuotaGuardConfig = {
    ...current,
    enabled: typeof partial.enabled === "boolean" ? partial.enabled : current.enabled,
    safetyBufferPercent:
      partial.safetyBufferPercent !== undefined
        ? sanitizeBufferPercent(partial.safetyBufferPercent, current.safetyBufferPercent)
        : current.safetyBufferPercent,
    manualCacheOnly:
      typeof partial.manualCacheOnly === "boolean"
        ? partial.manualCacheOnly
        : current.manualCacheOnly,
  };

  if (partial.manualCacheOnly === false && current.decision === "cache_only") {
    next.decision = "none";
    next.decisionDateKey = null;
  }

  writeStoredConfig(next);
  const nextStatus = evaluateQuotaGuard();
  syncFirestoreNetworkState(nextStatus.isBlocked);
  emitGuardUpdated();

  await syncPolicyToServer({
    enabled: next.enabled,
    safetyBufferPercent: next.safetyBufferPercent,
    manualCacheOnly: next.manualCacheOnly,
    ...(partial.manualCacheOnly === false && current.decision === "cache_only"
      ? { decision: "none" as const }
      : {}),
  });
}

export function ingestQuotaApiResponse(json: FirebaseQuotaApiResponse): void {
  if (typeof window === "undefined") return;
  const ptDateKey = json.window?.ptDateKey || getFirestoreQuotaWindow().ptDateKey;
  const localUsage = getLocalFirestoreUsage();
  const previous = readStoredOfficialSnapshot(ptDateKey);

  const snapshot: OfficialQuotaSnapshot = {
    ptDateKey,
    fetchedAt: json.fetchedAt ?? new Date().toISOString(),
    fetchedAtMs: Date.now(),
    status: json.status,
    totals: json.totals
      ? {
          reads: Math.max(0, Number(json.totals.reads) || 0),
          writes: Math.max(0, Number(json.totals.writes) || 0),
          deletes: Math.max(0, Number(json.totals.deletes) || 0),
        }
      : (previous?.totals ?? { ...ZERO_TOTALS }),
    serverTracked: json.serverTracked
      ? {
          reads: Math.max(0, Number(json.serverTracked.reads) || 0),
          writes: Math.max(0, Number(json.serverTracked.writes) || 0),
          deletes: Math.max(0, Number(json.serverTracked.deletes) || 0),
        }
      : (previous?.serverTracked ?? { ...ZERO_TOTALS }),
    localBaseline: {
      reads: localUsage.reads,
      writes: localUsage.writes,
      deletes: localUsage.deletes,
    },
  };

  writeStoredOfficialSnapshot(snapshot);

  // Reconcile server-side cache_only or allow_billing decision for today if client has not decided yet
  const currentConfig = readStoredConfig(ptDateKey);
  if (json.guardState) {
    let configChanged = false;
    const nextConfig: QuotaGuardConfig = { ...currentConfig };

    if (
      currentConfig.decision === "none" &&
      json.guardState.decisionDateKey === ptDateKey &&
      (json.guardState.decision === "cache_only" || json.guardState.decision === "allow_billing")
    ) {
      nextConfig.decision = json.guardState.decision;
      nextConfig.decisionDateKey = ptDateKey;
      configChanged = true;
    }

    if (json.guardState.manualCacheOnly && !currentConfig.manualCacheOnly) {
      nextConfig.manualCacheOnly = true;
      configChanged = true;
    }

    if (configChanged) {
      writeStoredConfig(nextConfig);
    }
  }

  const nextStatus = evaluateQuotaGuard();
  syncFirestoreNetworkState(nextStatus.isBlocked);
  if (nextStatus.isDecisionRequired && !modalState.open) {
    openQuotaGuardModal({
      simulation: false,
      reason: `Pemakaian Firestore hari ini mencapai batas aman ${nextStatus.config.safetyBufferPercent}% kuota gratis.`,
      source: "Cloud Monitoring",
    });
    return;
  }

  emitGuardUpdated();
}

export async function refreshOfficialQuotaForGuard(options?: {
  force?: boolean;
  timeoutMs?: number;
}): Promise<FirebaseQuotaApiResponse | null> {
  if (typeof window === "undefined") return null;

  const force = Boolean(options?.force);
  const now = Date.now();
  const ptDateKey = getFirestoreQuotaWindow().ptDateKey;
  const existing = readStoredOfficialSnapshot(ptDateKey);

  if (!force && existing && now - existing.fetchedAtMs < 45_000) {
    return null;
  }
  if (!force && now - lastQuotaFetchAttemptMs < 15_000) {
    return inFlightQuotaRefresh;
  }

  if (inFlightQuotaRefresh) {
    return inFlightQuotaRefresh;
  }

  lastQuotaFetchAttemptMs = now;
  const timeoutMs = options?.timeoutMs ?? 5000;

  inFlightQuotaRefresh = (async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(force ? "/api/firebase-quota?refresh=1" : "/api/firebase-quota", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const json = (await res.json()) as FirebaseQuotaApiResponse;
      ingestQuotaApiResponse(json);
      return json;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timer);
      inFlightQuotaRefresh = null;
    }
  })();

  return inFlightQuotaRefresh;
}

export function subscribeQuotaGuard(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (event: StorageEvent) => {
    if (
      !event.key ||
      event.key === QUOTA_GUARD_STORAGE_KEY ||
      event.key === QUOTA_OFFICIAL_STORAGE_KEY ||
      event.key === FIRESTORE_USAGE_STORAGE_KEY
    ) {
      onStoreChange();
    }
  };
  window.addEventListener(QUOTA_GUARD_EVENT, onStoreChange);
  window.addEventListener(FIRESTORE_USAGE_EVENT, onStoreChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(QUOTA_GUARD_EVENT, onStoreChange);
    window.removeEventListener(FIRESTORE_USAGE_EVENT, onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
}

export function getQuotaGuardSnapshot(): QuotaGuardStatus {
  if (typeof window === "undefined") {
    return SERVER_QUOTA_GUARD_STATUS;
  }
  const ptDateKey = getFirestoreQuotaWindow().ptDateKey;
  const rawConfig = window.localStorage.getItem(QUOTA_GUARD_STORAGE_KEY) ?? "";
  const rawOfficial = window.localStorage.getItem(QUOTA_OFFICIAL_STORAGE_KEY) ?? "";
  const rawUsage = window.localStorage.getItem(FIRESTORE_USAGE_STORAGE_KEY) ?? "";
  const modalKey = `${modalState.open}:${modalState.simulation}:${modalState.reason ?? ""}:${modalState.source ?? ""}`;
  const compositeKey = `${ptDateKey}::${rawConfig}::${rawOfficial}::${rawUsage}::${modalKey}`;

  if (compositeKey === cachedSnapshotKey) {
    return cachedSnapshotValue;
  }

  cachedSnapshotKey = compositeKey;
  cachedSnapshotValue = evaluateQuotaGuard();
  return cachedSnapshotValue;
}

export function getServerQuotaGuardSnapshot(): QuotaGuardStatus {
  return SERVER_QUOTA_GUARD_STATUS;
}
