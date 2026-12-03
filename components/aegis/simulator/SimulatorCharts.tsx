"use client";

import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Check, Filter, Maximize2, Sparkles } from "lucide-react";
import { Panel } from "./SimulatorPrimitives";
import { ASSETS, SCENARIOS, type Preset, type ScenarioId, type WeightMap } from "./simulator-data";
import { fmtCurrency, fmtJuta } from "./simulator-engine";

export type ChartViewMode = "portfolio" | "scenarios" | "presets" | "drift";

const HORIZON_OPTIONS = [10, 20, 30, 40, 50] as const;
const ALL_SCENARIO_IDS: ScenarioId[] = [
  "aiboom",
  "goldilocks",
  "normal",
  "mild",
  "stagflasi",
  "oilshock",
  "dalio",
];

type ChartTooltipPayloadItem = {
  dataKey?: string | number;
  value?: number | string;
  stroke?: string;
  payload?: {
    nominal?: number;
    real?: number;
    invested?: number;
    p10?: number;
    p50?: number;
    p90?: number;
  };
};

type ChartTooltipContentProps = {
  active?: boolean;
  label?: string | number;
  payload?: readonly ChartTooltipPayloadItem[];
};

export function SimulatorCharts({
  mode,
  setMode,
  isProMode,
  unitMode,
  setUnitMode,
  chartHorizon,
  setChartHorizon,
  isLogScale,
  setIsLogScale,
  showTargetLine,
  setShowTargetLine,
  showMonteCarlo,
  setShowMonteCarlo,
  onMaximize,
  isValid,
  privacyMode,
  init,
  scenario,
  activePreset,
  allPresets,
  applyPreset,
  setActivePresetCustom,
  fireNumber,
  projectionChartData,
  allScenData,
  presetChartData,
  driftChartData,
  weights,
  combinedTableRows,
}: {
  mode: ChartViewMode;
  setMode: (m: ChartViewMode) => void;
  isProMode: boolean;
  unitMode: "nominal" | "multiplier";
  setUnitMode: (u: "nominal" | "multiplier") => void;
  chartHorizon: number;
  setChartHorizon: (h: number) => void;
  isLogScale: boolean;
  setIsLogScale: (v: boolean) => void;
  showTargetLine: boolean;
  setShowTargetLine: (v: boolean) => void;
  showMonteCarlo: boolean;
  setShowMonteCarlo: (v: boolean) => void;
  onMaximize: () => void;
  isValid: boolean;
  privacyMode: boolean;
  init: number;
  scenario: ScenarioId;
  activePreset: string;
  allPresets: Preset[];
  applyPreset: (p: Preset) => void;
  setActivePresetCustom: () => void;
  fireNumber: number;
  projectionChartData: Array<{
    year: number;
    nominal: number;
    real: number;
    invested: number;
    p10?: number;
    p50?: number;
    p90?: number;
  }>;
  allScenData: Array<Record<string, number>> | null;
  presetChartData: {
    chart: Array<Record<string, number>>;
    metrics: Record<string, { y5: number; y10: number; y20: number; mult: string; cagr: string; maxDD: string }>;
  };
  driftChartData: Array<Record<string, number>>;
  weights: WeightMap;
  combinedTableRows: Array<{
    id: string;
    label: string;
    desc: string;
    color: string;
    weights: WeightMap;
    metrics: { y5: number; y10: number; y20: number; mult: string; cagr: string; maxDD: string };
  }>;
}) {
  const sc = SCENARIOS[scenario];
  const displayCurrency = (v: number) => (privacyMode ? "Rp ****" : fmtCurrency(v));
  const displayAxisJuta = (v: number) => (privacyMode ? "Rp ****" : `Rp ${fmtJuta(v)}`);
  const activeAssets = ASSETS.filter((a) => (weights[a.key] || 0) > 0);

  // Advanced Multi-Select & Series Visibility State
  const [selectedScenarios, setSelectedScenarios] = useState<ScenarioId[]>(ALL_SCENARIO_IDS);
  const [selectedPresetIds, setSelectedPresetIds] = useState<string[] | null>(null);
  const [showNominal, setShowNominal] = useState(true);
  const [showReal, setShowReal] = useState(true);
  const [showInvested, setShowInvested] = useState(true);

  const effectivePresetIds = useMemo(
    () => selectedPresetIds ?? ["custom", ...allPresets.map((p) => p.id)],
    [selectedPresetIds, allPresets],
  );

  const toggleScenarioFilter = (id: ScenarioId) => {
    setSelectedScenarios((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((s) => s !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const togglePresetFilter = (id: string) => {
    const current = effectivePresetIds;
    if (current.includes(id)) {
      if (current.length <= 1) return;
      setSelectedPresetIds(current.filter((p) => p !== id));
    } else {
      setSelectedPresetIds([...current, id]);
    }
  };

  const filteredTableRows = useMemo(
    () => combinedTableRows.filter((r) => effectivePresetIds.includes(r.id)),
    [combinedTableRows, effectivePresetIds],
  );

  const viewTabs: Array<{ id: ChartViewMode; label: string }> = [
    { id: "portfolio", label: "Proyeksi DCA" },
    { id: "presets", label: "Bandingkan Preset" },
    ...(isProMode ? [{ id: "drift" as const, label: "Drift Alokasi" }] : []),
    { id: "scenarios", label: "7 Skenario" },
  ];

  const chartTitle =
    mode === "portfolio"
      ? `Proyeksi Pertumbuhan ${chartHorizon} Tahun (${sc.shortLabel})`
      : mode === "scenarios"
      ? `Perbandingan Skenario Makro ${chartHorizon} Tahun (${selectedScenarios.length}/7)`
      : mode === "presets"
      ? `Perbandingan Preset ${chartHorizon} Tahun (${sc.shortLabel})`
      : `Pergeseran Bobot Aset ${chartHorizon} Tahun (%)`;

  return (
    <div className="space-y-4">
      <Panel
        title={chartTitle}
        headerAction={
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Horizon Selector (10 - 50 Years) */}
            <div className="inline-flex rounded-lg border border-white/10 bg-[#0a0c11] p-0.5 text-[11px]">
              {HORIZON_OPTIONS.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setChartHorizon(h)}
                  className={`rounded-md px-2 py-1 font-mono font-semibold transition cursor-pointer ${
                    chartHorizon === h ? "bg-amber-500/20 text-amber-200" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {h}T
                </button>
              ))}
            </div>

            {/* Unit Mode Toggle */}
            {mode !== "drift" && (
              <div className="inline-flex rounded-lg border border-white/10 bg-[#0a0c11] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setUnitMode("nominal")}
                  className={`rounded-md px-2.5 py-1 font-semibold transition cursor-pointer ${
                    unitMode === "nominal" ? "bg-amber-500/20 text-amber-200" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Nominal
                </button>
                <button
                  type="button"
                  onClick={() => setUnitMode("multiplier")}
                  className={`rounded-md px-2.5 py-1 font-semibold transition cursor-pointer ${
                    unitMode === "multiplier" ? "bg-amber-500/20 text-amber-200" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Multiplier ×
                </button>
              </div>
            )}

            {/* Log Scale Toggle */}
            {mode !== "drift" && (
              <button
                type="button"
                onClick={() => setIsLogScale(!isLogScale)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  isLogScale
                    ? "border-sky-400/50 bg-sky-500/20 text-sky-200"
                    : "border-white/10 bg-white/5 text-zinc-400 hover:text-white"
                }`}
                title="Skala Logaritmik untuk melihat pertumbuhan persentase jangka panjang"
              >
                Log
              </button>
            )}

            {/* Monte Carlo Fan Toggle (Pro Mode) */}
            {isProMode && mode === "portfolio" && (
              <button
                type="button"
                onClick={() => setShowMonteCarlo(!showMonteCarlo)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  showMonteCarlo
                    ? "border-violet-400/50 bg-violet-500/20 text-violet-200"
                    : "border-white/10 bg-white/5 text-zinc-400 hover:text-white"
                }`}
                title="Tampilkan pita probabilitas Monte Carlo P10-P90"
              >
                <Sparkles className="h-3 w-3" />
                Monte Carlo
              </button>
            )}

            <button
              type="button"
              onClick={onMaximize}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-zinc-300 hover:border-amber-400/40 hover:text-white transition cursor-pointer"
              title="Perbesar Grafik"
            >
              <Maximize2 className="h-3 w-3" />
              Perbesar
            </button>
          </div>
        }
      >
        {/* View Switcher & Advanced Filters */}
        <div className="mb-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {viewTabs.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setMode(btn.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    mode === btn.id
                      ? "bg-amber-400/15 text-amber-200 border border-amber-400/40"
                      : "bg-white/[0.03] text-zinc-400 border border-white/5 hover:text-white"
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            {mode === "portfolio" && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setShowNominal(!showNominal)}
                  className={`rounded-md border px-2 py-0.5 transition cursor-pointer ${
                    showNominal ? "border-amber-400/40 bg-amber-400/15 text-amber-200" : "border-white/10 text-zinc-500"
                  }`}
                >
                  Nominal
                </button>
                <button
                  type="button"
                  onClick={() => setShowReal(!showReal)}
                  className={`rounded-md border px-2 py-0.5 transition cursor-pointer ${
                    showReal ? "border-sky-400/40 bg-sky-400/15 text-sky-200" : "border-white/10 text-zinc-500"
                  }`}
                >
                  Riil
                </button>
                <button
                  type="button"
                  onClick={() => setShowInvested(!showInvested)}
                  className={`rounded-md border px-2 py-0.5 transition cursor-pointer ${
                    showInvested ? "border-emerald-400/40 bg-emerald-400/15 text-emerald-200" : "border-white/10 text-zinc-500"
                  }`}
                >
                  Modal
                </button>
                {fireNumber > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowTargetLine(!showTargetLine)}
                    className={`rounded-md border px-2 py-0.5 transition cursor-pointer ${
                      showTargetLine ? "border-violet-400/40 bg-violet-400/15 text-violet-200" : "border-white/10 text-zinc-500"
                    }`}
                  >
                    Garis FIRE
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Scenario Multi-Select Filter */}
          {mode === "scenarios" && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-[#0a0c11]/80 p-2">
              <span className="inline-flex items-center gap-1 px-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                <Filter className="h-3 w-3 text-amber-400" />
                Pilih Skenario:
              </span>
              {ALL_SCENARIO_IDS.map((id) => {
                const sMeta = SCENARIOS[id];
                const active = selectedScenarios.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleScenarioFilter(id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                      active
                        ? "border-white/20 bg-white/10 text-white"
                        : "border-white/5 bg-transparent text-zinc-500 hover:text-zinc-300"
                    }`}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ background: active ? sMeta.color : "#52525b" }} />
                    <span>{sMeta.shortLabel}</span>
                    {active && <Check className="h-2.5 w-2.5 text-emerald-400" />}
                  </button>
                );
              })}
              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSelectedScenarios([scenario, "goldilocks", "stagflasi"].filter((v, i, a) => a.indexOf(v) === i) as ScenarioId[])}
                  className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-300 hover:text-white cursor-pointer"
                >
                  Fokus 3
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedScenarios(ALL_SCENARIO_IDS)}
                  className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-300 hover:text-white cursor-pointer"
                >
                  Semua
                </button>
              </div>
            </div>
          )}

          {/* Preset Multi-Select Filter */}
          {mode === "presets" && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-[#0a0c11]/80 p-2">
              <span className="inline-flex items-center gap-1 px-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                <Filter className="h-3 w-3 text-amber-400" />
                Pilih Preset:
              </span>
              <button
                type="button"
                onClick={() => togglePresetFilter("custom")}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                  effectivePresetIds.includes("custom")
                    ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
                    : "border-white/5 text-zinc-500 hover:text-zinc-300"
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-rose-500" />
                <span>Portofolio Anda</span>
              </button>
              {allPresets.map((p) => {
                const active = effectivePresetIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => togglePresetFilter(p.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                      active
                        ? "border-white/20 bg-white/10 text-white"
                        : "border-white/5 bg-transparent text-zinc-500 hover:text-zinc-300"
                    }`}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ background: active ? p.color : "#52525b" }} />
                    <span>{p.label.split(" - ")[0].trim()}</span>
                  </button>
                );
              })}
              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const top3 = [...combinedTableRows]
                      .filter((r) => r.id !== "custom")
                      .sort((a, b) => Number(b.metrics.cagr) - Number(a.metrics.cagr))
                      .slice(0, 3)
                      .map((r) => r.id);
                    setSelectedPresetIds(["custom", ...top3]);
                  }}
                  className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-300 hover:text-white cursor-pointer"
                >
                  Top 3 + Saya
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPresetIds(null)}
                  className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-300 hover:text-white cursor-pointer"
                >
                  Semua
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="h-[360px] sm:h-[430px] w-full">
          {mode === "portfolio" && (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={projectionChartData} margin={{ top: 10, right: 12, bottom: 5, left: 4 }}>
                <defs>
                  <linearGradient id="simGradNominal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#F59E0B" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="simGradReal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#38BDF8" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="simGradMc" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#A855F7" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#A855F7" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="year" stroke="#71717a" tick={{ fill: "#a1a1aa", fontSize: 11 }} />
                <YAxis
                  stroke="#71717a"
                  tick={{ fill: "#a1a1aa", fontSize: 11 }}
                  width={unitMode === "nominal" ? 76 : 48}
                  scale={isLogScale ? "log" : "auto"}
                  domain={isLogScale ? ["auto", "auto"] : [0, "auto"]}
                  allowDataOverflow={isLogScale}
                  tickFormatter={(v) =>
                    unitMode === "nominal" ? displayAxisJuta(Number(v)) : `${Number(v).toFixed(1)}×`
                  }
                />
                <Tooltip
                  content={(rawProps) => {
                    const props = rawProps as ChartTooltipContentProps;
                    if (!props.active || !props.payload?.length) return null;
                    const row = props.payload[0]?.payload;
                    if (!row) return null;
                    const nom = Number(row.nominal ?? 0);
                    const realVal = Number(row.real ?? 0);
                    const invVal = Number(row.invested ?? 0);
                    return (
                      <div className="rounded-xl border border-white/15 bg-[#090d16]/95 p-3 text-xs shadow-2xl backdrop-blur-md space-y-1.5 min-w-[200px]">
                        <div className="border-b border-white/10 pb-1 font-semibold text-zinc-300">
                          Tahun ke-{props.label}
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-amber-300">Nominal Proyeksi</span>
                          <strong className="font-mono text-white">
                            {unitMode === "nominal" ? displayCurrency(nom) : `${nom.toFixed(2)}×`}
                          </strong>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-sky-300">Nilai Riil (Inflasi)</span>
                          <strong className="font-mono text-white">
                            {unitMode === "nominal" ? displayCurrency(realVal) : `${realVal.toFixed(2)}×`}
                          </strong>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-emerald-300">Total Modal Masuk</span>
                          <strong className="font-mono text-white">
                            {unitMode === "nominal" ? displayCurrency(invVal) : `${invVal.toFixed(2)}×`}
                          </strong>
                        </div>
                        {isProMode && showMonteCarlo && row.p90 !== undefined && (
                          <div className="mt-1 border-t border-white/10 pt-1.5 space-y-1 text-[11px]">
                            <div className="flex justify-between gap-4 text-violet-300">
                              <span>Monte Carlo P90</span>
                              <span className="font-mono">
                                {unitMode === "nominal" ? displayCurrency(Number(row.p90)) : `${Number(row.p90).toFixed(2)}×`}
                              </span>
                            </div>
                            <div className="flex justify-between gap-4 text-violet-200">
                              <span>Monte Carlo P50</span>
                              <span className="font-mono">
                                {unitMode === "nominal" ? displayCurrency(Number(row.p50 ?? 0)) : `${Number(row.p50 ?? 0).toFixed(2)}×`}
                              </span>
                            </div>
                            <div className="flex justify-between gap-4 text-zinc-400">
                              <span>Monte Carlo P10</span>
                              <span className="font-mono">
                                {unitMode === "nominal" ? displayCurrency(Number(row.p10 ?? 0)) : `${Number(row.p10 ?? 0).toFixed(2)}×`}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
                {isProMode && showMonteCarlo && (
                  <>
                    <Area
                      type="monotone"
                      dataKey="p90"
                      name="Optimis (P90)"
                      stroke="#A855F7"
                      strokeWidth={1}
                      strokeDasharray="4 4"
                      fill="url(#simGradMc)"
                    />
                    <Area
                      type="monotone"
                      dataKey="p10"
                      name="Pesimis (P10)"
                      stroke="#94A3B8"
                      strokeWidth={1}
                      strokeDasharray="3 3"
                      fill="none"
                    />
                  </>
                )}
                {showNominal && (
                  <Area
                    type="monotone"
                    dataKey="nominal"
                    name="Nominal Proyeksi"
                    stroke="#F59E0B"
                    strokeWidth={2.5}
                    fill="url(#simGradNominal)"
                  />
                )}
                {showReal && (
                  <Area
                    type="monotone"
                    dataKey="real"
                    name="Nilai Riil"
                    stroke="#38BDF8"
                    strokeWidth={2}
                    fill="url(#simGradReal)"
                  />
                )}
                {showInvested && (
                  <Area
                    type="monotone"
                    dataKey="invested"
                    name="Total Modal"
                    stroke="#34D399"
                    strokeWidth={1.75}
                    strokeDasharray="4 4"
                    fill="none"
                  />
                )}
                {showTargetLine && fireNumber > 0 && (
                  <ReferenceLine
                    y={unitMode === "nominal" ? fireNumber : fireNumber / (init > 0 ? init : 1)}
                    stroke="#A855F7"
                    strokeDasharray="4 4"
                    label={{
                      value: `FIRE: ${
                        unitMode === "nominal" ? displayCurrency(fireNumber) : `${(fireNumber / (init || 1)).toFixed(1)}×`
                      }`,
                      fill: "#C084FC",
                      fontSize: 10,
                      position: "insideTopRight",
                    }}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          )}

          {mode === "scenarios" &&
            (isValid && allScenData ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={allScenData} margin={{ top: 10, right: 12, bottom: 5, left: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="year" stroke="#71717a" tick={{ fill: "#a1a1aa", fontSize: 10 }} />
                  <YAxis
                    stroke="#71717a"
                    tick={{ fill: "#a1a1aa", fontSize: 10 }}
                    width={unitMode === "nominal" ? 76 : 48}
                    scale={isLogScale ? "log" : "auto"}
                    domain={isLogScale ? ["auto", "auto"] : [0, "auto"]}
                    allowDataOverflow={isLogScale}
                    tickFormatter={(v) =>
                      unitMode === "nominal"
                        ? displayAxisJuta((Number(v) / 100) * init)
                        : `${(Number(v) / 100).toFixed(1)}×`
                    }
                  />
                  <Tooltip
                    content={(rawProps) => {
                      const props = rawProps as ChartTooltipContentProps;
                      if (!props.active || !props.payload?.length) return null;
                      const sorted = [...props.payload].sort((a, b) => Number(b.value ?? 0) - Number(a.value ?? 0));
                      return (
                        <div className="rounded-xl border border-white/15 bg-[#090d16]/95 p-3 text-xs shadow-2xl min-w-[210px] backdrop-blur-md">
                          <div className="mb-1.5 font-semibold text-zinc-400 border-b border-white/10 pb-1">
                            Tahun ke-{props.label}
                          </div>
                          <div className="space-y-1">
                            {sorted.map((p, i) => {
                              const scMeta = SCENARIOS[p.dataKey as ScenarioId];
                              const valNum = Number(p.value);
                              return (
                                <div
                                  key={i}
                                  className={`flex items-center justify-between gap-3 rounded px-1.5 py-0.5 ${
                                    scenario === p.dataKey ? "bg-white/10 font-bold" : ""
                                  }`}
                                >
                                  <span className="flex items-center gap-1.5 truncate" style={{ color: scMeta?.color }}>
                                    <span className="h-2 w-2 rounded-full shrink-0" style={{ background: scMeta?.color }} />
                                    {scMeta?.shortLabel ?? p.dataKey}
                                  </span>
                                  <strong className="font-mono text-white shrink-0">
                                    {unitMode === "nominal"
                                      ? displayCurrency((valNum / 100) * init)
                                      : `${(valNum / 100).toFixed(2)}×`}
                                  </strong>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: 10, paddingTop: 4 }}
                    formatter={(v: string) => SCENARIOS[v as ScenarioId]?.shortLabel ?? v}
                  />
                  {selectedScenarios.map((id) => (
                    <Area
                      key={id}
                      type="monotone"
                      dataKey={id}
                      stroke={SCENARIOS[id].color}
                      fill="none"
                      strokeWidth={scenario === id ? 2.8 : 1.7}
                      opacity={scenario === id ? 1 : 0.78}
                      dot={false}
                    />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-zinc-500">
                Total bobot aset harus 100% untuk membandingkan skenario.
              </div>
            ))}

          {mode === "presets" && (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={presetChartData.chart} margin={{ top: 10, right: 12, bottom: 5, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="year" stroke="#71717a" tick={{ fill: "#a1a1aa", fontSize: 10 }} />
                <YAxis
                  stroke="#71717a"
                  tick={{ fill: "#a1a1aa", fontSize: 10 }}
                  width={unitMode === "nominal" ? 76 : 48}
                  scale={isLogScale ? "log" : "auto"}
                  domain={isLogScale ? ["auto", "auto"] : [0, "auto"]}
                  allowDataOverflow={isLogScale}
                  tickFormatter={(v) =>
                    unitMode === "nominal"
                      ? displayAxisJuta((Number(v) / 100) * init)
                      : `${(Number(v) / 100).toFixed(1)}×`
                  }
                />
                <Tooltip
                  content={(rawProps) => {
                    const props = rawProps as ChartTooltipContentProps;
                    if (!props.active || !props.payload?.length) return null;
                    const sorted = [...props.payload].sort((a, b) => Number(b.value ?? 0) - Number(a.value ?? 0));
                    return (
                      <div className="rounded-xl border border-white/15 bg-[#090d16]/95 p-3 text-xs shadow-2xl min-w-[220px] backdrop-blur-md">
                        <div className="mb-1.5 font-semibold text-zinc-400 border-b border-white/10 pb-1">
                          Tahun ke-{props.label}
                        </div>
                        <div className="space-y-1 max-h-[220px] overflow-y-auto">
                          {sorted.map((p, i) => {
                            const preset = allPresets.find((pr) => pr.id === p.dataKey);
                            const label =
                              p.dataKey === "custom"
                                ? "⚙️ Portofolio Anda"
                                : preset?.label.split(" - ")[0].trim() ?? p.dataKey;
                            const color = p.dataKey === "custom" ? "#f43f5e" : preset?.color ?? p.stroke;
                            const valNum = Number(p.value);
                            return (
                              <div key={i} className="flex items-center justify-between gap-3">
                                <span className="truncate" style={{ color }}>
                                  {label}
                                </span>
                                <strong className="font-mono text-white shrink-0">
                                  {unitMode === "nominal"
                                    ? displayCurrency((valNum / 100) * init)
                                    : `${(valNum / 100).toFixed(2)}×`}
                                </strong>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: 10, paddingTop: 4 }}
                  formatter={(v: string) =>
                    v === "custom"
                      ? "⚙️ Portofolio Anda"
                      : allPresets.find((p) => p.id === v)?.label.split(" - ")[0].trim() ?? v
                  }
                />
                {allPresets
                  .filter((p) => effectivePresetIds.includes(p.id))
                  .map((p) => (
                    <Line
                      key={p.id}
                      type="monotone"
                      dataKey={p.id}
                      stroke={p.color}
                      strokeWidth={activePreset === p.id ? 2.6 : 1.5}
                      opacity={activePreset === p.id ? 1 : 0.65}
                      dot={false}
                    />
                  ))}
                {effectivePresetIds.includes("custom") && (
                  <Line
                    type="monotone"
                    dataKey="custom"
                    stroke="#f43f5e"
                    strokeWidth={activePreset === "" ? 2.6 : 1.6}
                    opacity={activePreset === "" ? 1 : 0.75}
                    strokeDasharray={activePreset !== "" ? "4 4" : undefined}
                    dot={false}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          )}

          {mode === "drift" && (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={driftChartData} margin={{ top: 10, right: 12, bottom: 5, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="year" stroke="#71717a" tick={{ fill: "#a1a1aa", fontSize: 10 }} />
                <YAxis
                  stroke="#71717a"
                  tick={{ fill: "#a1a1aa", fontSize: 10 }}
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  formatter={(value, name) => [`${Number(value ?? 0).toFixed(1)}%`, String(name ?? "")]}
                  contentStyle={{
                    backgroundColor: "#090d16",
                    borderColor: "rgba(255,255,255,0.15)",
                    borderRadius: "0.75rem",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 10, paddingTop: 4 }} />
                {activeAssets.map((a) => (
                  <Area
                    key={a.key}
                    type="monotone"
                    dataKey={a.key}
                    name={a.label}
                    stackId="1"
                    stroke={a.color}
                    fill={a.color}
                    fillOpacity={0.55}
                  />
                ))}
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </Panel>

      {/* Presets Comparison Table */}
      {mode === "presets" && (
        <Panel title={`Tabel Perbandingan Preset (${sc.shortLabel})`}>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs" style={{ minWidth: 520 }}>
              <thead>
                <tr>
                  {["Portfolio", "Alokasi Utama", "5 Thn", "10 Thn", `${chartHorizon} Thn ×`, "CAGR", "Max DD"].map((h, i) => (
                    <th
                      key={h}
                      className="border-b border-white/10 px-2 py-2 font-medium text-zinc-500"
                      style={{ textAlign: i >= 2 ? "right" : "left" }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredTableRows.map((row) => {
                  const m = row.metrics;
                  const isCustomRow = row.id === "custom";
                  const isActive = activePreset === row.id || (isCustomRow && activePreset === "");
                  const topAssets = Object.entries(row.weights)
                    .filter(([, v]) => Number(v) > 0)
                    .sort(([, a], [, b]) => Number(b) - Number(a))
                    .slice(0, 3)
                    .map(([k, v]) => `${k.toUpperCase()} ${v}%`)
                    .join(" · ");
                  return (
                    <tr
                      key={row.id}
                      onClick={() => {
                        if (isCustomRow) {
                          setActivePresetCustom();
                        } else {
                          const p = allPresets.find((pr) => pr.id === row.id);
                          if (p) applyPreset(p);
                        }
                      }}
                      className="cursor-pointer border-t border-white/5 transition-colors hover:bg-white/[0.03]"
                      style={{ background: isActive ? `${row.color}14` : undefined }}
                    >
                      <td className="px-2 py-2.5">
                        <span className="inline-block h-2 w-2 rounded-sm mr-2" style={{ background: row.color }} />
                        <span className="font-semibold" style={{ color: row.color }}>
                          {row.label.split(" - ")[0].trim()}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-[10px] text-zinc-500">{topAssets}</td>
                      <td className="px-2 py-2.5 text-right font-mono text-zinc-400">{(m.y5 / 100).toFixed(2)}×</td>
                      <td className="px-2 py-2.5 text-right font-mono text-zinc-400">{(m.y10 / 100).toFixed(2)}×</td>
                      <td className="px-2 py-2.5 text-right font-mono text-sm font-bold text-white">{m.mult}×</td>
                      <td className="px-2 py-2.5 text-right font-mono text-emerald-400">{m.cagr}%</td>
                      <td className="px-2 py-2.5 text-right font-mono text-rose-400">-{m.maxDD}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
