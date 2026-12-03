"use client";

import { useMemo, useState } from "react";
import {
  CalendarPlus,
  Check,
  Coins,
  Globe,
  Layers,
  Pencil,
  PieChart,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import type { SimulatorFxMode, SimulatorMilestoneConfig, SimulatorRebalanceMode } from "@/lib/portfolio";
import { MillionInput, NumberInput, Panel, TermHint } from "./SimulatorPrimitives";
import {
  ASSETS,
  BTC_SCENARIOS,
  FX_MODES,
  REBALANCE_MODES,
  SCENARIOS,
  type AssetKey,
  type BtcScenarioId,
  type BtcScenarioMeta,
  type Preset,
  type PresetCategory,
  type ScenarioId,
  type ScenarioMeta,
  type WeightMap,
} from "./simulator-data";

export type ControlTab = "cashflow" | "portfolio" | "macro";

export function ControlDeck({
  activeTab,
  setActiveTab,
  isProMode,
  isLoggedIn,
  privacyMode,
  // Capital & Milestones
  init,
  setInit,
  monthly,
  setMonthly,
  stepUp,
  setStepUp,
  isCapitalDirty,
  isCapitalCustomized,
  handleSaveCapital,
  handleResetCapital,
  capitalSaveNotice,
  milestones,
  onAddMilestone,
  onRemoveMilestone,
  areMilestonesDirty,
  handleSaveProSettings,
  proSettingsNotice,
  // Portfolio & Presets
  allPresets,
  editingPresetId,
  applyPreset,
  weights,
  setW,
  total,
  isValid,
  handleNormalize,
  effectiveCagr,
  isPresetDirty,
  editingPresetObj,
  handleSavePresetEdits,
  handleResetPresetOverride,
  handleDeleteCustomPreset,
  isCreatingPreset,
  setIsCreatingPreset,
  newPresetName,
  setNewPresetName,
  handleSaveAsNewPreset,
  presetSaveNotice,
  openAllWeightsModal,
  recommendedPresets,
  // Macro & BTC & Pro Engine
  scenario,
  setScenario,
  crisisOnsetYear,
  setCrisisOnsetYear,
  inflation,
  activeInflationRates,
  isScenarioDirty,
  hasSavedScenarioOverride,
  handleSaveScenarioEdits,
  openReturnsModal,
  btcScenario,
  setBtcScenario,
  rebalanceMode,
  setRebalanceMode,
  fxMode,
  setFxMode,
  isProEngineDirty,
}: {
  activeTab: ControlTab;
  setActiveTab: (tab: ControlTab) => void;
  isProMode: boolean;
  isLoggedIn: boolean;
  privacyMode: boolean;
  init: number;
  setInit: (v: number) => void;
  monthly: number;
  setMonthly: (v: number) => void;
  stepUp: number;
  setStepUp: (v: number) => void;
  isCapitalDirty: boolean;
  isCapitalCustomized: boolean;
  handleSaveCapital: () => void;
  handleResetCapital: () => void;
  capitalSaveNotice: string;
  milestones: SimulatorMilestoneConfig[];
  onAddMilestone: (m: Omit<SimulatorMilestoneConfig, "id">) => void;
  onRemoveMilestone: (id: string) => void;
  areMilestonesDirty: boolean;
  handleSaveProSettings: () => void;
  proSettingsNotice: string;
  allPresets: Preset[];
  editingPresetId: string;
  applyPreset: (p: Preset) => void;
  weights: WeightMap;
  setW: (key: AssetKey, val: string) => void;
  total: number;
  isValid: boolean;
  handleNormalize: () => void;
  effectiveCagr: number;
  isPresetDirty: boolean;
  editingPresetObj: Preset | null;
  handleSavePresetEdits: () => void;
  handleResetPresetOverride: (id: string) => void;
  handleDeleteCustomPreset: (id: string) => void;
  isCreatingPreset: boolean;
  setIsCreatingPreset: (v: boolean) => void;
  newPresetName: string;
  setNewPresetName: (v: string) => void;
  handleSaveAsNewPreset: () => void;
  presetSaveNotice: string;
  openAllWeightsModal: () => void;
  recommendedPresets: {
    bestReturn: Preset;
    bestReturnMetrics?: { cagr: string; maxDD: string };
    safest: Preset;
    safestMetrics?: { cagr: string; maxDD: string };
  } | null;
  scenario: ScenarioId;
  setScenario: (s: ScenarioId) => void;
  crisisOnsetYear: number;
  setCrisisOnsetYear: (y: number) => void;
  inflation: number;
  activeInflationRates: number[];
  isScenarioDirty: (s: ScenarioId) => boolean;
  hasSavedScenarioOverride: (s: ScenarioId) => boolean;
  handleSaveScenarioEdits: (s: ScenarioId) => void;
  openReturnsModal: (s: ScenarioId) => void;
  btcScenario: BtcScenarioId;
  setBtcScenario: (b: BtcScenarioId) => void;
  rebalanceMode: SimulatorRebalanceMode;
  setRebalanceMode: (m: SimulatorRebalanceMode) => void;
  fxMode: SimulatorFxMode;
  setFxMode: (m: SimulatorFxMode) => void;
  isProEngineDirty: boolean;
}) {
  const [presetCategory, setPresetCategory] = useState<"Semua" | PresetCategory>("Semua");
  const [presetSearch, setPresetSearch] = useState("");
  const [newEventYear, setNewEventYear] = useState(3);
  const [newEventAmount, setNewEventAmount] = useState(250);
  const [newEventLabel, setNewEventLabel] = useState("Bonus / Windfall");

  const sc = SCENARIOS[scenario];
  const assetGroups = useMemo(() => Array.from(new Set(ASSETS.map((a) => a.group))), []);

  const filteredPresets = useMemo(() => {
    return allPresets.filter((p) => {
      if (isProMode && presetCategory !== "Semua" && p.category !== presetCategory) return false;
      if (isProMode && presetSearch.trim()) {
        const q = presetSearch.toLowerCase();
        return p.label.toLowerCase().includes(q) || p.desc.toLowerCase().includes(q);
      }
      return true;
    });
  }, [allPresets, isProMode, presetCategory, presetSearch]);

  const tabs: Array<{ id: ControlTab; label: string; icon: React.ReactNode }> = [
    { id: "cashflow", label: isProMode ? "Modal & Kas" : "1. Modal", icon: <Coins className="h-3.5 w-3.5" /> },
    { id: "portfolio", label: isProMode ? "Portofolio" : "2. Portofolio", icon: <PieChart className="h-3.5 w-3.5" /> },
    { id: "macro", label: isProMode ? "Skenario" : "3. Skenario", icon: <Globe className="h-3.5 w-3.5" /> },
  ];

  const activeTabIdx = tabs.findIndex((t) => t.id === activeTab);

  return (
    <div className="space-y-4">
      {/* Centered Animated Segmented Control Tabs (Skenario on the far right) */}
      <div className="mx-auto w-full max-w-xl relative grid grid-cols-3 rounded-xl border border-white/10 bg-[#090b11] p-1">
        <div
          className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-lg bg-amber-500/15 border border-amber-400/40 shadow-[0_0_16px_-4px_rgba(251,191,36,0.35)] transition-transform duration-200 ease-out"
          style={{
            width: "calc((100% - 8px) / 3)",
            transform: `translateX(${activeTabIdx * 100}%)`,
          }}
        />
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative z-10 flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                isActive ? "text-amber-200" : "text-zinc-400 hover:text-white"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: MODAL & ARUS KAS */}
      {activeTab === "cashflow" && (
        <div className={`grid gap-4 items-start animate-in fade-in duration-200 ${isProMode ? "lg:grid-cols-2" : "max-w-2xl mx-auto"}`}>
          <Panel
            title="Modal & Tabungan Rutin"
            subtitle="Atur modal awal dan rencana menabung bulanan Anda"
            headerAction={
              <div className="flex items-center gap-1.5">
                {isCapitalCustomized && (
                  <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    Diedit
                  </span>
                )}
                {isLoggedIn && isCapitalDirty && (
                  <button
                    type="button"
                    onClick={handleSaveCapital}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30 transition cursor-pointer"
                  >
                    <Save className="h-3 w-3" />
                    Simpan
                  </button>
                )}
                {isCapitalCustomized && (
                  <button
                    type="button"
                    onClick={handleResetCapital}
                    className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs text-zinc-300 hover:bg-white/10 transition cursor-pointer"
                    title="Reset ke default (1000 jt, 7 jt, 5%)"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                )}
              </div>
            }
          >
            <div className="grid gap-4">
              <MillionInput label="Modal awal" value={init} onChange={setInit} suffix="jt" masked={privacyMode} />
              <MillionInput label="Tabungan / bulan" value={monthly} onChange={setMonthly} suffix="jt" masked={privacyMode} />
              <NumberInput
                label={<TermHint termKey="step_up">Kenaikan Tabungan / Tahun</TermHint>}
                badge={isProMode ? "Step-Up DCA" : undefined}
                value={stepUp}
                onChange={setStepUp}
                suffix="%"
                step="0.5"
                description="Estimasi kenaikan nominal tabungan tiap tahun mengikuti kenaikan gaji."
              />
              {capitalSaveNotice && (
                <p className="flex items-center gap-1.5 text-xs text-emerald-300">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span>{capitalSaveNotice}</span>
                </p>
              )}
            </div>
          </Panel>

          {/* What-If Cashflow Milestones (Pro Mode Only) */}
          {isProMode && (
            <Panel
              title="Kejadian Finansial (What-If Milestones)"
              subtitle="Tambahkan bonus, likuidasi, atau pengeluaran besar satu kali"
              headerAction={
                isLoggedIn && areMilestonesDirty ? (
                  <button
                    type="button"
                    onClick={handleSaveProSettings}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30 transition cursor-pointer"
                  >
                    <Save className="h-3 w-3" />
                    Simpan
                  </button>
                ) : undefined
              }
            >
              <div className="space-y-3">
                {milestones.length > 0 ? (
                  <div className="space-y-2">
                    {milestones.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex items-center gap-2 font-medium text-white">
                          <span className="rounded bg-amber-400/15 px-2 py-0.5 text-[11px] font-mono text-amber-300 shrink-0">
                            Thn {m.year}
                          </span>
                          <span className="truncate">{m.label}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-mono font-semibold ${
                              m.amount >= 0 ? "text-emerald-400" : "text-rose-400"
                            }`}
                          >
                            {privacyMode ? "Rp ****" : `${m.amount >= 0 ? "+" : ""}${m.amount} jt`}
                          </span>
                          <button
                            type="button"
                            onClick={() => onRemoveMilestone(m.id)}
                            className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-rose-300 transition cursor-pointer"
                            title="Hapus kejadian"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500 leading-relaxed">
                    Belum ada kejadian satu kali. Contoh: Dana masuk +500 jt di tahun ke-3 atau biaya pendidikan -200 jt di tahun ke-8.
                  </p>
                )}

                {milestones.length < 3 && (
                  <div className="rounded-lg border border-dashed border-white/15 bg-black/25 p-3 space-y-2.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="text-[11px] text-zinc-400 space-y-1">
                        <span>Tahun ke-</span>
                        <input
                          type="number"
                          min="1"
                          max="50"
                          value={newEventYear}
                          onChange={(e) => setNewEventYear(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                          className="w-full rounded-lg border border-white/10 bg-[#0a0c11] px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-amber-400"
                        />
                      </label>
                      <label className="text-[11px] text-zinc-400 space-y-1">
                        <span>Nominal (jt, +/-)</span>
                        {privacyMode ? (
                          <div className="rounded-lg border border-white/10 bg-[#0a0c11] px-2.5 py-1.5 text-xs font-mono text-zinc-400">
                            ****
                          </div>
                        ) : (
                          <input
                            type="number"
                            value={newEventAmount}
                            onChange={(e) => setNewEventAmount(Number(e.target.value || 0))}
                            className="w-full rounded-lg border border-white/10 bg-[#0a0c11] px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-amber-400"
                          />
                        )}
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newEventLabel}
                        onChange={(e) => setNewEventLabel(e.target.value)}
                        placeholder="Label kejadian..."
                        className="w-full rounded-lg border border-white/10 bg-[#0a0c11] px-3 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        disabled={!newEventLabel.trim() || newEventAmount === 0}
                        onClick={() => {
                          onAddMilestone({
                            year: newEventYear,
                            amount: newEventAmount,
                            label: newEventLabel.trim(),
                          });
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-40 transition cursor-pointer"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        Tambah
                      </button>
                    </div>
                  </div>
                )}

                {proSettingsNotice && (
                  <p className="flex items-center gap-1.5 text-xs text-emerald-300">
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>{proSettingsNotice}</span>
                  </p>
                )}
              </div>
            </Panel>
          )}
        </div>
      )}

      {/* TAB 2: PORTOFOLIO & PRESET */}
      {activeTab === "portfolio" && (
        <div className="space-y-4 animate-in fade-in duration-200">
          <Panel
            title="Preset & Komposisi Portofolio"
            subtitle={isProMode ? "Pilih preset terkurasi 2026 atau atur 18 kelas aset" : "Pilih strategi portofolio lalu sesuaikan persentase aset"}
            headerAction={
              isProMode ? (
                <button
                  type="button"
                  onClick={openAllWeightsModal}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Semua Aset
                </button>
              ) : undefined
            }
          >
            <div className="space-y-4">
              {/* Filter + Search (Pro Mode only) */}
              {isProMode && (
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      value={presetSearch}
                      onChange={(e) => setPresetSearch(e.target.value)}
                      placeholder="Cari preset (mis. Aegis, Dalio, Barbell, Growth)..."
                      className="w-full rounded-lg border border-white/10 bg-[#0a0c11] pl-8.5 pr-3 py-2 text-xs text-white placeholder:text-zinc-600 outline-none focus:border-amber-400"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(["Semua", "Aegis Core", "Macro Classics", "Thematic & Defensive", "Kustom Saya"] as const).map((cat) => {
                      if (cat === "Kustom Saya" && !allPresets.some((p) => p.isCustom)) return null;
                      const active = presetCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setPresetCategory(cat)}
                          className={`rounded-full px-3 py-1 text-[11px] font-semibold transition cursor-pointer ${
                            active
                              ? "bg-amber-400/20 text-amber-200 border border-amber-400/40"
                              : "bg-white/5 text-zinc-400 border border-white/5 hover:text-white"
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Preset Grid */}
              <div className="grid gap-2.5 sm:grid-cols-2">
                {filteredPresets.map((p) => {
                  const isSelected = editingPresetId === p.id;
                  const isBestReturn = recommendedPresets?.bestReturn.id === p.id;
                  const isSafest = recommendedPresets?.safest.id === p.id && !isBestReturn;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPreset(p)}
                      className={`rounded-xl border p-3 text-left transition-all relative group cursor-pointer ${
                        isSelected
                          ? "border-amber-400/60 bg-amber-400/10 text-white shadow-[0_0_16px_-6px_rgba(251,191,36,0.4)]"
                          : isBestReturn
                          ? "border-emerald-400/35 bg-emerald-500/[0.06] text-zinc-200 hover:border-emerald-400/60"
                          : "border-white/10 bg-white/[0.04] text-zinc-300 hover:border-amber-400/40 hover:bg-white/[0.06]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="h-2.5 w-2.5 flex-shrink-0 rounded-sm" style={{ background: p.color }} />
                          <span className="text-xs font-semibold text-white truncate">
                            {p.label.split(" - ")[0].trim()}
                          </span>
                        </div>
                        {isLoggedIn && p.isCustom && (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteCustomPreset(p.id);
                            }}
                            className="rounded p-1 text-zinc-500 hover:bg-rose-500/20 hover:text-rose-300 transition-colors cursor-pointer"
                            title="Hapus Preset Kustom"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </div>
                      {(isBestReturn || isSafest || p.isCustom || p.isCustomized) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1 pl-4">
                          {isBestReturn && (
                            <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                              ⭐ Terbaik
                            </span>
                          )}
                          {isSafest && (
                            <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                              🛡️ Stabil
                            </span>
                          )}
                          {p.isCustom && (
                            <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                              Kustom
                            </span>
                          )}
                          {!p.isCustom && p.isCustomized && (
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                              Diedit
                            </span>
                          )}
                        </div>
                      )}
                      <p className="mt-1.5 pl-4 text-[11px] text-zinc-400 leading-snug line-clamp-2">{p.desc}</p>
                    </button>
                  );
                })}
              </div>

              {/* Active Composition Editor (No inner scrollbar!) */}
              <div className="rounded-xl border border-white/10 bg-[#0a0c11]/90 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-white">Aset Aktif</span>
                    <span className="rounded-full bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-200">
                      CAGR {effectiveCagr.toFixed(1)}%/thn
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className="rounded-full px-2.5 py-0.5 text-xs font-mono font-bold"
                      style={{
                        background: isValid ? "rgba(52,211,153,0.12)" : "rgba(239,68,68,0.12)",
                        color: isValid ? "#34D399" : "#FCA5A5",
                      }}
                    >
                      Total: {Math.round(total * 10) / 10}%
                    </span>
                    {!isValid && total > 0 && (
                      <button
                        type="button"
                        onClick={handleNormalize}
                        className="rounded-lg border border-rose-400/30 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25 transition cursor-pointer"
                      >
                        Normalkan 100%
                      </button>
                    )}
                  </div>
                </div>

                {/* Stacked Bar */}
                <div className="flex h-2.5 overflow-hidden rounded-full bg-white/5">
                  {ASSETS.filter((a) => (weights[a.key] || 0) > 0).map((asset) => (
                    <div
                      key={asset.key}
                      className="h-full transition-all duration-300"
                      style={{
                        width: `${total === 0 ? 0 : ((weights[asset.key] || 0) / (total || 1)) * 100}%`,
                        background: asset.color,
                      }}
                      title={`${asset.label}: ${weights[asset.key]}%`}
                    />
                  ))}
                </div>

                {/* Active Asset Sliders - natural flow, zero inner scrollbar */}
                <div className="space-y-2.5">
                  {ASSETS.filter((a) => (weights[a.key] || 0) > 0).map((asset) => {
                    const val = weights[asset.key] || 0;
                    return (
                      <div key={asset.key} className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: asset.color }} />
                            <span className="text-xs font-semibold text-white truncate">{asset.label}</span>
                            <span className="text-[11px] text-zinc-500 hidden sm:inline">({asset.sublabel})</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              value={val}
                              onChange={(e) => setW(asset.key, e.target.value)}
                              className="w-14 rounded-md border border-white/10 bg-[#0a0c11] px-2 py-1 text-right text-xs font-mono text-white outline-none focus:border-amber-400"
                            />
                            <span className="text-xs text-zinc-400">%</span>
                            <button
                              type="button"
                              onClick={() => setW(asset.key, "0")}
                              className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-rose-300 transition cursor-pointer"
                              title={`Hapus ${asset.label}`}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={val}
                          onChange={(e) => setW(asset.key, e.target.value)}
                          className="w-full accent-amber-500 h-1.5 rounded-full bg-white/10 cursor-pointer"
                        />
                      </div>
                    );
                  })}
                  {ASSETS.every((a) => (weights[a.key] || 0) === 0) && (
                    <p className="text-xs text-zinc-500 py-2 text-center">Belum ada aset dipilih. Tambahkan aset di bawah.</p>
                  )}
                </div>

                {/* Add Asset Select */}
                {ASSETS.some((a) => (weights[a.key] || 0) === 0) && (
                  <select
                    value=""
                    onChange={(e) => {
                      const key = e.target.value;
                      if (!key) return;
                      const remaining = Math.max(5, Math.min(25, Math.round(100 - total)));
                      setW(key, String(remaining));
                    }}
                    className="w-full rounded-lg border border-dashed border-white/15 bg-white/[0.02] px-3 py-2.5 text-xs text-zinc-300 outline-none focus:border-amber-400 cursor-pointer"
                  >
                    <option value="">+ Tambah aset ke portofolio...</option>
                    {assetGroups.map((grp) => {
                      const available = ASSETS.filter((a) => a.group === grp && (weights[a.key] || 0) === 0);
                      if (available.length === 0) return null;
                      return (
                        <optgroup key={grp} label={grp} className="bg-zinc-900 text-zinc-200">
                          {available.map((a) => (
                            <option key={a.key} value={a.key}>
                              {a.label} ({a.sublabel})
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>
                )}

                {/* Save Preset Actions */}
                {isLoggedIn && (
                  <div className="border-t border-white/10 pt-3 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {editingPresetObj && isPresetDirty && (
                        <button
                          type="button"
                          onClick={handleSavePresetEdits}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 transition cursor-pointer"
                        >
                          <Save className="h-3.5 w-3.5" />
                          Simpan ke {editingPresetObj.label.split(" - ")[0].trim()}
                        </button>
                      )}
                      {editingPresetObj?.isCustomized && !editingPresetObj.isCustom && (
                        <button
                          type="button"
                          onClick={() => handleResetPresetOverride(editingPresetObj.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-white/10 transition cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reset Default
                        </button>
                      )}
                      {!isCreatingPreset && (
                        <button
                          type="button"
                          onClick={() => setIsCreatingPreset(true)}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-400/20 transition cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Simpan Preset Baru
                        </button>
                      )}
                    </div>

                    {isCreatingPreset && (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="Nama preset baru..."
                          value={newPresetName}
                          onChange={(e) => setNewPresetName(e.target.value)}
                          className="w-full rounded-lg border border-white/10 bg-[#0a0c11] px-3 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                        />
                        <button
                          type="button"
                          onClick={handleSaveAsNewPreset}
                          disabled={!newPresetName.trim()}
                          className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-40 transition cursor-pointer"
                        >
                          Simpan
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsCreatingPreset(false);
                            setNewPresetName("");
                          }}
                          className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-400 hover:text-white transition cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    )}

                    {presetSaveNotice && (
                      <p className="flex items-center gap-1.5 text-xs text-emerald-300">
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        <span>{presetSaveNotice}</span>
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 3: SKENARIO & MAKRO */}
      {activeTab === "macro" && (
        <div className="space-y-4 animate-in fade-in duration-200">
          <Panel
            title={isProMode ? "Skenario Ekonomi Makro (2026)" : "Kondisi Ekonomi"}
            subtitle={isProMode ? "Return dinamis tahunan sesuai rezim inflasi & suku bunga" : "Pilih perkiraan kondisi ekonomi ke depan"}
            headerAction={
              isProMode && isLoggedIn && isScenarioDirty(scenario) ? (
                <button
                  type="button"
                  onClick={() => handleSaveScenarioEdits(scenario)}
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30 transition cursor-pointer"
                >
                  <Save className="h-3 w-3" />
                  Simpan Skenario
                </button>
              ) : undefined
            }
          >
            <div className="space-y-3.5">
              {(["bullish", "neutral", "bearish", "crisis"] as const).map((grp) => {
                const groupScenarios = (Object.entries(SCENARIOS) as [ScenarioId, ScenarioMeta][]).filter(
                  ([, s]) => s.group === grp,
                );
                if (groupScenarios.length === 0) return null;
                const grpLabel: Record<string, string> = {
                  bullish: "🟢 Optimis",
                  neutral: "🔵 Baseline",
                  bearish: "🟡 Waspada",
                  crisis: "🔴 Krisis",
                };
                return (
                  <div key={grp}>
                    <div className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                      {grpLabel[grp]}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {groupScenarios.map(([id, s]) => {
                        const isSelected = scenario === id;
                        const isModified = hasSavedScenarioOverride(id) || isScenarioDirty(id);
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setScenario(id)}
                            className={`rounded-xl border p-3 text-left transition-all relative group cursor-pointer ${
                              isSelected
                                ? "border-amber-400/60 bg-amber-400/10 text-white"
                                : "border-white/10 bg-white/[0.04] text-zinc-300 hover:border-amber-400/40 hover:bg-white/[0.06]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <div className="flex items-center gap-2 font-semibold text-xs text-white min-w-0">
                                <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ background: s.color }} />
                                <span className="truncate">{s.label}</span>
                                {isModified && (
                                  <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-medium text-amber-300">
                                    Diedit
                                  </span>
                                )}
                              </div>
                              {isProMode && (
                                <span
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setScenario(id);
                                    openReturnsModal(id);
                                  }}
                                  className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                                  title="Edit Return & Inflasi Skenario"
                                >
                                  <Pencil className="h-3 w-3" />
                                </span>
                              )}
                            </div>
                            <p className="mt-1.5 pl-4 text-[11px] text-zinc-400 leading-snug line-clamp-2">
                              {s.desc.split(".")[0]}.
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {isProMode && scenario !== "normal" && (
                <div className="p-3 bg-black/40 border border-white/10 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Perkiraan Skenario Terjadi
                    </span>
                    <span className="text-xs text-amber-300 bg-amber-400/10 px-2 py-0.5 rounded font-mono font-bold border border-amber-400/20">
                      Tahun ke-{crisisOnsetYear}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min="1"
                      max="10"
                      value={crisisOnsetYear}
                      onChange={(e) => setCrisisOnsetYear(Number(e.target.value))}
                      className="w-full accent-amber-500 h-1.5 rounded-full bg-white/10 outline-none cursor-pointer"
                    />
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={crisisOnsetYear}
                      onChange={(e) => setCrisisOnsetYear(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                      className="w-12 rounded border border-white/10 bg-[#0a0c11] px-1 py-1 text-center text-xs font-mono text-white outline-none focus:border-amber-400"
                    />
                  </div>
                  <p className="text-[11px] text-zinc-500 italic">
                    * Sebelum tahun ke-{crisisOnsetYear}, aset mengikuti skenario Base 2026.
                  </p>
                </div>
              )}

              {/* Inflation bar (Pro Mode editable, Simple Mode clean summary) */}
              {isProMode ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                  <div className="flex flex-col">
                    <span className="text-[11px] font-medium text-zinc-400">Asumsi Inflasi ({sc.shortLabel})</span>
                    <span className="text-xs font-bold text-white mt-0.5">
                      {inflation.toFixed(1)}%/thn{" "}
                      <span className="text-[11px] text-zinc-500 font-normal">
                        (Thn 1: {activeInflationRates[0]}% → Thn 20: {activeInflationRates[19]}%)
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openReturnsModal(scenario)}
                    className="shrink-0 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-400/20 transition cursor-pointer"
                  >
                    Edit Return &amp; Inflasi ↗
                  </button>
                </div>
              ) : null}

              {/* Recommended Preset Hint */}
              {recommendedPresets && (
                <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/5 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <Star className="h-3.5 w-3.5 text-amber-400 fill-amber-400 shrink-0" />
                    <span>Rekomendasi Preset untuk {sc.shortLabel}</span>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-black/30 px-3 py-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                          <span className="h-2 w-2 rounded-sm shrink-0" style={{ background: recommendedPresets.bestReturn.color }} />
                          <span className="truncate">{recommendedPresets.bestReturn.label.split(" - ")[0].trim()}</span>
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                            Return Tertinggi
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          CAGR {recommendedPresets.bestReturnMetrics?.cagr}% · Max DD -{recommendedPresets.bestReturnMetrics?.maxDD}%
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => applyPreset(recommendedPresets.bestReturn)}
                        className="shrink-0 rounded-lg bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 transition cursor-pointer"
                      >
                        {editingPresetId === recommendedPresets.bestReturn.id ? "Aktif ✓" : "Terapkan"}
                      </button>
                    </div>

                    {recommendedPresets.safest.id !== recommendedPresets.bestReturn.id && (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-black/30 px-3 py-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                            <span className="h-2 w-2 rounded-sm shrink-0" style={{ background: recommendedPresets.safest.color }} />
                            <span className="truncate">{recommendedPresets.safest.label.split(" - ")[0].trim()}</span>
                            <span className="inline-flex items-center gap-0.5 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                              <ShieldCheck className="h-3 w-3" />
                              Stabil
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            Max DD -{recommendedPresets.safestMetrics?.maxDD}% · CAGR {recommendedPresets.safestMetrics?.cagr}%
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => applyPreset(recommendedPresets.safest)}
                          className="shrink-0 rounded-lg bg-sky-500/20 border border-sky-400/30 px-2.5 py-1 text-xs font-semibold text-sky-200 hover:bg-sky-500/30 transition cursor-pointer"
                        >
                          {editingPresetId === recommendedPresets.safest.id ? "Aktif ✓" : "Terapkan"}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </Panel>

          {/* Bitcoin Cycle Model */}
          <Panel
            title="Skenario Bitcoin"
            subtitle={isProMode ? "Kurva diminishing returns dengan estimasi CAGR 10 thn & risiko drawdown" : "Pilih ekspektasi performa Bitcoin ke depan"}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              {(Object.entries(BTC_SCENARIOS) as [BtcScenarioId, BtcScenarioMeta][]).map(([id, bs]) => {
                const isSelected = btcScenario === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setBtcScenario(id)}
                    className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      isSelected
                        ? "border-amber-400/60 bg-amber-400/10 text-white"
                        : "border-white/10 bg-white/[0.04] text-zinc-300 hover:border-amber-400/40 hover:bg-white/[0.06]"
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-xs text-white min-w-0">
                      <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ background: bs.color }} />
                      <span className="truncate">{bs.label}</span>
                    </div>
                    {isProMode && (
                      <div className="mt-1 pl-4 flex items-center gap-2 text-[10px] font-mono">
                        <span className="text-emerald-300">{bs.cagr10y}</span>
                        <span className="text-zinc-600">·</span>
                        <span className="text-rose-300">DD {bs.maxDdEst}</span>
                      </div>
                    )}
                    <p className="mt-1 pl-4 text-[11px] text-zinc-400 leading-snug line-clamp-2">{bs.desc}</p>
                  </button>
                );
              })}
            </div>
          </Panel>

          {/* Pro Lab: Rebalancing & FX Sensitivity */}
          {isProMode && (
            <Panel
              title="Rebalancing & Kurs USD/IDR (Pro)"
              subtitle="Kontrol disiplin alokasi dan sensitivitas nilai tukar Rupiah"
              headerAction={
                isLoggedIn && isProEngineDirty ? (
                  <button
                    type="button"
                    onClick={handleSaveProSettings}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30 transition cursor-pointer"
                  >
                    <Save className="h-3 w-3" />
                    Simpan
                  </button>
                ) : undefined
              }
            >
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                    <RefreshCw className="h-3.5 w-3.5 text-amber-400" />
                    <TermHint termKey="rebalancing">Strategi Rebalancing</TermHint>
                  </div>
                  <div className="grid gap-2">
                    {REBALANCE_MODES.map((rm) => {
                      const active = rebalanceMode === rm.id;
                      return (
                        <button
                          key={rm.id}
                          type="button"
                          onClick={() => setRebalanceMode(rm.id)}
                          className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                            active
                              ? "border-amber-400/60 bg-amber-400/10 text-white"
                              : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/25"
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs font-semibold text-white">
                            <span>{rm.label}</span>
                            {rm.id === "annual" && (
                              <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                                Default
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-zinc-400">{rm.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 border-t border-white/5 pt-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                    <TrendingUp className="h-3.5 w-3.5 text-sky-400" />
                    <TermHint termKey="fx_mode">Sensitivitas Kurs USD/IDR</TermHint>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {FX_MODES.map((fx) => {
                      const active = fxMode === fx.id;
                      return (
                        <button
                          key={fx.id}
                          type="button"
                          onClick={() => setFxMode(fx.id)}
                          className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                            active
                              ? "border-sky-400/60 bg-sky-400/10 text-white"
                              : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/25"
                          }`}
                        >
                          <div className="text-xs font-semibold text-white">{fx.shortLabel}</div>
                          <p className="mt-1 text-[11px] text-zinc-400 line-clamp-2">{fx.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-zinc-500 leading-relaxed">
                    <Layers className="inline h-3.5 w-3.5 mr-1 text-sky-400" />
                    Aset berdenominasi USD (VWRA, S&amp;P 500, BTC, Emas, US Treasury) otomatis mendapat penyesuaian nilai tukar ke Rupiah.
                  </p>
                </div>

                {proSettingsNotice && (
                  <p className="flex items-center gap-1.5 text-xs text-emerald-300">
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>{proSettingsNotice}</span>
                  </p>
                )}
              </div>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
