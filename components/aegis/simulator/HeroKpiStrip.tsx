"use client";

import { Flame, ShieldAlert, TrendingUp, Sparkles } from "lucide-react";
import { AnimatedNumber, TermHint } from "./SimulatorPrimitives";
import { fmtCurrency, realValue } from "./simulator-engine";
import { SCENARIOS, type ScenarioId } from "./simulator-data";

const DEFAULT_HORIZONS = [10, 20];

export function HeroKpiStrip({
  isProMode,
  portfolioAt,
  scenario,
  crisisOnsetYear,
  customInflation,
  inflation,
  selectedHorizon,
  setSelectedHorizon,
  chartHorizon,
  effectiveCagr,
  maxDrawdownPct,
  fireYear,
  fireProbabilities,
  showMonteCarlo,
  privacyMode,
}: {
  isProMode: boolean;
  portfolioAt: (year: number) => number;
  scenario: ScenarioId;
  crisisOnsetYear: number;
  customInflation: number;
  inflation: number;
  selectedHorizon: number | null;
  setSelectedHorizon: (y: number | null) => void;
  chartHorizon: number;
  effectiveCagr: number;
  maxDrawdownPct: number;
  fireYear: number | null;
  fireProbabilities: Record<number, number>;
  showMonteCarlo: boolean;
  privacyMode: boolean;
}) {
  const sc = SCENARIOS[scenario];
  const displayCurrency = (v: number) => (privacyMode ? "Rp ****" : fmtCurrency(v));
  const activeHorizon = selectedHorizon ?? chartHorizon;
  const fireSuccessPct = fireProbabilities[activeHorizon] ?? fireProbabilities[20] ?? 0;
  const horizons = [...DEFAULT_HORIZONS, chartHorizon > 20 ? chartHorizon : 30];

  return (
    <div className="space-y-3">
      {/* 1. Horizon Projection Selector Cards */}
      <div className="grid gap-3 sm:grid-cols-3">
        {horizons.map((year) => {
          const isSelected = selectedHorizon === year;
          const nomVal = portfolioAt(year);
          const realVal = realValue(nomVal, scenario, crisisOnsetYear, year, customInflation);
          return (
            <button
              key={year}
              type="button"
              onClick={() => setSelectedHorizon(isSelected ? null : year)}
              className={`group rounded-xl border p-4 text-left transition-all cursor-pointer ${
                isSelected
                  ? "border-amber-400/60 bg-amber-400/10 shadow-[0_0_24px_-8px_rgba(251,191,36,0.35)]"
                  : "border-white/10 bg-[#090b11]/85 hover:border-amber-400/35 hover:bg-white/[0.03]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-400">
                  {year} Tahun
                </span>
                {isSelected && (
                  <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    Fokus
                  </span>
                )}
              </div>
              <p className="mt-2 text-lg font-bold tracking-tight text-white">
                {privacyMode ? (
                  "Rp ****"
                ) : (
                  <AnimatedNumber value={nomVal} formatter={(v) => fmtCurrency(v)} />
                )}
              </p>
              <div className="mt-2 flex items-center justify-between border-t border-white/5 pt-2 text-xs">
                <span className="text-sky-300/90 font-medium">
                  {privacyMode ? "Rp ****" : <AnimatedNumber value={realVal} formatter={(v) => fmtCurrency(v)} />}
                </span>
                <span className="text-[11px] text-zinc-500">
                  <TermHint termKey="real_value" align="right">riil</TermHint> ({inflation.toFixed(1)}% inf)
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 2. Key Metrics Strip: Simple (2 clean pills) vs Pro (4 quantitative cards) */}
      {isProMode ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-[#090b11]/85 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-zinc-400">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
              <TermHint termKey="cagr" align="left">CAGR Efektif</TermHint>
            </div>
            <p className="mt-1.5 text-base font-bold text-emerald-400 font-mono">
              <AnimatedNumber value={effectiveCagr} formatter={(v) => `${v.toFixed(1)}%`} />
            </p>
            <p className="text-[11px] text-zinc-500 truncate">{sc.shortLabel}</p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#090b11]/85 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-zinc-400">
              <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
              <TermHint termKey="max_drawdown">Max Drawdown</TermHint>
            </div>
            <p className="mt-1.5 text-base font-bold text-rose-400 font-mono">
              -<AnimatedNumber value={maxDrawdownPct} formatter={(v) => `${v.toFixed(1)}%`} />
            </p>
            <p className="text-[11px] text-zinc-500">risiko penurunan</p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#090b11]/85 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-zinc-400">
              <Flame className="h-3.5 w-3.5 text-violet-400" />
              <TermHint termKey="fire">Target FIRE</TermHint>
            </div>
            <p className="mt-1.5 text-base font-bold text-violet-300 font-mono">
              {fireYear !== null ? `Thn ke-${fireYear}` : "> 50 Thn"}
            </p>
            <p className="text-[11px] text-zinc-500">
              {showMonteCarlo ? `Peluang ${activeHorizon}th: ${fireSuccessPct}%` : "estimasi reguler"}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#090b11]/85 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-zinc-400">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              <span>Modal Awal</span>
            </div>
            <p className="mt-1.5 text-base font-bold text-amber-200 font-mono truncate">
              {displayCurrency(portfolioAt(0))}
            </p>
            <p className="text-[11px] text-zinc-500">baseline awal</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#090b11]/85 px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-zinc-300">
              <TrendingUp className="h-4 w-4 text-emerald-400" />
              <TermHint termKey="cagr" align="left">Estimasi Return / Thn</TermHint>
            </div>
            <span className="text-sm font-bold font-mono text-emerald-400">
              <AnimatedNumber value={effectiveCagr} formatter={(v) => `${v.toFixed(1)}%`} />
            </span>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#090b11]/85 px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-zinc-300">
              <Flame className="h-4 w-4 text-violet-400" />
              <TermHint termKey="fire" align="right">Target Pensiun (FIRE)</TermHint>
            </div>
            <span className="text-sm font-bold font-mono text-violet-300">
              {fireYear !== null ? `Tahun ke-${fireYear}` : "> 50 Thn"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
