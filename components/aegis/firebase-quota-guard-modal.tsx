"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  Database,
  HardDrive,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  chooseQuotaGuardDecision,
  closeQuotaGuardModal,
} from "@/lib/firebase-quota-guard";
import { useFirebaseQuotaGuard } from "@/lib/use-firebase-quota-guard";
import { useMounted } from "@/lib/use-mounted";

function formatCount(value: number) {
  return value.toLocaleString("id-ID");
}

function formatResetInfo(targetIso: string, nowMs: number | null) {
  if (!targetIso) return { time: "—", countdown: "—" };
  const targetDate = new Date(targetIso);
  const time = Number.isNaN(targetDate.getTime())
    ? "—"
    : targetDate.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

  if (nowMs === null) return { time, countdown: "—" };
  const diffMs = Math.max(0, Date.parse(targetIso) - nowMs);
  const totalMinutes = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return { time, countdown: `${hours} jam ${minutes} menit lagi` };
}

export function FirebaseQuotaGuardModal() {
  const guard = useFirebaseQuotaGuard();
  const mounted = useMounted();
  const [confirmBilling, setConfirmBilling] = useState(false);
  const [submitting, setSubmitting] = useState<"cache_only" | "allow_billing" | "auto" | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    if (!guard.modal.open) return;
    const initTimer = window.setTimeout(() => {
      setConfirmBilling(false);
      setNowMs(Date.now());
    }, 0);
    const interval = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, [guard.modal.open]);

  if (!guard.modal.open) return null;

  const isExhaustedView = guard.isDecisionRequired || guard.modal.simulation;
  const resetInfo = mounted ? formatResetInfo(guard.nextResetIso, nowMs) : { time: "—", countdown: "—" };

  const metrics: Array<{
    key: "reads" | "writes" | "deletes";
    label: string;
  }> = [
    { key: "reads", label: "Reads" },
    { key: "writes", label: "Writes" },
    { key: "deletes", label: "Deletes" },
  ];

  async function handleChooseCacheOnly() {
    setSubmitting("cache_only");
    try {
      await chooseQuotaGuardDecision("cache_only", { manualCacheOnly: !guard.isDecisionRequired });
    } finally {
      setSubmitting(null);
    }
  }

  async function handleChooseAllowBilling() {
    if (!confirmBilling) return;
    setSubmitting("allow_billing");
    try {
      await chooseQuotaGuardDecision("allow_billing");
    } finally {
      setSubmitting(null);
    }
  }

  async function handleReturnAuto() {
    setSubmitting("auto");
    try {
      await chooseQuotaGuardDecision("auto");
    } finally {
      setSubmitting(null);
    }
  }

  const canReturnAuto =
    !guard.isDecisionRequired &&
    !guard.modal.simulation &&
    (guard.isCacheOnly || guard.isBillingAllowed);

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 px-4 py-6 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="firebase-quota-guard-title"
    >
      <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-amber-400/25 bg-zinc-950 shadow-2xl">
        <div className="h-1 w-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500" />

        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                  isExhaustedView
                    ? "border-rose-400/35 bg-rose-500/15 text-rose-300"
                    : guard.isCacheOnly
                      ? "border-sky-400/35 bg-sky-500/15 text-sky-300"
                      : "border-amber-400/35 bg-amber-500/15 text-amber-300"
                }`}
              >
                {isExhaustedView ? (
                  <ShieldAlert size={22} />
                ) : guard.isCacheOnly ? (
                  <HardDrive size={22} />
                ) : (
                  <ShieldCheck size={22} />
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300">
                    Blaze Anti-Tagihan Guard
                  </span>
                  {guard.modal.simulation ? (
                    <span className="rounded-full border border-sky-400/35 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                      Simulasi
                    </span>
                  ) : null}
                </div>
                <h2 id="firebase-quota-guard-title" className="mt-1 text-lg font-bold text-white sm:text-xl">
                  {isExhaustedView
                    ? "Kuota Gratis Firebase Habis — Perlindungan Blaze Aktif"
                    : "Kontrol Mode Firebase & Perlindungan Blaze"}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={() => closeQuotaGuardModal()}
              title={
                guard.isDecisionRequired
                  ? "Tutup dialog (operasi Firebase tetap ditahan)"
                  : "Tutup dialog"
              }
              className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-400 transition hover:border-white/20 hover:text-white cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-zinc-300">
            {isExhaustedView ? (
              <>
                Pemakaian Firestore mendekati atau mencapai batas aman kuota gratis harian{" "}
                <strong className="text-white">({guard.config.safetyBufferPercent}% dari batas Spark/Blaze Free Tier)</strong>.
                Seluruh operasi ke Firebase saat ini <strong className="text-emerald-300">ditahan</strong> agar kartu Anda
                tidak terkena tagihan otomatis.
              </>
            ) : (
              <>
                Atur bagaimana Aegis berinteraksi dengan Cloud Firestore hari ini. Anda dapat mengaktifkan Mode Cache Saja
                kapan saja untuk memastikan <strong>0 operasi Firebase</strong>.
              </>
            )}
          </p>

          {guard.modal.reason ? (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-300" />
              <div className="min-w-0">
                <p>{guard.modal.reason}</p>
                {guard.modal.source ? (
                  <p className="mt-0.5 font-mono text-[10px] text-amber-300/80">
                    Pemicu: {guard.modal.source}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Quota Usage Summary */}
          <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
            {metrics.map(({ key, label }) => {
              const used = guard.effectiveUsage[key];
              const safetyLimit = guard.safetyLimits[key];
              const freeLimit = guard.freeLimits[key];
              const pct = safetyLimit > 0 ? Math.min(100, (used / safetyLimit) * 100) : 0;
              const isOver = used >= safetyLimit;

              return (
                <div
                  key={key}
                  className={`rounded-xl border px-3 py-2.5 ${
                    isOver
                      ? "border-rose-400/35 bg-rose-500/10"
                      : "border-white/10 bg-white/[0.03]"
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span className="font-medium text-zinc-200">{label}</span>
                    <span className={`font-mono ${isOver ? "text-rose-300 font-semibold" : "text-zinc-400"}`}>
                      {formatCount(used)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full ${
                        isOver ? "bg-rose-500" : pct >= 80 ? "bg-amber-400" : "bg-emerald-400"
                      }`}
                      style={{ width: `${Math.max(used > 0 ? 4 : 0, pct)}%` }}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-zinc-500">
                    <span>Aman: {formatCount(safetyLimit)}</span>
                    <span>Gratis: {formatCount(freeLimit)}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <Clock size={12} className="text-amber-300" />
              Reset kuota gratis: <strong className="text-zinc-200">{resetInfo.time}</strong> ({resetInfo.countdown})
            </span>
            <span className="font-mono text-zinc-500">PT: {guard.ptDateKey || "—"}</span>
          </div>

          {/* Choice 1: Safe Cache-Only */}
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3.5">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-300" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-white">
                      Lanjut Tanpa Tagihan (Mode Cache Saja)
                    </h3>
                    <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                      Direkomendasikan · Rp 0
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                    Aplikasi tetap berjalan memakai data cache lokal di browser.{" "}
                    <strong className="text-white">Tidak ada operasi baca/tulis/hapus ke Firebase</strong>. Perubahan
                    yang Anda buat tetap tersimpan di cache lokal dan dapat disinkronkan setelah kuota reset.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleChooseCacheOnly()}
                    disabled={submitting !== null}
                    className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                  >
                    <Database size={14} />
                    {submitting === "cache_only"
                      ? "Mengaktifkan Mode Cache..."
                      : "Lanjut Tanpa Tagihan (Mode Cache Saja)"}
                  </button>
                </div>
              </div>
            </div>

            {canReturnAuto ? (
              <button
                type="button"
                onClick={() => void handleReturnAuto()}
                disabled={submitting !== null}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-zinc-200 transition hover:border-amber-400/40 hover:bg-white/10 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw size={14} />
                {submitting === "auto"
                  ? "Mengembalikan Mode Otomatis..."
                  : "Kembali ke Mode Otomatis (Proteksi Kuota Gratis)"}
              </button>
            ) : null}

            {/* Choice 2: Allow Billing (Protected by checkbox) */}
            <div className="rounded-xl border border-rose-400/25 bg-rose-500/[0.06] p-3.5">
              <div className="flex items-start gap-2.5">
                <CreditCard size={17} className="mt-0.5 shrink-0 text-rose-300" />
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-rose-200">
                    Lanjut Dengan Tagihan (Blaze Plan)
                  </h3>
                  <label className="mt-2 flex cursor-pointer items-start gap-2 text-[11px] leading-relaxed text-zinc-300">
                    <input
                      type="checkbox"
                      checked={confirmBilling}
                      onChange={(e) => setConfirmBilling(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 rounded border-rose-400/40 bg-black/40 accent-rose-500"
                    />
                    <span>
                      Saya paham operasi di atas kuota gratis hari ini akan ditagihkan ke kartu pada Blaze Plan, dan
                      proteksi otomatis aktif kembali besok pukul 00:00 PT.
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={() => void handleChooseAllowBilling()}
                    disabled={!confirmBilling || submitting !== null}
                    className="mt-2.5 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-rose-400/40 bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/30 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                  >
                    <CreditCard size={14} />
                    {submitting === "allow_billing"
                      ? "Membuka Akses Firebase..."
                      : "Lanjut Dengan Tagihan (Hari Ini Saja)"}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-[11px] text-zinc-400">
            <Link
              href="/settings?tab=quota"
              onClick={() => closeQuotaGuardModal()}
              className="inline-flex items-center gap-1.5 text-amber-300 hover:text-amber-200"
            >
              <Settings size={13} />
              Kelola Pengaturan Batas & Buffer di Settings
            </Link>
            {guard.modal.simulation ? (
              <span className="text-zinc-500">Mode simulasi — klik X untuk batal</span>
            ) : guard.isDecisionRequired ? (
              <span className="text-rose-300/90">Firebase diblokir sampai Anda memilih</span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
