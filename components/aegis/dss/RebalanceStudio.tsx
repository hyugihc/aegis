"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { AlertTriangle, Check, Copy, Scale, SlidersHorizontal, Sparkles, TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/card";
import { formInputClass, formSelectClass } from "@/components/aegis/constants";
import { D3RebalanceDivergingChart, type CategoryRowMetric } from "@/components/aegis/dss/D3Charts";
import { getHoldingLabels, type PortfolioData } from "@/lib/portfolio";

const DCA_PRESETS = [2_500_000, 5_000_000, 10_000_000, 25_000_000];

function percent(value: number) {
  return `${Number(value || 0).toFixed(2)}%`;
}

export function RebalanceStudio({
  data,
  rows,
  total,
  dcaBudget,
  onChangeDcaBudget,
  onChangePortfolio,
  onAutoNormalizeTargets,
  formatValue,
  formatCompactValue,
  isLight,
}: {
  data: PortfolioData;
  rows: CategoryRowMetric[];
  total: number;
  dcaBudget: number;
  onChangeDcaBudget: (next: number) => void;
  onChangePortfolio: (next: PortfolioData) => void;
  onAutoNormalizeTargets: () => void;
  formatValue: (v: number) => string;
  formatCompactValue: (v: number) => string;
  isLight: boolean;
}) {
  const [copiedChecklist, setCopiedChecklist] = useState(false);
  const [strategyMode, setStrategyMode] = useState<"dca" | "full">("dca");

  const targetTotal = rows.reduce((sum, r) => sum + r.target, 0);
  const isBalanced = Math.abs(targetTotal - 100) < 0.05;

  const { dcaAllocations, projectedRows } = useMemo(() => {
    const projectedTotal = total + Math.max(0, dcaBudget);
    const deficits = rows.map((row) => {
      const targetVal = (projectedTotal * row.target) / 100;
      const deficit = targetVal - row.value;
      return { name: row.name, deficit: deficit > 0 ? deficit : 0 };
    });
    const totalPositiveDeficit = deficits.reduce((sum, d) => sum + d.deficit, 0);
    const allocMap = new Map<string, number>();

    const projRows: CategoryRowMetric[] = rows.map((row) => {
      const def = deficits.find((d) => d.name === row.name)?.deficit ?? 0;
      const allocation =
        totalPositiveDeficit > 0
          ? Math.max(0, dcaBudget) * (def / totalPositiveDeficit)
          : rows.length > 0
            ? Math.max(0, dcaBudget) * (row.target / 100)
            : 0;
      allocMap.set(row.name, allocation);
      const projectedPct = projectedTotal > 0 ? ((row.value + allocation) / projectedTotal) * 100 : row.current;
      return { ...row, projectedPct };
    });

    return { dcaAllocations: allocMap, projectedRows: projRows };
  }, [dcaBudget, rows, total]);

  function copyRebalanceChecklist() {
    const modeLabel = strategyMode === "dca" ? "DCA Only (Tanpa Jual)" : "Full Rebalance (Beli & Jual)";
    const lines = [
      `Aegis ${modeLabel} Plan (Budget DCA: ${formatValue(dcaBudget)})`,
      ...rows.map((r) => {
        const dca = dcaAllocations.get(r.name) ?? 0;
        const action = r.deltaValue > 0 ? `Kurangi ${formatValue(r.deltaValue)}` : `Tambah ${formatValue(Math.abs(r.deltaValue))}`;
        return strategyMode === "dca"
          ? `- ${r.name}: Current ${percent(r.current)} vs Target ${percent(r.target)} (Gap ${r.gap >= 0 ? "+" : ""}${percent(r.gap)}) -> DCA: ${formatValue(dca)}`
          : `- ${r.name}: Current ${percent(r.current)} vs Target ${percent(r.target)} (Gap ${r.gap >= 0 ? "+" : ""}${percent(r.gap)}) -> ${action} | DCA: ${formatValue(dca)}`;
      }),
    ];
    navigator.clipboard?.writeText(lines.join("\n"));
    setCopiedChecklist(true);
    setTimeout(() => setCopiedChecklist(false), 2000);
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
      className="space-y-5"
    >
      {/* Top Bar: Dimension Switcher + Balance Status */}
      <Card className="p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
              <Scale size={14} /> Rebalance &amp; DCA Studio
            </div>
            <h3 className={`mt-1 text-lg font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
              Simulasi Drift, Batas Toleransi &amp; Alokasi Budget DCA
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-xl border border-white/10 bg-black/25 p-1 text-xs">
              <button
                type="button"
                onClick={() => setStrategyMode("dca")}
                className={`rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                  strategyMode === "dca"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                DCA Only (Tanpa Jual)
              </button>
              <button
                type="button"
                onClick={() => setStrategyMode("full")}
                className={`rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                  strategyMode === "full"
                    ? "bg-amber-400/20 text-amber-300"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Full Rebalance (Beli &amp; Jual)
              </button>
            </div>

            <select
              aria-label="Dimensi Rebalancing"
              value={data.settings.dss?.rebalanceDimension || "accountCategories"}
              onChange={(event) => {
                onChangePortfolio({
                  ...data,
                  settings: {
                    ...data.settings,
                    dss: {
                      ...data.settings.dss,
                      rebalanceDimension: event.target.value,
                      targetAllocations: {},
                      rebalanceThresholds: {},
                    },
                  },
                });
              }}
              className={`${formSelectClass} mt-0 w-auto min-w-[12rem] text-xs`}
            >
              {getHoldingLabels(data.settings).map((l) => (
                <option key={l.id} value={l.id}>
                  Dimensi: {l.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={copyRebalanceChecklist}
              className="secondary-button text-xs"
            >
              {copiedChecklist ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
              {copiedChecklist ? "Checklist Tersalin" : "Salin Checklist"}
            </button>
          </div>
        </div>

        {!isBalanced ? (
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3.5 text-xs text-amber-100 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-300" />
              <span>
                Total target alokasi saat ini <strong>{percent(targetTotal)}</strong> (ideal: 100%). Normalisasi agar kalkulasi drift dan DCA akurat.
              </span>
            </div>
            <button type="button" onClick={onAutoNormalizeTargets} className="primary-button shrink-0 py-1.5 text-xs">
              Auto-Normalize ke 100%
            </button>
          </div>
        ) : null}
      </Card>

      {/* Main Split: Diverging Drift Chart + DCA Controls */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)]">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h4 className={`font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
                Drift Horizon &amp; Proyeksi Post-DCA
              </h4>
              <p className={`text-xs ${isLight ? "text-stone-500" : "text-zinc-400"}`}>
                Geser slider DCA di kanan untuk melihat posisi berlian hijau bergerak mendekati 0% drift.
              </p>
            </div>
          </div>
          <D3RebalanceDivergingChart rows={projectedRows} isLight={isLight} />
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <h4 className={`flex items-center gap-2 font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
              <TrendingUp size={16} className="text-emerald-400" /> Smart DCA Allocator
            </h4>
            <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              {formatCompactValue(dcaBudget)}
            </span>
          </div>

          <div className="mt-4 space-y-3">
            <label className={`block text-xs ${isLight ? "text-stone-600" : "text-zinc-400"}`}>
              Budget DCA Periode Ini (IDR basis)
              <input
                type="number"
                min={0}
                step={250_000}
                value={dcaBudget}
                onChange={(e) => onChangeDcaBudget(Math.max(0, Number(e.target.value || 0)))}
                className={`${formInputClass} font-mono text-sm`}
              />
            </label>

            <input
              type="range"
              min={0}
              max={Math.max(50_000_000, Math.round(total * 0.25))}
              step={250_000}
              value={Math.min(Math.max(50_000_000, Math.round(total * 0.25)), dcaBudget)}
              onChange={(e) => onChangeDcaBudget(Number(e.target.value))}
              className="w-full accent-amber-500 cursor-pointer"
            />

            <div className="flex flex-wrap gap-1.5">
              {DCA_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChangeDcaBudget(preset)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    dcaBudget === preset
                      ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                      : isLight
                        ? "border-amber-900/15 bg-white/70 text-stone-700 hover:border-amber-500/40"
                        : "border-white/10 bg-white/5 text-zinc-300 hover:border-white/25"
                  }`}
                >
                  {formatCompactValue(preset)}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 space-y-2.5">
            {projectedRows.map((row) => {
              const alloc = dcaAllocations.get(row.name) ?? 0;
              const pctOfBudget = dcaBudget > 0 ? (alloc / dcaBudget) * 100 : 0;
              return (
                <div
                  key={row.name}
                  className={`rounded-xl border p-3 ${
                    isLight ? "border-amber-900/15 bg-white/70" : "border-white/10 bg-black/25"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className={`font-semibold flex items-center gap-2 ${isLight ? "text-stone-900" : "text-white"}`}>
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: row.color }} />
                      {row.name}
                    </span>
                    <span className="font-mono font-semibold text-emerald-400">
                      {alloc > 0 ? `+${formatValue(alloc)}` : "-"}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                      style={{ width: `${Math.min(100, pctOfBudget)}%` }}
                    />
                  </div>
                  <div className={`mt-1.5 flex justify-between text-[11px] ${isLight ? "text-stone-500" : "text-zinc-400"}`}>
                    <span>{pctOfBudget.toFixed(1)}% dari budget DCA</span>
                    <span>
                      {percent(row.current)} → <strong className="text-amber-400">{percent(row.projectedPct ?? row.current)}</strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Full Rebalancing Action Matrix */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-4">
          <h4 className={`flex items-center gap-2 font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
            <Sparkles size={16} className="text-amber-400" /> Rebalancing Action Matrix
          </h4>
          <span className={`inline-flex items-center gap-1.5 text-xs ${isLight ? "text-stone-500" : "text-zinc-400"}`}>
            <SlidersHorizontal size={13} /> Hard breach = |Gap| &gt; Threshold
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="border-b border-white/10 text-xs uppercase text-zinc-500">
              <tr>
                <th className="px-5 py-3 text-left">Bucket</th>
                <th className="px-3 py-3 text-right">Nilai</th>
                <th className="px-3 py-3 text-right">Current</th>
                <th className="px-3 py-3 text-right">Target</th>
                <th className="px-3 py-3 text-right">Gap (Batas)</th>
                <th className="px-3 py-3 text-right">DCA Rec</th>
                <th className="px-5 py-3 text-right">Full Rebalance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {projectedRows.map((row) => {
                const dca = dcaAllocations.get(row.name) ?? 0;
                return (
                  <tr key={row.name} className="hover:bg-white/[0.02]">
                    <td className={`px-5 py-3 font-medium ${isLight ? "text-stone-900" : "text-white"}`}>
                      <span className="inline-flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: row.color }} />
                        {row.name}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs">{formatValue(row.value)}</td>
                    <td className="px-3 py-3 text-right font-mono text-xs">{percent(row.current)}</td>
                    <td className="px-3 py-3 text-right font-mono text-xs">{percent(row.target)}</td>
                    <td
                      className={`px-3 py-3 text-right font-mono text-xs font-semibold ${
                        row.hard ? "text-rose-400" : "text-emerald-400"
                      }`}
                    >
                      {row.gap >= 0 ? "+" : ""}
                      {percent(row.gap)}{" "}
                      <span className="opacity-65 font-normal">(±{row.threshold}%)</span>
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono text-xs font-semibold ${
                        strategyMode === "dca" ? "text-emerald-300" : "text-emerald-400/70"
                      }`}
                    >
                      {dca > 0 ? `+${formatValue(dca)}` : "-"}
                    </td>
                    <td
                      className={`px-5 py-3 text-right text-xs font-semibold ${
                        strategyMode === "full" ? "text-amber-300" : "text-amber-400/65"
                      }`}
                    >
                      {row.deltaValue > 0 ? "Kurangi " : "Tambah "}
                      {formatValue(Math.abs(row.deltaValue))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </motion.div>
  );
}
