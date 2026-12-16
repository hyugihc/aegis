"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  Activity,
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  Database,
  ExternalLink,
  Flame,
  Gauge,
  HardDrive,
  Info,
  KeyRound,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "@/components/ui/card";
import { formInputClass } from "@/components/aegis/constants";
import {
  FIRESTORE_USAGE_EVENT,
  FIRESTORE_USAGE_STORAGE_KEY,
  SPARK_DAILY_LIMITS,
  getFirestoreQuotaWindow,
  getLocalFirestoreUsage,
  resetLocalFirestoreUsage,
  type FirebaseQuotaApiResponse,
  type FirestoreOpType,
  type LocalFirestoreUsage,
} from "@/lib/firebase-usage-tracker";
import {
  chooseQuotaGuardDecision,
  ingestQuotaApiResponse,
  openQuotaGuardModal,
  updateQuotaGuardSettings,
} from "@/lib/firebase-quota-guard";
import { useFirebaseQuotaGuard } from "@/lib/use-firebase-quota-guard";
import { usePortfolioContext } from "@/context/portfolio-context";
import { useMounted } from "@/lib/use-mounted";

const PLAN_STORAGE_KEY = "aegis_firebase_quota_plan_v1";
const PLAN_UPDATED_EVENT = "aegis:firebase-quota-plan-updated";

type PlanMode = "spark" | "blaze";

interface QuotaPlanConfig {
  mode: PlanMode;
  customLimits: {
    reads: number;
    writes: number;
    deletes: number;
  };
}

const DEFAULT_PLAN_CONFIG: QuotaPlanConfig = {
  mode: "spark",
  customLimits: {
    reads: 250_000,
    writes: 100_000,
    deletes: 100_000,
  },
};

const SERVER_LOCAL_USAGE: LocalFirestoreUsage = {
  ptDateKey: "",
  reads: 0,
  writes: 0,
  deletes: 0,
  lastUpdatedAt: null,
  recentOps: [],
};

let cachedUsageKey = "";
let cachedUsageValue: LocalFirestoreUsage = SERVER_LOCAL_USAGE;

function subscribeLocalUsage(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (event: StorageEvent) => {
    if (!event.key || event.key === FIRESTORE_USAGE_STORAGE_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener(FIRESTORE_USAGE_EVENT, onStoreChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(FIRESTORE_USAGE_EVENT, onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
}

function getLocalUsageSnapshot(): LocalFirestoreUsage {
  if (typeof window === "undefined") return SERVER_LOCAL_USAGE;
  const raw = window.localStorage.getItem(FIRESTORE_USAGE_STORAGE_KEY) ?? "";
  const ptDateKey = getFirestoreQuotaWindow().ptDateKey;
  const cacheKey = `${ptDateKey}::${raw}`;
  if (cacheKey === cachedUsageKey) {
    return cachedUsageValue;
  }
  cachedUsageKey = cacheKey;
  cachedUsageValue = getLocalFirestoreUsage();
  return cachedUsageValue;
}

function getServerUsageSnapshot(): LocalFirestoreUsage {
  return SERVER_LOCAL_USAGE;
}

let cachedPlanRaw: string | null = null;
let cachedPlanValue: QuotaPlanConfig = DEFAULT_PLAN_CONFIG;

function subscribePlanConfig(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (event: StorageEvent) => {
    if (!event.key || event.key === PLAN_STORAGE_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener(PLAN_UPDATED_EVENT, onStoreChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(PLAN_UPDATED_EVENT, onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
}

function sanitizeLimit(value: unknown, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 1 ? Math.round(num) : fallback;
}

function getPlanSnapshot(): QuotaPlanConfig {
  if (typeof window === "undefined") return DEFAULT_PLAN_CONFIG;
  const raw = window.localStorage.getItem(PLAN_STORAGE_KEY);
  if (raw === cachedPlanRaw) {
    return cachedPlanValue;
  }
  cachedPlanRaw = raw;
  if (!raw) {
    cachedPlanValue = DEFAULT_PLAN_CONFIG;
    return cachedPlanValue;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<QuotaPlanConfig>;
    cachedPlanValue = {
      mode: parsed.mode === "blaze" ? "blaze" : "spark",
      customLimits: {
        reads: sanitizeLimit(parsed.customLimits?.reads, DEFAULT_PLAN_CONFIG.customLimits.reads),
        writes: sanitizeLimit(parsed.customLimits?.writes, DEFAULT_PLAN_CONFIG.customLimits.writes),
        deletes: sanitizeLimit(parsed.customLimits?.deletes, DEFAULT_PLAN_CONFIG.customLimits.deletes),
      },
    };
  } catch {
    cachedPlanValue = DEFAULT_PLAN_CONFIG;
  }
  return cachedPlanValue;
}

function getServerPlanSnapshot(): QuotaPlanConfig {
  return DEFAULT_PLAN_CONFIG;
}

function savePlanConfig(next: QuotaPlanConfig) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent(PLAN_UPDATED_EVENT));
}

function formatNumber(value: number) {
  return value.toLocaleString("id-ID");
}

function formatLocalTime(iso: string | null | undefined, withSeconds = false) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    ...(withSeconds ? { second: "2-digit" } : {}),
  });
}

function formatCountdown(targetIso: string, nowMs: number | null) {
  if (nowMs === null) return "—";
  const diffMs = Math.max(0, Date.parse(targetIso) - nowMs);
  const totalMinutes = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours} jam ${minutes} menit lagi`;
}

function getBarTone(ratioPercent: number) {
  if (ratioPercent >= 90) {
    return {
      bar: "bg-rose-500",
      badge: "border-rose-400/35 bg-rose-500/15 text-rose-300",
      text: "text-rose-300",
    };
  }
  if (ratioPercent >= 70) {
    return {
      bar: "bg-amber-400",
      badge: "border-amber-400/35 bg-amber-500/15 text-amber-300",
      text: "text-amber-300",
    };
  }
  return {
    bar: "bg-emerald-400",
    badge: "border-emerald-400/35 bg-emerald-500/15 text-emerald-300",
    text: "text-emerald-300",
  };
}

function opBadgeClass(op: FirestoreOpType) {
  if (op === "read") return "border-sky-400/30 bg-sky-500/15 text-sky-300";
  if (op === "write") return "border-amber-400/30 bg-amber-500/15 text-amber-300";
  return "border-rose-400/30 bg-rose-500/15 text-rose-300";
}

export function FirebaseQuotaPanel() {
  const mounted = useMounted();
  const guard = useFirebaseQuotaGuard();
  const { hasUnsyncedLocalChanges, retrySyncNow } = usePortfolioContext();
  const localUsage = useSyncExternalStore(subscribeLocalUsage, getLocalUsageSnapshot, getServerUsageSnapshot);
  const planConfig = useSyncExternalStore(subscribePlanConfig, getPlanSnapshot, getServerPlanSnapshot);

  const [quota, setQuota] = useState<FirebaseQuotaApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [showOpsLog, setShowOpsLog] = useState(true);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const loadQuota = useCallback(async (forceRefresh: boolean) => {
    try {
      const res = await fetch(forceRefresh ? "/api/firebase-quota?refresh=1" : "/api/firebase-quota", {
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = (await res.json()) as FirebaseQuotaApiResponse;
      setQuota(json);
      ingestQuotaApiResponse(json);
      setFetchError(null);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : "Gagal menghubungi server.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/firebase-quota", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return (await res.json()) as FirebaseQuotaApiResponse;
      })
      .then((json) => {
        if (cancelled) return;
        setQuota(json);
        ingestQuotaApiResponse(json);
        setFetchError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setFetchError(err instanceof Error ? err.message : "Gagal menghubungi server.");
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const initTimer = window.setTimeout(() => setNowMs(Date.now()), 0);
    const interval = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, []);

  function handleRefresh() {
    setRefreshing(true);
    void loadQuota(true);
  }

  function handleCopyClientEmail(email: string) {
    navigator.clipboard.writeText(email);
    setCopiedEmail(true);
    window.setTimeout(() => setCopiedEmail(false), 2000);
  }

  const fallbackWindow = useMemo(() => getFirestoreQuotaWindow(), []);
  const activeWindow = quota?.window ?? fallbackWindow;
  const projectId = quota?.projectId || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "murub-1eb94";

  const activeLimits =
    planConfig.mode === "spark" ? SPARK_DAILY_LIMITS : planConfig.customLimits;

  const isOfficialReady = quota?.status === "ok" && Boolean(quota.totals);

  const chartData = useMemo(() => {
    if (!quota?.hourly?.length) return [];
    return quota.hourly.map((point) => {
      const dt = new Date(point.hourIso);
      const label = Number.isNaN(dt.getTime())
        ? point.hourIso
        : dt.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
      return {
        hour: label,
        Reads: point.reads,
        Writes: point.writes,
        Deletes: point.deletes,
      };
    });
  }, [quota]);

  const hasChartActivity = useMemo(
    () => chartData.some((item) => item.Reads > 0 || item.Writes > 0 || item.Deletes > 0),
    [chartData],
  );

  const statusMeta = useMemo(() => {
    if (loading && !quota) {
      return {
        label: "Memeriksa Cloud Monitoring...",
        badgeClass: "border-white/15 bg-white/5 text-zinc-300",
        dotClass: "bg-zinc-400 animate-pulse",
      };
    }
    if (fetchError) {
      return {
        label: "Koneksi API Bermasalah",
        badgeClass: "border-rose-400/35 bg-rose-500/10 text-rose-300",
        dotClass: "bg-rose-400",
      };
    }
    switch (quota?.status) {
      case "ok":
        return {
          label: "Cloud Monitoring Active",
          badgeClass: "border-emerald-400/35 bg-emerald-500/10 text-emerald-300",
          dotClass: "bg-emerald-400 animate-pulse",
        };
      case "not_configured":
        return {
          label: "Perlu Setup Service Account",
          badgeClass: "border-amber-400/35 bg-amber-500/10 text-amber-300",
          dotClass: "bg-amber-400",
        };
      case "permission_denied":
        return {
          label: "Butuh Role Monitoring Viewer",
          badgeClass: "border-amber-400/35 bg-amber-500/10 text-amber-300",
          dotClass: "bg-amber-400",
        };
      case "api_disabled":
        return {
          label: "Monitoring API Nonaktif",
          badgeClass: "border-rose-400/35 bg-rose-500/10 text-rose-300",
          dotClass: "bg-rose-400",
        };
      default:
        return {
          label: "Gagal Memuat Metrik",
          badgeClass: "border-rose-400/35 bg-rose-500/10 text-rose-300",
          dotClass: "bg-rose-400",
        };
    }
  }, [fetchError, loading, quota]);

  const kpiDefinitions: Array<{
    key: "reads" | "writes" | "deletes";
    label: string;
    subtitle: string;
    Icon: typeof Database;
  }> = [
    {
      key: "reads",
      label: "Document Reads",
      subtitle: "Operasi baca dokumen Firestore hari ini",
      Icon: BookOpen,
    },
    {
      key: "writes",
      label: "Document Writes",
      subtitle: "Operasi tulis & update dokumen hari ini",
      Icon: Pencil,
    },
    {
      key: "deletes",
      label: "Document Deletes",
      subtitle: "Operasi hapus dokumen hari ini",
      Icon: Trash2,
    },
  ];

  const resetLocalTime = mounted ? formatLocalTime(activeWindow.nextResetIso) : "—";
  const countdownText = mounted ? formatCountdown(activeWindow.nextResetIso, nowMs) : "—";
  const lastFetchedText = mounted ? formatLocalTime(quota?.fetchedAt, true) : "—";

  async function handleManualSyncNow() {
    setSyncingNow(true);
    try {
      await retrySyncNow();
    } finally {
      setSyncingNow(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Blaze Anti-Billing Protection Guard Card */}
      <Card
        className={`p-5 ${
          guard.isDecisionRequired
            ? "border-rose-400/35"
            : guard.isBillingAllowed
              ? "border-rose-400/30"
              : guard.isCacheOnly
                ? "border-sky-400/30"
                : "border-emerald-400/25"
        }`}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
                guard.isDecisionRequired || guard.isBillingAllowed
                  ? "border-rose-400/35 bg-rose-500/15 text-rose-300"
                  : guard.isCacheOnly
                    ? "border-sky-400/35 bg-sky-500/15 text-sky-300"
                    : "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
              }`}
            >
              {guard.isCacheOnly ? (
                <HardDrive size={19} />
              ) : guard.isDecisionRequired ? (
                <ShieldAlert size={19} />
              ) : guard.isBillingAllowed ? (
                <CreditCard size={19} />
              ) : (
                <ShieldCheck size={19} />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-300/85">
                  Blaze Plan Protection
                </p>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                    guard.isDecisionRequired
                      ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
                      : guard.isBillingAllowed
                        ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
                        : guard.isCacheOnly
                          ? "border-sky-400/40 bg-sky-500/15 text-sky-200"
                          : guard.config.enabled
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                            : "border-zinc-600 bg-zinc-800/60 text-zinc-400"
                  }`}
                >
                  {guard.isDecisionRequired
                    ? "Kuota Habis — Firebase Ditahan"
                    : guard.isBillingAllowed
                      ? "Lanjut Dengan Tagihan (Hari Ini)"
                      : guard.isCacheOnly
                        ? "Mode Cache Saja (0 Firebase)"
                        : guard.config.enabled
                          ? "Proteksi Gratis Aktif"
                          : "Proteksi Nonaktif"}
                </span>
              </div>
              <h3 className="mt-0.5 text-lg font-semibold text-white">
                Perlindungan Anti-Tagihan Blaze Plan
              </h3>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-400">
                Mencegah biaya kartu pada Blaze Plan dengan menghentikan operasi Firebase secara otomatis sebelum kuota
                gratis harian habis (50.000 reads · 20.000 writes · 20.000 deletes).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                openQuotaGuardModal({
                  simulation: true,
                  reason: "Simulasi uji coba: batas aman kuota gratis harian tercapai.",
                  source: "Simulasi Pengaturan",
                })
              }
              className="secondary-button h-9 px-3 text-xs cursor-pointer"
            >
              <ShieldAlert size={14} className="text-amber-300" />
              Uji Dialog Perlindungan
            </button>

            <button
              type="button"
              onClick={() => void updateQuotaGuardSettings({ enabled: !guard.config.enabled })}
              className={`rounded-lg border px-3 h-9 text-xs font-semibold transition cursor-pointer ${
                guard.config.enabled
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                  : "border-rose-400/35 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20"
              }`}
            >
              {guard.config.enabled ? "Proteksi: ON" : "Proteksi: OFF"}
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-4 border-t border-white/10 pt-4 lg:grid-cols-2">
          {/* Safety Buffer Selector */}
          <div>
            <p className="text-xs font-medium text-zinc-300">Batas Aman (Safety Buffer)</p>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Buffer mengantisipasi jeda laporan Cloud Monitoring (±1–4 menit) agar operasi berhenti sebelum benar-benar
              menyentuh batas gratis.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {[
                { pct: 80, label: "80% (40k / 16k)" },
                { pct: 90, label: "90% (45k / 18k · Rekomendasi)" },
                { pct: 95, label: "95% (47.5k / 19k)" },
                { pct: 100, label: "100% (50k / 20k)" },
              ].map((opt) => {
                const active = guard.config.safetyBufferPercent === opt.pct;
                return (
                  <button
                    key={opt.pct}
                    type="button"
                    onClick={() => void updateQuotaGuardSettings({ safetyBufferPercent: opt.pct })}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                      active
                        ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                        : "border-white/10 bg-black/20 text-zinc-400 hover:border-white/20 hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Direct Mode Switcher */}
          <div>
            <p className="text-xs font-medium text-zinc-300">Mode Operasi Saat Ini</p>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Pindah ke Mode Cache Saja kapan saja untuk bekerja 100% dari cache browser dengan 0 operasi Firebase.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void chooseQuotaGuardDecision("auto")}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  !guard.isCacheOnly && !guard.isBillingAllowed
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                    : "border-white/10 bg-black/20 text-zinc-400 hover:border-white/20 hover:text-white"
                }`}
              >
                Auto Protect (Gratis)
              </button>

              <button
                type="button"
                onClick={() => void chooseQuotaGuardDecision("cache_only", { manualCacheOnly: true })}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  guard.isCacheOnly
                    ? "border-sky-400/50 bg-sky-500/15 text-sky-200"
                    : "border-white/10 bg-black/20 text-zinc-400 hover:border-white/20 hover:text-white"
                }`}
              >
                <HardDrive size={13} />
                Mode Cache Saja (0 Firebase)
              </button>

              {guard.isDecisionRequired ? (
                <button
                  type="button"
                  onClick={() => openQuotaGuardModal({ source: "Settings Guard Card" })}
                  className="rounded-lg border border-rose-400/45 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-500/30 cursor-pointer"
                >
                  Pilih Tindakan Sekarang
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {/* Unsynced local edits / Billing active banner */}
        {guard.isBillingAllowed ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            <span>
              Mode <strong>Lanjut Dengan Tagihan</strong> sedang aktif hari ini. Operasi di atas kuota gratis ditagihkan
              ke kartu Blaze Anda.
            </span>
            <button
              type="button"
              onClick={() => void chooseQuotaGuardDecision("cache_only", { manualCacheOnly: true })}
              className="rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30 cursor-pointer"
            >
              Hentikan &amp; Pindah ke Cache Saja
            </button>
          </div>
        ) : null}

        {hasUnsyncedLocalChanges ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            <span>
              Ada perubahan portofolio yang tersimpan di cache lokal dan belum disinkronkan ke Firebase.
            </span>
            {!guard.isBlocked ? (
              <button
                type="button"
                onClick={() => void handleManualSyncNow()}
                disabled={syncingNow}
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/40 bg-amber-400/20 px-3 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-400/30 disabled:opacity-60 cursor-pointer"
              >
                {syncingNow ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                Sinkronkan Perubahan Lokal ke Firebase
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
          <span>
            Pemakaian Efektif Terjaga: Reads{" "}
            <strong className="text-zinc-300">{formatNumber(guard.effectiveUsage.reads)}</strong>/
            {formatNumber(guard.safetyLimits.reads)} · Writes{" "}
            <strong className="text-zinc-300">{formatNumber(guard.effectiveUsage.writes)}</strong>/
            {formatNumber(guard.safetyLimits.writes)} · Deletes{" "}
            <strong className="text-zinc-300">{formatNumber(guard.effectiveUsage.deletes)}</strong>/
            {formatNumber(guard.safetyLimits.deletes)}
          </span>
          <a
            href={`https://console.cloud.google.com/billing?project=${encodeURIComponent(projectId)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-amber-300/90 hover:text-amber-200"
          >
            <ExternalLink size={11} />
            Pasang Billing Budget Alert ($1) di Google Cloud
          </a>
        </div>
      </Card>

      {/* Header & Controls */}
      <Card className="p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-300/25 bg-amber-400/10 text-amber-300">
              <Gauge size={19} />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-500">
                Cloud Firestore
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-semibold text-white">Firebase Quota Monitor</h3>
                <span className="rounded-md border border-white/10 bg-black/25 px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                  {projectId}
                </span>
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Pantau pemakaian kuota harian Cloud Firestore (Read, Write, Delete) sejak reset pukul 00:00 PT.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${statusMeta.badgeClass}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
              {statusMeta.label}
            </span>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading || refreshing}
              className="secondary-button h-9 px-3 text-xs cursor-pointer"
            >
              {refreshing || loading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <RefreshCw size={14} />
              )}
              Refresh
            </button>

            <a
              href={`https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/firestore/usage`}
              target="_blank"
              rel="noreferrer"
              className="secondary-button h-9 px-3 text-xs"
            >
              <ExternalLink size={14} /> Firebase Console
            </a>
          </div>
        </div>

        {/* Plan Selector & Reset Strip */}
        <div className="mt-5 grid gap-4 border-t border-white/10 pt-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-zinc-400 mr-1">Batas Kuota:</span>
            <button
              type="button"
              onClick={() => savePlanConfig({ ...planConfig, mode: "spark" })}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                planConfig.mode === "spark"
                  ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                  : "border-white/10 bg-black/20 text-zinc-400 hover:border-white/20 hover:text-white"
              }`}
            >
              Spark (Gratis · 50k / 20k / 20k)
            </button>
            <button
              type="button"
              onClick={() => savePlanConfig({ ...planConfig, mode: "blaze" })}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                planConfig.mode === "blaze"
                  ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                  : "border-white/10 bg-black/20 text-zinc-400 hover:border-white/20 hover:text-white"
              }`}
            >
              Blaze (Custom Target)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <Clock size={13} className="text-amber-300" />
              Reset: <strong className="text-zinc-200">{resetLocalTime}</strong> ({countdownText})
            </span>
            <span className="text-zinc-600">·</span>
            <span>
              Tanggal PT: <strong className="font-mono text-zinc-300">{activeWindow.ptDateKey}</strong>
            </span>
            {quota?.fetchedAt ? (
              <>
                <span className="text-zinc-600">·</span>
                <span>
                  Update: <strong className="text-zinc-300">{lastFetchedText}</strong>
                  {quota.cached ? " (cache 60s)" : ""}
                </span>
              </>
            ) : null}
          </div>
        </div>

        {/* Custom Blaze Threshold Inputs */}
        {planConfig.mode === "blaze" ? (
          <div className="mt-4 grid gap-3 rounded-xl border border-amber-400/20 bg-amber-500/5 p-3.5 sm:grid-cols-3">
            <label className="text-xs text-zinc-400">
              Target Harian Reads
              <input
                type="number"
                min={1}
                step={1000}
                value={planConfig.customLimits.reads}
                onChange={(e) =>
                  savePlanConfig({
                    ...planConfig,
                    customLimits: {
                      ...planConfig.customLimits,
                      reads: sanitizeLimit(e.target.value, planConfig.customLimits.reads),
                    },
                  })
                }
                className={formInputClass}
              />
            </label>
            <label className="text-xs text-zinc-400">
              Target Harian Writes
              <input
                type="number"
                min={1}
                step={1000}
                value={planConfig.customLimits.writes}
                onChange={(e) =>
                  savePlanConfig({
                    ...planConfig,
                    customLimits: {
                      ...planConfig.customLimits,
                      writes: sanitizeLimit(e.target.value, planConfig.customLimits.writes),
                    },
                  })
                }
                className={formInputClass}
              />
            </label>
            <label className="text-xs text-zinc-400">
              Target Harian Deletes
              <input
                type="number"
                min={1}
                step={1000}
                value={planConfig.customLimits.deletes}
                onChange={(e) =>
                  savePlanConfig({
                    ...planConfig,
                    customLimits: {
                      ...planConfig.customLimits,
                      deletes: sanitizeLimit(e.target.value, planConfig.customLimits.deletes),
                    },
                  })
                }
                className={formInputClass}
              />
            </label>
          </div>
        ) : null}
      </Card>

      {/* Official Project KPI Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        {kpiDefinitions.map(({ key, label, subtitle, Icon }) => {
          const limit = activeLimits[key];
          const used = isOfficialReady && quota?.totals ? quota.totals[key] : null;
          const pct = used !== null && limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
          const rawPct = used !== null && limit > 0 ? (used / limit) * 100 : 0;
          const remaining = used !== null ? Math.max(0, limit - used) : null;
          const tone = getBarTone(rawPct);

          return (
            <Card key={key} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-black/25 text-amber-300">
                    <Icon size={17} />
                  </span>
                  <div>
                    <h4 className="text-sm font-semibold text-white">{label}</h4>
                    <p className="text-[11px] text-zinc-500">{subtitle}</p>
                  </div>
                </div>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    used !== null
                      ? tone.badge
                      : "border-white/10 bg-black/20 text-zinc-500"
                  }`}
                >
                  {used !== null ? `${rawPct.toFixed(1)}%` : "—"}
                </span>
              </div>

              <div className="mt-4 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-bold tracking-tight text-white">
                  {used !== null ? formatNumber(used) : "—"}
                </span>
                <span className="text-xs text-zinc-400">
                  / {formatNumber(limit)} {planConfig.mode === "spark" ? "gratis" : "target"}
                </span>
              </div>

              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${used !== null ? tone.bar : "bg-zinc-600/40"}`}
                  style={{ width: `${used !== null ? Math.max(used > 0 ? 2 : 0, pct) : 0}%` }}
                />
              </div>

              <div className="mt-3 flex items-center justify-between text-[11px] text-zinc-500">
                <span>
                  {remaining !== null
                    ? `Sisa: ${formatNumber(remaining)}`
                    : "Menunggu Cloud Monitoring"}
                </span>
                <span>{used !== null && used > limit ? "Melebihi kuota!" : "Per hari (PT)"}</span>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Latency / Official Metric Info OR Contextual Setup Guide */}
      {isOfficialReady ? (
        <Card className="p-5">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-500">
                Cloud Monitoring Timeline
              </p>
              <h4 className="text-base font-semibold text-white">
                Aktivitas Firestore Per Jam (Hari Ini)
              </h4>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/20 px-2.5 py-1 text-[11px] text-zinc-400">
              <Info size={12} className="text-amber-300" />
              Metrik Cloud Monitoring memiliki jeda ±1–4 menit dari Firebase Console.
            </span>
          </div>

          {hasChartActivity ? (
            <div className="h-60 w-full">
              {mounted ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 6, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
                    <XAxis dataKey="hour" tick={{ fill: "#a1a1aa", fontSize: 11 }} />
                    <YAxis
                      allowDecimals={false}
                      tickFormatter={(val) => formatNumber(Number(val ?? 0))}
                      tick={{ fill: "#a1a1aa", fontSize: 11 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "rgba(18, 18, 18, 0.95)",
                        borderColor: "rgba(245, 158, 11, 0.35)",
                        borderRadius: "8px",
                        fontSize: "12px",
                        color: "#f4f4f5",
                      }}
                      formatter={(value) => formatNumber(Number(value ?? 0))}
                    />
                    <Bar dataKey="Reads" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Writes" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Deletes" fill="#fb7185" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : null}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 bg-black/20 px-4 py-8 text-center text-xs text-zinc-400">
              Belum ada aktivitas Read/Write/Delete yang tercatat di Cloud Monitoring untuk periode hari ini ({activeWindow.ptDateKey} PT).
            </div>
          )}
        </Card>
      ) : (
        <SetupGuideCard
          quota={quota}
          fetchError={fetchError}
          loading={loading}
          projectId={projectId}
          copiedEmail={copiedEmail}
          onCopyEmail={handleCopyClientEmail}
          onRetry={handleRefresh}
        />
      )}

      {/* Local Browser Activity Panel (Always Active) */}
      <Card className="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-300/20 bg-amber-400/10 text-amber-300">
              <Activity size={17} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="font-semibold text-white">Aktivitas Browser Ini (Real-Time Lokal)</h4>
                <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  Zero Extra Writes
                </span>
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                Menghitung operasi Firestore yang dikirim dari browser ini pada hari kuota{" "}
                <span className="font-mono text-zinc-300">{localUsage.ptDateKey || activeWindow.ptDateKey}</span> PT
                (tidak termasuk request dari perangkat lain, MCP, atau Firebase Console).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowOpsLog((prev) => !prev)}
              className="secondary-button h-8 px-2.5 text-xs cursor-pointer"
            >
              {showOpsLog ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              Log ({localUsage.recentOps.length})
            </button>
            <button
              type="button"
              onClick={() => resetLocalFirestoreUsage()}
              className="secondary-button h-8 px-2.5 text-xs cursor-pointer"
            >
              <RotateCcw size={13} /> Reset Counter Lokal
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {(
            [
              { key: "reads", label: "Reads Lokal", value: localUsage.reads },
              { key: "writes", label: "Writes Lokal", value: localUsage.writes },
              { key: "deletes", label: "Deletes Lokal", value: localUsage.deletes },
            ] as const
          ).map((item) => {
            const limit = activeLimits[item.key];
            const pct = limit > 0 ? ((item.value / limit) * 100).toFixed(2) : "0.00";
            return (
              <div
                key={item.key}
                className="rounded-xl border border-white/10 bg-black/20 px-4 py-3"
              >
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>{item.label}</span>
                  <span className="font-mono text-[11px] text-zinc-500">{pct}% batas</span>
                </div>
                <p className="mt-1 text-xl font-bold text-white">{formatNumber(item.value)}</p>
              </div>
            );
          })}
        </div>

        {showOpsLog ? (
          <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3">
            <div className="mb-2 flex items-center justify-between text-[11px] text-zinc-500">
              <span className="font-semibold uppercase tracking-wider">10 Operasi Terakhir</span>
              <span>
                Update terakhir: {mounted ? formatLocalTime(localUsage.lastUpdatedAt, true) : "—"}
              </span>
            </div>
            {localUsage.recentOps.length === 0 ? (
              <p className="py-3 text-center text-xs text-zinc-500">
                Belum ada operasi Firestore dari sesi browser ini hari ini.
              </p>
            ) : (
              <div className="divide-y divide-white/5">
                {localUsage.recentOps.slice(0, 10).map((entry, idx) => (
                  <div
                    key={`${entry.at}-${entry.source}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${opBadgeClass(entry.op)}`}
                      >
                        {entry.op}
                      </span>
                      <span className="truncate font-mono text-[11px] text-zinc-300">
                        {entry.source}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-zinc-400">
                      <strong className="text-white">+{formatNumber(entry.count)} dok</strong>
                      <span className="font-mono text-zinc-500">
                        {mounted ? formatLocalTime(entry.at, true) : "—"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </Card>
    </div>
  );
}

function SetupGuideCard({
  quota,
  fetchError,
  loading,
  projectId,
  copiedEmail,
  onCopyEmail,
  onRetry,
}: {
  quota: FirebaseQuotaApiResponse | null;
  fetchError: string | null;
  loading: boolean;
  projectId: string;
  copiedEmail: boolean;
  onCopyEmail: (email: string) => void;
  onRetry: () => void;
}) {
  if (loading && !quota) {
    return (
      <Card className="p-5">
        <div className="flex items-center gap-3 text-sm text-zinc-400">
          <Loader2 size={16} className="animate-spin text-amber-300" />
          Mengambil metrik resmi dari Google Cloud Monitoring API...
        </div>
      </Card>
    );
  }

  const status = fetchError ? "error" : quota?.status;

  if (status === "not_configured") {
    return (
      <Card className="border-amber-400/25 p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-500/10 text-amber-300">
            <KeyRound size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300/80">
              Setup Diperlukan untuk Data Total Project
            </p>
            <h4 className="mt-0.5 font-semibold text-white">
              Hubungkan Service Account Firebase Admin
            </h4>
            <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
              Angka resmi project-wide diambil dari Google Cloud Monitoring API di sisi server. Saat ini kredensial
              Service Account belum terdeteksi di environment server.
            </p>

            <ol className="mt-3 list-decimal space-y-2 pl-4 text-xs text-zinc-300">
              <li>
                Buka{" "}
                <a
                  href={`https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/settings/serviceaccounts/adminsdk`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-300 underline hover:text-amber-200"
                >
                  Firebase Console → Service Accounts
                </a>{" "}
                lalu klik <strong>Generate new private key</strong> (file JSON).
              </li>
              <li>
                Tambahkan ke <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-amber-200">.env.local</code>{" "}
                (atau Environment Variables Vercel): set{" "}
                <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-amber-200">FIREBASE_SERVICE_ACCOUNT</code>{" "}
                (isi JSON satu baris), atau{" "}
                <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-amber-200">FIREBASE_CLIENT_EMAIL</code> +{" "}
                <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-amber-200">FIREBASE_PRIVATE_KEY</code>.
              </li>
              <li>
                Pastikan Service Account tersebut memiliki role{" "}
                <strong className="text-white">Monitoring Viewer</strong> (
                <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-[11px]">roles/monitoring.viewer</code>) di{" "}
                <a
                  href={`https://console.cloud.google.com/iam-admin/iam?project=${encodeURIComponent(projectId)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-300 underline hover:text-amber-200"
                >
                  Google Cloud IAM
                </a>
                , lalu restart server &amp; klik Refresh.
              </li>
            </ol>
          </div>
        </div>
      </Card>
    );
  }

  if (status === "permission_denied") {
    return (
      <Card className="border-amber-400/25 p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-500/10 text-amber-300">
            <ShieldAlert size={18} />
          </div>
          <div className="min-w-0 flex-1 space-y-2.5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300/80">
                Izin IAM Diperlukan
              </p>
              <h4 className="mt-0.5 font-semibold text-white">
                Service Account Belum Punya Role Monitoring Viewer
              </h4>
              <p className="mt-1 text-xs text-zinc-400">
                Tambahkan role <strong className="text-white">Monitoring Viewer</strong> (
                <code className="font-mono text-amber-200">roles/monitoring.viewer</code>) ke Service Account berikut
                di Google Cloud IAM:
              </p>
            </div>

            {quota?.clientEmail ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-xs">
                <span className="truncate font-mono text-amber-200">{quota.clientEmail}</span>
                <button
                  type="button"
                  onClick={() => onCopyEmail(quota.clientEmail!)}
                  className="ml-auto inline-flex items-center gap-1 text-zinc-300 hover:text-white cursor-pointer"
                >
                  {copiedEmail ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                  {copiedEmail ? "Tersalin" : "Salin Email"}
                </button>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href={`https://console.cloud.google.com/iam-admin/iam?project=${encodeURIComponent(projectId)}`}
                target="_blank"
                rel="noreferrer"
                className="secondary-button h-8 px-3 text-xs"
              >
                <ExternalLink size={13} /> Buka Google Cloud IAM
              </a>
              <button type="button" onClick={onRetry} className="secondary-button h-8 px-3 text-xs cursor-pointer">
                <RefreshCw size={13} /> Cek Ulang
              </button>
            </div>
          </div>
        </div>
      </Card>
    );
  }

  if (status === "api_disabled") {
    return (
      <Card className="border-rose-400/25 p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rose-400/30 bg-rose-500/10 text-rose-300">
            <Flame size={18} />
          </div>
          <div className="min-w-0 flex-1 space-y-2.5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-rose-300/80">
                API Belum Aktif
              </p>
              <h4 className="mt-0.5 font-semibold text-white">
                Aktifkan Cloud Monitoring API di Google Cloud
              </h4>
              <p className="mt-1 text-xs text-zinc-400">
                Service <code className="font-mono text-zinc-200">monitoring.googleapis.com</code> belum diaktifkan
                pada project <strong className="text-white">{projectId}</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`https://console.cloud.google.com/apis/library/monitoring.googleapis.com?project=${encodeURIComponent(projectId)}`}
                target="_blank"
                rel="noreferrer"
                className="secondary-button h-8 px-3 text-xs"
              >
                <ExternalLink size={13} /> Aktifkan Cloud Monitoring API
              </a>
              <button type="button" onClick={onRetry} className="secondary-button h-8 px-3 text-xs cursor-pointer">
                <RefreshCw size={13} /> Coba Lagi
              </button>
            </div>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="border-rose-400/25 p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rose-400/30 bg-rose-500/10 text-rose-300">
          <AlertCircle size={18} />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <h4 className="font-semibold text-white">Gagal Memuat Data Cloud Monitoring</h4>
          <p className="text-xs text-rose-200/90">
            {fetchError || quota?.message || "Terjadi kesalahan saat menghubungi Cloud Monitoring API."}
          </p>
          <button type="button" onClick={onRetry} className="secondary-button h-8 px-3 text-xs cursor-pointer">
            <RefreshCw size={13} /> Coba Lagi
          </button>
        </div>
      </div>
    </Card>
  );
}
