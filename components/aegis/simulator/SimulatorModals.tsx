"use client";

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
import { Check, Download, Minimize2, RotateCcw, Save, Sparkles } from "lucide-react";
import { MillionInput, Modal } from "./SimulatorPrimitives";
import {
  ASSETS,
  BTC_SCENARIOS,
  SCENARIOS,
  type AssetKey,
  type BtcScenarioId,
  type BtcScenarioMeta,
  type Preset,
  type ScenarioId,
  type ScenarioMeta,
  type WeightMap,
} from "./simulator-data";
import {
  fmtCurrency,
  fmtJuta,
  getReturnsCagr,
  getScenarioInflationRates,
  getScenarioReturns,
} from "./simulator-engine";
import type { ChartViewMode } from "./SimulatorCharts";

type ModalTooltipPayloadItem = {
  payload?: {
    nominal?: number;
    real?: number;
    invested?: number;
    p10?: number;
    p50?: number;
    p90?: number;
  };
};

type ModalTooltipProps = {
  active?: boolean;
  label?: string | number;
  payload?: readonly ModalTooltipPayloadItem[];
};

const WITHDRAWAL_RATES = [4, 3.5, 3];

export function WeightsModal({
  isOpen,
  onClose,
  weights,
  setW,
  total,
  isValid,
  handleNormalize,
  scenario,
  crisisOnsetYear,
  btcScenario,
  isLoggedIn,
  editingPresetObj,
  isPresetDirty,
  handleSavePresetEdits,
}: {
  isOpen: boolean;
  onClose: () => void;
  weights: WeightMap;
  setW: (key: AssetKey, val: string) => void;
  total: number;
  isValid: boolean;
  handleNormalize: () => void;
  scenario: ScenarioId;
  crisisOnsetYear: number;
  btcScenario: BtcScenarioId;
  isLoggedIn: boolean;
  editingPresetObj: Preset | null;
  isPresetDirty: boolean;
  handleSavePresetEdits: () => void;
}) {
  const assetGroups = Array.from(new Set(ASSETS.map((a) => a.group)));

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Semua Aset (Mode Lengkap 18 Aset)">
      <div className="space-y-4">
        <div className="flex items-center justify-between bg-zinc-900/60 p-3 rounded-lg border border-white/5">
          <span
            className="rounded-full px-2.5 py-1 text-[11px] font-mono font-bold"
            style={{
              background: isValid ? "rgba(52,211,153,0.12)" : "rgba(239,68,68,0.12)",
              color: isValid ? "#34D399" : "#FCA5A5",
            }}
          >
            Total Alokasi: {Math.round(total * 10) / 10}%
          </span>
          {!isValid && (
            <button
              type="button"
              onClick={handleNormalize}
              className="rounded border border-rose-400/30 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25 transition cursor-pointer"
            >
              Normalkan 100%
            </button>
          )}
        </div>

        <div className="space-y-4 max-h-[52vh] overflow-y-auto pr-1">
          {assetGroups.map((group) => (
            <div key={group} className="border-t border-white/5 pt-3 first:border-t-0 first:pt-0">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-zinc-500">{group}</div>
              <div className="space-y-2">
                {ASSETS.filter((a) => a.group === group).map((asset) => {
                  const currentAlloc = weights[asset.key] || 0;
                  const cagr = getReturnsCagr(
                    getScenarioReturns(scenario, asset.key, crisisOnsetYear, 20, btcScenario),
                  );
                  return (
                    <div key={asset.key} className="rounded-lg border border-white/5 bg-black/40 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ background: asset.color }} />
                            <span className="text-xs font-semibold text-white truncate">{asset.label}</span>
                            <span className="rounded bg-white/5 px-1.5 py-0.5 text-[9px] font-mono text-zinc-400">
                              CAGR {cagr.toFixed(1)}%
                            </span>
                          </div>
                          <p className="mt-0.5 pl-3.5 text-[10px] text-zinc-500">{asset.sublabel}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={currentAlloc}
                            onChange={(e) => setW(asset.key, e.target.value)}
                            className="w-14 rounded border border-white/10 bg-[#0a0c11] px-2 py-1 text-right text-xs font-mono text-white outline-none focus:border-amber-400"
                          />
                          <span className="text-xs text-zinc-500">%</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={currentAlloc}
                        onChange={(e) => setW(asset.key, e.target.value)}
                        className="w-full accent-amber-500 h-1 rounded-full bg-white/10 cursor-pointer"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-white/5 pt-3 flex items-center justify-between gap-2">
          {isLoggedIn && editingPresetObj && isPresetDirty ? (
            <button
              type="button"
              onClick={handleSavePresetEdits}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              Simpan ke {editingPresetObj.label.split(" - ")[0].trim()}
            </button>
          ) : (
            <div />
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-amber-500 hover:bg-amber-400 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors cursor-pointer"
          >
            Selesai
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function ReturnsModal({
  isOpen,
  onClose,
  selectedScenarioForEdit,
  crisisOnsetYear,
  btcScenario,
  scenarioInflation,
  setScenarioInflationValue,
  defaultInflationByScenario,
  customReturns,
  handleCagrOverrideForScenario,
  resetScenarioOverrides,
  isLoggedIn,
  isScenarioDirty,
  handleSaveScenarioEdits,
  scenarioSaveNotice,
}: {
  isOpen: boolean;
  onClose: () => void;
  selectedScenarioForEdit: ScenarioId;
  crisisOnsetYear: number;
  btcScenario: BtcScenarioId;
  scenarioInflation: Record<ScenarioId, number>;
  setScenarioInflationValue: (scen: ScenarioId, val: number) => void;
  defaultInflationByScenario: Record<ScenarioId, number>;
  customReturns: Record<ScenarioId, Partial<WeightMap>>;
  handleCagrOverrideForScenario: (scen: ScenarioId, key: string, val: string) => void;
  resetScenarioOverrides: (scen: ScenarioId) => void;
  isLoggedIn: boolean;
  isScenarioDirty: (scen: ScenarioId) => boolean;
  handleSaveScenarioEdits: (scen: ScenarioId) => void;
  scenarioSaveNotice: string;
}) {
  const scMeta = SCENARIOS[selectedScenarioForEdit];
  const rates = getScenarioInflationRates(
    selectedScenarioForEdit,
    crisisOnsetYear,
    20,
    scenarioInflation[selectedScenarioForEdit],
  );
  const hasOverrides =
    Object.values(customReturns[selectedScenarioForEdit] || {}).some((v) => v !== undefined) ||
    Math.abs(
      (scenarioInflation[selectedScenarioForEdit] ?? defaultInflationByScenario[selectedScenarioForEdit]) -
        defaultInflationByScenario[selectedScenarioForEdit],
    ) > 0.001;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Estimasi Return — ${scMeta.label}`}>
      <div className="space-y-4">
        <p className="text-[11px] text-zinc-400">
          Kustomisasi CAGR per tahun &amp; inflasi untuk skenario{" "}
          <strong style={{ color: scMeta.color }}>{scMeta.label}</strong>. Kosongkan input aset untuk memakai nilai default.
        </p>

        <div className="p-3 bg-zinc-900/60 border border-white/5 rounded-xl space-y-3">
          <div className="flex items-center justify-between gap-4 border-b border-white/5 pb-2.5">
            <div className="flex flex-col">
              <span className="text-xs text-zinc-200 font-medium">Asumsi Inflasi Rata-rata (20 Thn)</span>
              <span className="text-[10px] text-zinc-500">
                Trajektori: Thn 1 ({rates[0]}%) → Thn 5 ({rates[4]}%) → Thn 10+ ({rates[9]}%)
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                step="0.1"
                value={scenarioInflation[selectedScenarioForEdit] ?? ""}
                onChange={(e) => setScenarioInflationValue(selectedScenarioForEdit, Number(e.target.value || 0))}
                className="w-16 rounded border border-white/10 bg-[#0a0c11] px-2 py-1 text-right text-xs font-mono text-white outline-none focus:border-amber-400"
              />
              <span className="text-xs text-zinc-500">%</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[10px]">
            <div className="rounded bg-white/5 p-2">
              <span className="text-zinc-500 block">GDP Growth AS</span>
              <span className="font-semibold text-white mt-0.5 block">{scMeta.assumptions.gdpGrowthUS}</span>
            </div>
            <div className="rounded bg-white/5 p-2">
              <span className="text-zinc-500 block">Fed Rate</span>
              <span className="font-semibold text-white mt-0.5 block">{scMeta.assumptions.fedRate}</span>
            </div>
            <div className="rounded bg-white/5 p-2">
              <span className="text-zinc-500 block">Dollar Trend</span>
              <span className="font-semibold text-white mt-0.5 block">{scMeta.assumptions.dollarTrend}</span>
            </div>
            <div className="rounded bg-white/5 p-2">
              <span className="text-zinc-500 block">Yield 10Y</span>
              <span className="font-semibold text-white mt-0.5 block">{scMeta.assumptions.yield10Y}</span>
            </div>
          </div>
        </div>

        <div className="space-y-2 max-h-[38vh] overflow-y-auto pr-1">
          {ASSETS.map((asset) => {
            const defaultCagr = getReturnsCagr(
              getScenarioReturns(selectedScenarioForEdit, asset.key, crisisOnsetYear, 20, btcScenario),
            );
            const scenarioCustomReturns = customReturns[selectedScenarioForEdit] || {};
            return (
              <div key={asset.key} className="flex items-center justify-between gap-4 p-2.5 rounded-lg border border-white/5 bg-black/25">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="h-1.5 w-1.5 rounded-full flex-shrink-0" style={{ background: asset.color }} />
                  <span className="text-xs font-medium text-white truncate">{asset.label}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    placeholder={defaultCagr.toFixed(1)}
                    step="0.5"
                    value={scenarioCustomReturns[asset.key] ?? ""}
                    onChange={(e) => handleCagrOverrideForScenario(selectedScenarioForEdit, asset.key, e.target.value)}
                    className="w-16 rounded border border-white/10 bg-[#0a0c11] px-2 py-1 text-right text-xs font-mono text-white outline-none placeholder:text-zinc-600 focus:border-amber-400"
                  />
                  <span className="text-xs text-zinc-500">%</span>
                </div>
              </div>
            );
          })}
        </div>

        {scenarioSaveNotice && (
          <p className="flex items-center gap-1.5 text-[11px] text-emerald-300">
            <Check className="h-3.5 w-3.5 shrink-0" />
            <span>{scenarioSaveNotice}</span>
          </p>
        )}

        <div className="border-t border-white/5 pt-3 flex flex-wrap items-center justify-between gap-2">
          {hasOverrides ? (
            <button
              type="button"
              onClick={() => resetScenarioOverrides(selectedScenarioForEdit)}
              className="text-[11px] text-rose-400 hover:text-rose-300 font-semibold cursor-pointer"
            >
              Reset override skenario ini
            </button>
          ) : (
            <div />
          )}
          <div className="flex items-center gap-2">
            {isLoggedIn && isScenarioDirty(selectedScenarioForEdit) && (
              <button
                type="button"
                onClick={() => handleSaveScenarioEdits(selectedScenarioForEdit)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                Simpan Perubahan
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-amber-500 hover:bg-amber-400 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors cursor-pointer"
            >
              Selesai
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function MaximizedChartModal({
  isOpen,
  onClose,
  mode,
  setMode,
  isProMode,
  unitMode,
  setUnitMode,
  maximizedHorizon,
  setMaximizedHorizon,
  isLogScale,
  setIsLogScale,
  showTargetLine,
  setShowTargetLine,
  showMonteCarlo,
  setShowMonteCarlo,
  privacyMode,
  isLoggedIn,
  isValid,
  init,
  scenario,
  setScenario,
  crisisOnsetYear,
  setCrisisOnsetYear,
  btcScenario,
  setBtcScenario,
  allPresets,
  activePreset,
  applyPreset,
  weights,
  // Chart Data
  maximizedChartData,
  maximizedAllScenData,
  maximizedPresetChartData,
  maximizedDriftChartData,
  // FIRE
  fireTarget,
  setFireTarget,
  withdrawalRate,
  setWithdrawalRate,
  fireNumber,
  fireYear,
  isFireDirty,
  isFireCustomized,
  handleSaveFire,
  handleResetFire,
  fireSaveNotice,
  handleExportCsv,
}: {
  isOpen: boolean;
  onClose: () => void;
  mode: ChartViewMode;
  setMode: (m: ChartViewMode) => void;
  isProMode: boolean;
  unitMode: "nominal" | "multiplier";
  setUnitMode: (u: "nominal" | "multiplier") => void;
  maximizedHorizon: number;
  setMaximizedHorizon: (y: number) => void;
  isLogScale: boolean;
  setIsLogScale: (v: boolean) => void;
  showTargetLine: boolean;
  setShowTargetLine: (v: boolean) => void;
  showMonteCarlo: boolean;
  setShowMonteCarlo: (v: boolean) => void;
  privacyMode: boolean;
  isLoggedIn: boolean;
  isValid: boolean;
  init: number;
  scenario: ScenarioId;
  setScenario: (s: ScenarioId) => void;
  crisisOnsetYear: number;
  setCrisisOnsetYear: (y: number) => void;
  btcScenario: BtcScenarioId;
  setBtcScenario: (b: BtcScenarioId) => void;
  allPresets: Preset[];
  activePreset: string;
  applyPreset: (p: Preset) => void;
  weights: WeightMap;
  maximizedChartData: Array<{
    year: number;
    nominal: number;
    real: number;
    invested: number;
    p10?: number;
    p50?: number;
    p90?: number;
  }>;
  maximizedAllScenData: Array<Record<string, number>> | null;
  maximizedPresetChartData: Array<Record<string, number>> | null;
  maximizedDriftChartData: Array<Record<string, number>>;
  fireTarget: number;
  setFireTarget: (v: number) => void;
  withdrawalRate: number;
  setWithdrawalRate: (v: number) => void;
  fireNumber: number;
  fireYear: number | null;
  isFireDirty: boolean;
  isFireCustomized: boolean;
  handleSaveFire: () => void;
  handleResetFire: () => void;
  fireSaveNotice: string;
  handleExportCsv: () => void;
}) {
  if (!isOpen) return null;

  const sc = SCENARIOS[scenario];
  const displayCurrency = (v: number) => (privacyMode ? "Rp ****" : fmtCurrency(v));
  const displayAxisJuta = (v: number) => (privacyMode ? "Rp ****" : `Rp ${fmtJuta(v)}`);
  const activeAssets = ASSETS.filter((a) => (weights[a.key] || 0) > 0);

  const viewTabs: Array<{ id: ChartViewMode; label: string }> = [
    { id: "portfolio", label: "Proyeksi DCA" },
    { id: "scenarios", label: "7 Skenario" },
    { id: "presets", label: "Bandingkan Preset" },
    ...(isProMode ? [{ id: "drift" as const, label: "Drift Alokasi" }] : []),
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      <div className="fixed inset-0 bg-black/85 backdrop-blur-md" onClick={onClose} />
      <div className="relative z-10 flex h-[92vh] w-full max-w-[1440px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#070b12] shadow-2xl">
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5 bg-[#0a0f18]">
          <div>
            <h3 className="text-sm sm:text-base font-semibold text-white">
              Analisis Proyeksi {maximizedHorizon} Tahun ({sc.label})
            </h3>
            <p className="text-[11px] text-zinc-400">
              Mode layar penuh dengan kontrol skenario, Monte Carlo, dan pengaturan FIRE langsung.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-white/10 bg-[#05080f] p-0.5 text-[11px]">
              {viewTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMode(t.id)}
                  className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
                    mode === t.id ? "bg-amber-500/20 text-amber-200" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {mode !== "drift" && (
              <div className="inline-flex rounded-lg border border-white/10 bg-[#05080f] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setUnitMode("nominal")}
                  className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
                    unitMode === "nominal" ? "bg-amber-500/20 text-amber-200" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Nominal
                </button>
                <button
                  type="button"
                  onClick={() => setUnitMode("multiplier")}
                  className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
                    unitMode === "multiplier" ? "bg-amber-500/20 text-amber-200" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Multiplier ×
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              Tutup
            </button>
          </div>
        </div>

        {/* Main Content Split */}
        <div className="flex-1 grid gap-4 overflow-hidden p-4 lg:grid-cols-[1fr_330px]">
          {/* Chart Area */}
          <div className="rounded-xl border border-white/10 bg-[#05080e] p-4 flex flex-col min-h-[320px]">
            <div className="flex-1 min-h-0">
              {mode === "portfolio" && (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={maximizedChartData} margin={{ top: 10, right: 16, bottom: 10, left: 8 }}>
                    <defs>
                      <linearGradient id="maxGradNom" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#F59E0B" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="maxGradMc" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#A855F7" stopOpacity={0.18} />
                        <stop offset="95%" stopColor="#A855F7" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1A2942" />
                    <XAxis dataKey="year" stroke="#556678" tick={{ fontSize: 11 }} />
                    <YAxis
                      scale={isLogScale ? "log" : "auto"}
                      domain={isLogScale ? ["auto", "auto"] : [0, "auto"]}
                      stroke="#556678"
                      tick={{ fontSize: 11 }}
                      width={unitMode === "nominal" ? 84 : 52}
                      tickFormatter={(v) =>
                        unitMode === "nominal" ? displayAxisJuta(Number(v)) : `${Number(v).toFixed(1)}×`
                      }
                    />
                    <Tooltip
                      content={(rawProps) => {
                        const props = rawProps as ModalTooltipProps;
                        if (!props.active || !props.payload?.length) return null;
                        const row = props.payload[0]?.payload;
                        if (!row) return null;
                        const nom = Number(row.nominal ?? 0);
                        const realVal = Number(row.real ?? 0);
                        const invVal = Number(row.invested ?? 0);
                        return (
                          <div className="rounded-xl border border-[#1E3A5F] bg-[#07111E]/95 p-3 text-xs shadow-2xl space-y-1.5 min-w-[210px]">
                            <div className="font-semibold text-zinc-400 border-b border-white/10 pb-1">
                              Tahun ke-{props.label}
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-amber-300">Nominal</span>
                              <strong className="font-mono text-white">
                                {unitMode === "nominal" ? displayCurrency(nom) : `${nom.toFixed(2)}×`}
                              </strong>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-sky-300">Nilai Riil</span>
                              <strong className="font-mono text-white">
                                {unitMode === "nominal" ? displayCurrency(realVal) : `${realVal.toFixed(2)}×`}
                              </strong>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-emerald-300">Modal Masuk</span>
                              <strong className="font-mono text-white">
                                {unitMode === "nominal" ? displayCurrency(invVal) : `${invVal.toFixed(2)}×`}
                              </strong>
                            </div>
                            {showMonteCarlo && row.p90 !== undefined && (
                              <div className="border-t border-white/10 pt-1.5 space-y-1 text-[11px]">
                                <div className="flex justify-between gap-4 text-violet-300">
                                  <span>P90 Optimis</span>
                                  <span className="font-mono">
                                    {unitMode === "nominal" ? displayCurrency(Number(row.p90)) : `${Number(row.p90).toFixed(2)}×`}
                                  </span>
                                </div>
                                <div className="flex justify-between gap-4 text-violet-200">
                                  <span>P50 Median</span>
                                  <span className="font-mono">
                                    {unitMode === "nominal" ? displayCurrency(Number(row.p50 ?? 0)) : `${Number(row.p50 ?? 0).toFixed(2)}×`}
                                  </span>
                                </div>
                                <div className="flex justify-between gap-4 text-zinc-400">
                                  <span>P10 Pesimis</span>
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
                    {showMonteCarlo && (
                      <>
                        <Area
                          type="monotone"
                          dataKey="p90"
                          name="Monte Carlo P90"
                          stroke="#A855F7"
                          strokeWidth={1}
                          strokeDasharray="4 4"
                          fill="url(#maxGradMc)"
                        />
                        <Area
                          type="monotone"
                          dataKey="p10"
                          name="Monte Carlo P10"
                          stroke="#94A3B8"
                          strokeWidth={1}
                          strokeDasharray="3 3"
                          fill="none"
                        />
                      </>
                    )}
                    <Area
                      type="monotone"
                      dataKey="nominal"
                      name="Nominal Proyeksi"
                      stroke="#F59E0B"
                      strokeWidth={2.5}
                      fill="url(#maxGradNom)"
                    />
                    <Area
                      type="monotone"
                      dataKey="real"
                      name="Nilai Riil"
                      stroke="#38BDF8"
                      strokeWidth={2}
                      fill="none"
                    />
                    <Area
                      type="monotone"
                      dataKey="invested"
                      name="Total Modal"
                      stroke="#34D399"
                      strokeWidth={1.75}
                      strokeDasharray="4 4"
                      fill="none"
                    />
                    {showTargetLine && fireNumber > 0 && (
                      <ReferenceLine
                        y={unitMode === "nominal" ? fireNumber : fireNumber / (init > 0 ? init : 1)}
                        stroke="#A855F7"
                        strokeDasharray="4 4"
                        label={{
                          value: `Target FIRE: ${
                            unitMode === "nominal"
                              ? displayCurrency(fireNumber)
                              : `${(fireNumber / (init || 1)).toFixed(2)}×`
                          }`,
                          fill: "#C084FC",
                          fontSize: 11,
                          position: "insideTopRight",
                        }}
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              )}

              {mode === "scenarios" &&
                (isValid && maximizedAllScenData ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={maximizedAllScenData} margin={{ top: 10, right: 16, bottom: 10, left: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1A2942" />
                      <XAxis dataKey="year" stroke="#556678" tick={{ fontSize: 11 }} />
                      <YAxis
                        scale={isLogScale ? "log" : "auto"}
                        domain={isLogScale ? [10, "auto"] : [0, "auto"]}
                        stroke="#556678"
                        tick={{ fontSize: 11 }}
                        width={unitMode === "nominal" ? 84 : 52}
                        tickFormatter={(v) =>
                          unitMode === "nominal"
                            ? displayAxisJuta((Number(v) / 100) * init)
                            : `${(Number(v) / 100).toFixed(1)}×`
                        }
                      />
                      <Tooltip
                        formatter={(val, name) => [
                          unitMode === "nominal"
                            ? displayCurrency((Number(val ?? 0) / 100) * init)
                            : `${(Number(val ?? 0) / 100).toFixed(2)}×`,
                          SCENARIOS[name as ScenarioId]?.shortLabel ?? String(name ?? ""),
                        ]}
                        contentStyle={{
                          backgroundColor: "#07111E",
                          borderColor: "#1E3A5F",
                          borderRadius: "0.75rem",
                          fontSize: "12px",
                        }}
                      />
                      <Legend
                        wrapperStyle={{ fontSize: 11, paddingTop: 4 }}
                        formatter={(v: string) => SCENARIOS[v as ScenarioId]?.shortLabel ?? v}
                      />
                      {(["aiboom", "goldilocks", "normal", "mild", "stagflasi", "oilshock", "dalio"] as ScenarioId[]).map(
                        (id) => (
                          <Area
                            key={id}
                            type="monotone"
                            dataKey={id}
                            stroke={SCENARIOS[id].color}
                            fill="none"
                            strokeWidth={scenario === id ? 2.8 : 1.5}
                            dot={false}
                          />
                        ),
                      )}
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-zinc-500">
                    Total bobot harus 100% untuk membandingkan skenario.
                  </div>
                ))}

              {mode === "presets" && maximizedPresetChartData && (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={maximizedPresetChartData} margin={{ top: 10, right: 16, bottom: 10, left: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1A2942" />
                    <XAxis dataKey="year" stroke="#556678" tick={{ fontSize: 11 }} />
                    <YAxis
                      scale={isLogScale ? "log" : "auto"}
                      domain={isLogScale ? [10, "auto"] : [0, "auto"]}
                      stroke="#556678"
                      tick={{ fontSize: 11 }}
                      width={unitMode === "nominal" ? 84 : 52}
                      tickFormatter={(v) =>
                        unitMode === "nominal"
                          ? displayAxisJuta((Number(v) / 100) * init)
                          : `${(Number(v) / 100).toFixed(1)}×`
                      }
                    />
                    <Tooltip
                      formatter={(val, name) => [
                        unitMode === "nominal"
                          ? displayCurrency((Number(val ?? 0) / 100) * init)
                          : `${(Number(val ?? 0) / 100).toFixed(2)}×`,
                        name === "custom"
                          ? "⚙️ Portofolio Anda"
                          : allPresets.find((p) => p.id === name)?.label.split(" - ")[0].trim() ?? String(name ?? ""),
                      ]}
                      contentStyle={{
                        backgroundColor: "#07111E",
                        borderColor: "#1E3A5F",
                        borderRadius: "0.75rem",
                        fontSize: "12px",
                      }}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: 11, paddingTop: 4 }}
                      formatter={(v: string) =>
                        v === "custom"
                          ? "⚙️ Portofolio Anda"
                          : allPresets.find((p) => p.id === v)?.label.split(" - ")[0].trim() ?? v
                      }
                    />
                    {allPresets.map((p) => (
                      <Line
                        key={p.id}
                        type="monotone"
                        dataKey={p.id}
                        stroke={p.color}
                        strokeWidth={activePreset === p.id ? 2.5 : 1.2}
                        opacity={activePreset === p.id ? 1 : 0.45}
                        dot={false}
                      />
                    ))}
                    <Line
                      type="monotone"
                      dataKey="custom"
                      stroke="#f43f5e"
                      strokeWidth={activePreset === "" ? 2.5 : 1.5}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              )}

              {mode === "drift" && (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={maximizedDriftChartData} margin={{ top: 10, right: 16, bottom: 10, left: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1A2942" />
                    <XAxis dataKey="year" stroke="#556678" tick={{ fontSize: 11 }} />
                    <YAxis stroke="#556678" tick={{ fontSize: 11 }} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
                    <Tooltip
                      formatter={(val, name) => [`${Number(val ?? 0).toFixed(1)}%`, String(name ?? "")]}
                      contentStyle={{
                        backgroundColor: "#07111E",
                        borderColor: "#1E3A5F",
                        borderRadius: "0.75rem",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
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
          </div>

          {/* Right Sidebar */}
          <div className="overflow-y-auto space-y-3.5 pr-1">
            {/* Skenario Ekonomi */}
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Skenario Ekonomi</h4>
              <div className="grid gap-1.5 grid-cols-2">
                {(Object.entries(SCENARIOS) as [ScenarioId, ScenarioMeta][]).map(([id, s]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setScenario(id)}
                    className={`rounded-lg border p-2 text-left text-[11px] transition cursor-pointer ${
                      scenario === id
                        ? "border-amber-400/60 bg-amber-400/10 text-white"
                        : "border-white/10 bg-white/5 text-zinc-400 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold truncate">
                      <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: s.color }} />
                      <span className="truncate">{s.shortLabel}</span>
                    </div>
                  </button>
                ))}
              </div>
              {scenario !== "normal" && (
                <div className="p-2 bg-black/40 border border-white/10 rounded-lg space-y-1">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-zinc-400">Krisis Tahun ke-</span>
                    <span className="font-mono font-bold text-amber-300">{crisisOnsetYear}</span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="10"
                    value={crisisOnsetYear}
                    onChange={(e) => setCrisisOnsetYear(Number(e.target.value))}
                    className="w-full accent-amber-500 h-1 bg-white/10 rounded-full cursor-pointer"
                  />
                </div>
              )}
            </div>

            {/* Skenario Bitcoin */}
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Skenario Bitcoin</h4>
              <div className="grid gap-1.5 grid-cols-2">
                {(Object.entries(BTC_SCENARIOS) as [BtcScenarioId, BtcScenarioMeta][]).map(([id, bs]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setBtcScenario(id)}
                    className={`rounded-lg border p-2 text-left text-[11px] transition cursor-pointer ${
                      btcScenario === id
                        ? "border-amber-400/60 bg-amber-400/10 text-white"
                        : "border-white/10 bg-white/5 text-zinc-400 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold truncate">
                      <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: bs.color }} />
                      <span className="truncate">{bs.shortLabel}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Preset Portofolio */}
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Preset Portofolio</h4>
              <div className="grid gap-1.5 grid-cols-2">
                {allPresets.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className={`rounded-lg border p-2 text-left text-[11px] transition cursor-pointer ${
                      activePreset === p.id
                        ? "border-amber-400/60 bg-amber-400/10 text-white"
                        : "border-white/10 bg-white/5 text-zinc-400 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold truncate">
                      <span className="h-1.5 w-1.5 rounded-sm shrink-0" style={{ background: p.color }} />
                      <span className="truncate">{p.label.split(" - ")[0].trim()}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Horizon */}
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Horizon Proyeksi</h4>
              <div className="grid grid-cols-3 gap-2">
                {[20, 30, 50].map((years) => (
                  <button
                    key={years}
                    type="button"
                    onClick={() => setMaximizedHorizon(years)}
                    className={`rounded-lg py-1.5 text-xs font-semibold border transition cursor-pointer ${
                      maximizedHorizon === years
                        ? "border-amber-400/50 bg-amber-400/10 text-white"
                        : "border-white/10 bg-zinc-900/60 text-zinc-400 hover:text-white"
                    }`}
                  >
                    {years} Thn
                  </button>
                ))}
              </div>
            </div>

            {/* FIRE Settings (Visible in Maximized Mode!) */}
            {mode === "portfolio" && (
              <div className="rounded-xl border border-violet-400/25 bg-violet-500/5 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                      🔥 Pengaturan FIRE
                    </h4>
                    {isFireCustomized && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[8px] font-semibold text-amber-300">
                        Diedit
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isLoggedIn && isFireDirty && (
                      <button
                        type="button"
                        onClick={handleSaveFire}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/30 transition cursor-pointer"
                      >
                        <Save className="h-3 w-3" />
                        Simpan
                      </button>
                    )}
                    {isFireCustomized && (
                      <button
                        type="button"
                        onClick={handleResetFire}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-white/10 transition cursor-pointer"
                        title="Reset FIRE ke default"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                </div>

                <MillionInput
                  label="Target pengeluaran / bulan"
                  value={fireTarget}
                  onChange={setFireTarget}
                  suffix="jt"
                  masked={privacyMode}
                />

                <div className="grid grid-cols-3 gap-1.5">
                  {WITHDRAWAL_RATES.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setWithdrawalRate(rate)}
                      className={`rounded-lg py-1.5 text-xs font-semibold border transition cursor-pointer ${
                        withdrawalRate === rate
                          ? "border-violet-400/60 bg-violet-400/20 text-white"
                          : "border-white/10 bg-zinc-900/60 text-zinc-400 hover:text-white"
                      }`}
                    >
                      {rate}%
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-lg border border-white/10 bg-black/30 p-2">
                    <div className="text-[9px] uppercase text-zinc-500">FIRE Number</div>
                    <div className="mt-0.5 text-xs font-semibold text-amber-200">
                      {fireNumber > 0 ? displayCurrency(fireNumber) : "-"}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/30 p-2">
                    <div className="text-[9px] uppercase text-zinc-500">Tercapai</div>
                    <div className="mt-0.5 text-xs font-semibold text-white">
                      {fireYear !== null ? `Tahun ke-${fireYear}` : ">50 tahun"}
                    </div>
                  </div>
                </div>

                {fireSaveNotice && (
                  <p className="flex items-center gap-1.5 text-[11px] text-emerald-300">
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>{fireSaveNotice}</span>
                  </p>
                )}
              </div>
            )}

            {/* Chart Toggles */}
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Tampilan Grafik</h4>
              {mode === "portfolio" && (
                <label className="flex items-center justify-between p-2 rounded-lg bg-zinc-900/50 border border-white/5 cursor-pointer">
                  <span className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
                    <Sparkles className="h-3.5 w-3.5 text-violet-400" />
                    Monte Carlo (P10–P90)
                  </span>
                  <input
                    type="checkbox"
                    checked={showMonteCarlo}
                    onChange={(e) => setShowMonteCarlo(e.target.checked)}
                    className="accent-violet-500 h-4 w-4"
                  />
                </label>
              )}
              {mode !== "drift" && (
                <label className="flex items-center justify-between p-2 rounded-lg bg-zinc-900/50 border border-white/5 cursor-pointer">
                  <span className="text-xs text-zinc-300">Skala Logaritmik</span>
                  <input
                    type="checkbox"
                    checked={isLogScale}
                    onChange={(e) => setIsLogScale(e.target.checked)}
                    className="accent-amber-500 h-4 w-4"
                  />
                </label>
              )}
              {mode === "portfolio" && fireNumber > 0 && (
                <label className="flex items-center justify-between p-2 rounded-lg bg-zinc-900/50 border border-white/5 cursor-pointer">
                  <span className="text-xs text-zinc-300">Garis Target FIRE</span>
                  <input
                    type="checkbox"
                    checked={showTargetLine}
                    onChange={(e) => setShowTargetLine(e.target.checked)}
                    className="accent-amber-500 h-4 w-4"
                  />
                </label>
              )}
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold py-2.5 text-xs transition cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Ekspor Proyeksi (.CSV)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
