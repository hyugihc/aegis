"use client";

import { useEffect, useRef, useState } from "react";
import type React from "react";
import { BookOpen, EyeOff, HelpCircle, X } from "lucide-react";

export type GlossaryCategory = "FIRE & Pensiun" | "Metrik Return & Risiko" | "Simulasi & Strategi";

export type GlossaryEntry = {
  term: string;
  category: GlossaryCategory;
  short: string;
  detail?: string;
};

export const SIMULATOR_GLOSSARY: Record<string, GlossaryEntry> = {
  fire: {
    term: "FIRE (Financial Independence, Retire Early)",
    category: "FIRE & Pensiun",
    short: "Kebebasan finansial di mana hasil investasi cukup untuk membiayai pengeluaran hidup tanpa wajib bekerja lagi.",
    detail: "Dihitung dari Pengeluaran Tahunan ÷ Safe Withdrawal Rate (SWR). Misal: pengeluaran 20 jt/bln (240 jt/thn) dengan SWR 4% = Rp 6 Miliar.",
  },
  coast_fire: {
    term: "Coast FIRE",
    category: "FIRE & Pensiun",
    short: "Titik di mana modal Anda saat ini sudah cukup untuk berkembang sendiri (compounding) hingga mencapai Regular FIRE dalam 20 tahun tanpa perlu setor modal lagi.",
    detail: "Setelah mencapai Coast FIRE, Anda cukup bekerja untuk membiayai kebutuhan harian tanpa wajib menabung investasi tambahan.",
  },
  lean_fire: {
    term: "Lean FIRE (70%)",
    category: "FIRE & Pensiun",
    short: "Pensiun dini dengan gaya hidup hemat/minimalis — membutuhkan 70% dari target Regular FIRE Anda.",
    detail: "Cocok sebagai garis aman pertama: cukup untuk menutup kebutuhan pokok esensial tanpa kemewahan berlebih.",
  },
  regular_fire: {
    term: "Regular FIRE (100%)",
    category: "FIRE & Pensiun",
    short: "Target pensiun standar yang menutup 100% rencana pengeluaran bulanan Anda secara berkelanjutan.",
    detail: "Acuan utama di garis ungu pada grafik proyeksi.",
  },
  fat_fire: {
    term: "Fat FIRE (150%)",
    category: "FIRE & Pensiun",
    short: "Pensiun dini dengan ruang gaya hidup ekstra nyaman — 150% dari target Regular FIRE untuk travel, hobi, dan cadangan tak terduga.",
    detail: "Memberikan margin keamanan terbesar terhadap inflasi gaya hidup atau biaya kesehatan.",
  },
  fire_number: {
    term: "FIRE Number",
    category: "FIRE & Pensiun",
    short: "Total dana investasi (dalam nilai uang hari ini) yang dibutuhkan agar Anda bisa pensiun berdasarkan target pengeluaran dan SWR.",
    detail: "Rumus: (Pengeluaran Bulanan × 12) ÷ (SWR / 100).",
  },
  swr: {
    term: "Withdrawal Rule (SWR / Safe Withdrawal Rate)",
    category: "FIRE & Pensiun",
    short: "Persentase dana yang ditarik setiap tahun saat pensiun (misal 4%, 3.5%, atau 3%) agar portofolio tetap bertahan puluhan tahun.",
    detail: "SWR 4% berarti portofolio 25× pengeluaran tahunan. Semakin kecil SWR (misal 3%), semakin tahan terhadap krisis pasar.",
  },
  sequence_risk: {
    term: "Sequence-of-Returns Risk",
    category: "FIRE & Pensiun",
    short: "Risiko pasar jatuh tajam tepat di awal masa pensiun saat Anda mulai rutin menarik dana.",
    detail: "Penarikan saat harga aset turun mempercepat habisnya dana dibanding jika kejatuhan terjadi di tahun-tahun akhir.",
  },
  cagr: {
    term: "CAGR (Compound Annual Growth Rate)",
    category: "Metrik Return & Risiko",
    short: "Rata-rata pertumbuhan majemuk tahunan portofolio selama periode simulasi.",
    detail: "Berbeda dengan rata-rata biasa, CAGR memperhitungkan efek bunga berbunga (compounding) dari tahun ke tahun.",
  },
  max_drawdown: {
    term: "Max Drawdown (Max DD)",
    category: "Metrik Return & Risiko",
    short: "Penurunan terdalam dari titik puncak (peak) ke titik terendah (trough) yang pernah dialami portofolio dalam skenario ini.",
    detail: "Mengukur seberapa besar tekanan psikologis dan risiko kerugian sementara saat pasar crash.",
  },
  real_value: {
    term: "Nilai Riil (Inflasi)",
    category: "Metrik Return & Risiko",
    short: "Nilai portofolio masa depan yang sudah disesuaikan dengan inflasi, menunjukkan daya beli setara uang hari ini.",
    detail: "Contoh: Rp 10 Miliar di tahun ke-20 mungkin setara daya beli Rp 5,5 Miliar uang hari ini.",
  },
  sharpe: {
    term: "Risk-Adjusted (Sharpe-like)",
    category: "Metrik Return & Risiko",
    short: "Ukuran seberapa efisien return yang dihasilkan dibandingkan tingkat volatilitas/risiko portofolio.",
    detail: "Semakin tinggi nilainya, semakin optimal imbal hasil per unit risiko yang Anda ambil.",
  },
  stress_test: {
    term: "Historical Stress Test",
    category: "Metrik Return & Risiko",
    short: "Uji ketahanan komposisi portofolio Anda saat ini jika menghadapi krisis nyata masa lalu (seperti Krisis 2008, COVID-19, atau Inflasi 2022).",
  },
  dca: {
    term: "DCA (Dollar Cost Averaging)",
    category: "Simulasi & Strategi",
    short: "Strategi menabung/investasi rutin dalam jumlah tetap setiap bulan tanpa menebak waktu pasar (market timing).",
  },
  step_up: {
    term: "Step-Up Tahunan",
    category: "Simulasi & Strategi",
    short: "Persentase kenaikan otomatis setoran bulanan setiap tahun (misal seiring kenaikan gaji atau inflasi).",
  },
  monte_carlo: {
    term: "Simulasi Monte Carlo (P10–P90)",
    category: "Simulasi & Strategi",
    short: "Ribuan simulasi acak volatilitas pasar untuk melihat rentang kemungkinan hasil: P10 (skenario pesimis 10% terbawah), P50 (median), hingga P90 (optimis).",
  },
  rebalancing: {
    term: "Rebalancing",
    category: "Simulasi & Strategi",
    short: "Menyeimbangkan kembali bobot aset ke target awal secara berkala agar risiko portofolio tidak melenceng saat satu aset naik terlalu tinggi.",
  },
  drift: {
    term: "Drift Alokasi",
    category: "Simulasi & Strategi",
    short: "Pergeseran persentase bobot tiap aset seiring waktu akibat perbedaan laju pertumbuhan masing-masing aset.",
  },
  fx_mode: {
    term: "Kurs USD/IDR (FX Mode)",
    category: "Simulasi & Strategi",
    short: "Asumsi pergerakan nilai tukar Rupiah terhadap Dolar AS untuk aset berdenominasi USD (saham AS, emas, BTC, obligasi AS).",
  },
  diminishing_returns: {
    term: "Diminishing Returns",
    category: "Simulasi & Strategi",
    short: "Asumsi bahwa seiring kapitalisasi pasar aset (seperti Bitcoin) membesar, persentase pertumbuhannya melambat bertahap dari waktu ke waktu.",
  },
};

export type GlossaryKey = keyof typeof SIMULATOR_GLOSSARY;

export function TermHint({
  termKey,
  children,
  className = "",
  align = "center",
}: {
  termKey: GlossaryKey;
  children: React.ReactNode;
  className?: string;
  align?: "left" | "center" | "right";
}) {
  const [open, setOpen] = useState(false);
  const entry = SIMULATOR_GLOSSARY[termKey];
  if (!entry) return <>{children}</>;

  const alignCls =
    align === "left"
      ? "left-0"
      : align === "right"
      ? "right-0"
      : "left-1/2 -translate-x-1/2";

  return (
    <span
      className={`relative inline-flex items-center gap-1 group ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <span
        tabIndex={0}
        role="button"
        aria-label={`Penjelasan ${entry.term}`}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className="inline-flex items-center gap-1 border-b border-dotted border-zinc-400/60 hover:border-amber-300/80 transition-colors cursor-help focus:outline-none"
      >
        <span>{children}</span>
        <HelpCircle className="h-3 w-3 text-zinc-400/80 group-hover:text-amber-300 transition-colors shrink-0" />
      </span>

      {open && (
        <span
          role="tooltip"
          onClick={(e) => e.stopPropagation()}
          className={`pointer-events-auto absolute bottom-full z-50 mb-2 w-64 sm:w-72 rounded-xl border border-amber-400/30 bg-[#0b101b]/95 p-3 text-left shadow-2xl backdrop-blur-md normal-case tracking-normal font-sans ${alignCls}`}
        >
          <span className="block text-[11px] font-bold text-amber-300 leading-snug">
            {entry.term}
          </span>
          <span className="mt-1 block text-[11px] font-normal text-zinc-200 leading-relaxed">
            {entry.short}
          </span>
          {entry.detail && (
            <span className="mt-1.5 block border-t border-white/10 pt-1.5 text-[10px] font-normal text-zinc-400 leading-relaxed">
              {entry.detail}
            </span>
          )}
        </span>
      )}
    </span>
  );
}

export function AnimatedNumber({
  value,
  formatter,
  durationMs = 360,
}: {
  value: number;
  formatter: (v: number) => string;
  durationMs?: number;
}) {
  const [displayVal, setDisplayVal] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const start = prevRef.current;
    const end = value;
    if (Math.abs(end - start) < 0.001) {
      setDisplayVal(end);
      prevRef.current = end;
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayVal(start + (end - start) * eased);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        prevRef.current = end;
        setDisplayVal(end);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, durationMs]);

  return <span>{formatter(displayVal)}</span>;
}

export function MillionInput({
  label,
  value,
  onChange,
  suffix,
  description,
  masked,
}: {
  label: React.ReactNode;
  value: number;
  onChange: (v: number) => void;
  suffix: string;
  description?: string;
  masked?: boolean;
}) {
  return (
    <label className="grid gap-1.5 text-xs text-zinc-400">
      <span className="font-medium text-zinc-300">{label}</span>
      <div className="flex items-center gap-2">
        {masked ? (
          <div className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-[#0a0c11] px-3.5 py-2.5 text-zinc-400">
            <span className="font-mono tracking-wider text-white">****</span>
            <span className="inline-flex items-center gap-1 text-[10px] text-amber-300/80">
              <EyeOff className="h-3 w-3" />
              Privasi
            </span>
          </div>
        ) : (
          <input
            type="number"
            min="0"
            value={value}
            onChange={(e) => onChange(Math.max(0, Number(e.target.value || 0)))}
            className="w-full rounded-lg border border-white/10 bg-[#0a0c11] px-3.5 py-2.5 text-sm font-mono text-white outline-none transition focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
          />
        )}
        <span className="text-xs font-medium text-zinc-500 shrink-0">{suffix}</span>
      </div>
      {description && <p className="text-[11px] text-zinc-500 leading-relaxed">{description}</p>}
    </label>
  );
}

export function NumberInput({
  label,
  badge,
  value,
  onChange,
  suffix,
  step,
  description,
}: {
  label: React.ReactNode;
  badge?: string;
  value: number;
  onChange: (v: number) => void;
  suffix: string;
  step: string;
  description?: string;
}) {
  return (
    <label className="grid gap-1.5 text-xs text-zinc-400">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-zinc-300">{label}</span>
        {badge && (
          <span className="rounded-full bg-sky-400/10 border border-sky-400/20 px-2 py-0.5 text-[10px] text-sky-300">
            {badge}
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="number"
          min="0"
          step={step}
          value={value}
          onChange={(e) => onChange(Math.max(0, Number(e.target.value || 0)))}
          className="w-full rounded-lg border border-white/10 bg-[#0a0c11] px-3.5 py-2.5 text-sm font-mono text-white outline-none transition focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
        />
        <span className="text-xs font-medium text-zinc-500 shrink-0">{suffix}</span>
      </div>
      {description && <p className="text-[11px] text-zinc-500 leading-relaxed">{description}</p>}
    </label>
  );
}

export function Panel({
  title,
  subtitle,
  children,
  headerAction,
  className = "",
}: {
  title: React.ReactNode;
  subtitle?: string;
  children: React.ReactNode;
  headerAction?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-white/10 bg-[#090b11]/85 p-4 transition-colors hover:border-white/15 ${className}`}
    >
      <div className="flex items-start justify-between gap-4 border-b border-white/5 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          {subtitle && <p className="mt-1 text-[11px] text-zinc-400">{subtitle}</p>}
        </div>
        {headerAction && <div className="shrink-0">{headerAction}</div>}
      </div>
      <div className="mt-4">{children}</div>
    </div>
  );
}

export function Modal({
  isOpen,
  onClose,
  title,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-sm transition-opacity" onClick={onClose} />
      <div className="relative z-10 w-full max-w-xl rounded-2xl border border-white/10 bg-[#0d1017] p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h3 className="text-base font-semibold text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

export function GlossaryModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  if (!isOpen) return null;

  const entries = Object.values(SIMULATOR_GLOSSARY).filter((e) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      e.term.toLowerCase().includes(q) ||
      e.short.toLowerCase().includes(q) ||
      (e.detail?.toLowerCase().includes(q) ?? false) ||
      e.category.toLowerCase().includes(q)
    );
  });

  const categories: GlossaryCategory[] = [
    "FIRE & Pensiun",
    "Metrik Return & Risiko",
    "Simulasi & Strategi",
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-white/10 bg-[#0d1017] p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-amber-400" />
            <h3 className="text-base font-semibold text-white">Glosarium Istilah Simulator</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari istilah (misal: Lean FIRE, CAGR, SWR, Monte Carlo)..."
            className="w-full rounded-lg border border-white/10 bg-[#070a10] px-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-amber-400"
          />
        </div>

        <div className="mt-4 overflow-y-auto pr-1 space-y-5">
          {categories.map((cat) => {
            const catEntries = entries.filter((e) => e.category === cat);
            if (catEntries.length === 0) return null;
            return (
              <div key={cat} className="space-y-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-amber-300/90">
                  {cat}
                </h4>
                <div className="grid gap-2 sm:grid-cols-2">
                  {catEntries.map((item) => (
                    <div
                      key={item.term}
                      className="rounded-xl border border-white/10 bg-[#090b11] p-3 space-y-1"
                    >
                      <div className="text-xs font-semibold text-white">{item.term}</div>
                      <p className="text-[11px] text-zinc-300 leading-relaxed">{item.short}</p>
                      {item.detail && (
                        <p className="text-[10px] text-zinc-500 leading-relaxed border-t border-white/5 pt-1">
                          {item.detail}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          {entries.length === 0 && (
            <p className="py-8 text-center text-xs text-zinc-500">
              Istilah &quot;{query}&quot; tidak ditemukan.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
