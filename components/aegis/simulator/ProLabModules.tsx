"use client";

import { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, Check, Flame, RotateCcw, Save, ShieldAlert, Table2 } from "lucide-react";
import { MillionInput, Panel, TermHint, type GlossaryKey } from "./SimulatorPrimitives";
import { ASSETS, BTC_SCENARIOS, SCENARIOS, type BtcScenarioId, type ScenarioId, type WeightMap } from "./simulator-data";
import {
  fmtCurrency,
  fmtJuta,
  getReturnsCagr,
  getScenarioReturns,
  realValue,
  type FireMilestoneStatus,
  type PortfolioHealthScore,
  type RetirementDrawdownPoint,
  type ScenarioSeriesRow,
  type StressTestResult,
} from "./simulator-engine";

const WITHDRAWAL_RATES = [4, 3.5, 3];

export function ProLabModules({
  isProMode,
  isLoggedIn,
  privacyMode,
  scenario,
  btcScenario,
  crisisOnsetYear,
  customInflation,
  weights,
  activeCustomReturns,
  customDynamicSeries51,
  yearsForBreakdown,
  // FIRE
  fireTarget,
  setFireTarget,
  withdrawalRate,
  setWithdrawalRate,
  fireNumber,
  fireProgress,
  fireGap,
  fireYear,
  fireNominalTarget,
  isFireDirty,
  isFireCustomized,
  handleSaveFire,
  handleResetFire,
  fireSaveNotice,
  fireMilestones,
  fireProbabilities,
  retirementDrawdown,
  // Health & Stress Tests
  healthScore,
  stressTests,
}: {
  isProMode: boolean;
  isLoggedIn: boolean;
  privacyMode: boolean;
  scenario: ScenarioId;
  btcScenario: BtcScenarioId;
  crisisOnsetYear: number;
  customInflation: number;
  weights: WeightMap;
  activeCustomReturns: Partial<WeightMap>;
  customDynamicSeries51: ScenarioSeriesRow[];
  yearsForBreakdown: number;
  fireTarget: number;
  setFireTarget: (v: number) => void;
  withdrawalRate: number;
  setWithdrawalRate: (v: number) => void;
  fireNumber: number;
  fireProgress: number;
  fireGap: number;
  fireYear: number | null;
  fireNominalTarget: number;
  isFireDirty: boolean;
  isFireCustomized: boolean;
  handleSaveFire: () => void;
  handleResetFire: () => void;
  fireSaveNotice: string;
  fireMilestones: FireMilestoneStatus[];
  fireProbabilities: Record<number, number>;
  retirementDrawdown: {
    points: RetirementDrawdownPoint[];
    baseSurvives: boolean;
    shockSurvives: boolean;
  };
  healthScore: PortfolioHealthScore;
  stressTests: StressTestResult[];
}) {
  const [labTab, setLabTab] = useState<"fire" | "health" | "breakdown">("fire");
  const [fireSubTab, setFireSubTab] = useState<"accumulation" | "retirement">("accumulation");

  const sc = SCENARIOS[scenario];
  const displayCurrency = (v: number) => (privacyMode ? "Rp ****" : fmtCurrency(v));
  const displayAxisJuta = (v: number) => (privacyMode ? "Rp ****" : `Rp ${fmtJuta(v)}`);

  const tabs: Array<{ id: "fire" | "health" | "breakdown"; label: string; icon: React.ReactNode }> = [
    { id: "fire", label: "FIRE & Pensiun", icon: <Flame className="h-3.5 w-3.5 text-violet-400" /> },
    ...(isProMode
      ? [{ id: "health" as const, label: "Health & Stress Test", icon: <Activity className="h-3.5 w-3.5 text-emerald-400" /> }]
      : []),
    { id: "breakdown", label: isProMode ? "Breakdown & Asumsi" : "Breakdown Aset", icon: <Table2 className="h-3.5 w-3.5 text-amber-400" /> },
  ];

  const effectiveLabTab = !isProMode && labTab === "health" ? "fire" : labTab;

  return (
    <div className="space-y-4">
      {/* Segmented Lab Switcher (Pro Mode shows 3 full tabs; Simple Mode shows FIRE directly + optional breakdown) */}
      {isProMode && (
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-white/10 bg-[#090b11] p-1">
          {tabs.map((tab) => {
            const active = effectiveLabTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLabTab(tab.id)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "bg-white/10 text-white border border-white/15"
                    : "text-zinc-400 hover:text-white border border-transparent"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 1. FIRE & RETIREMENT LAB */}
      {effectiveLabTab === "fire" && (
        <div className="rounded-xl border border-violet-400/20 bg-violet-500/5 p-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-white/5 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-300/90">
                  {isProMode ? "🔥 FIRE & Retirement Lab" : "🔥 Target Pensiun (FIRE)"}
                </p>
                {isFireCustomized && (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                    Diedit
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                {isProMode
                  ? "Ukur target pensiun Coast / Lean / Regular / Fat FIRE serta ketahanan dana saat masa penarikan."
                  : "Estimasi kapan portofolio Anda cukup untuk membiayai pengeluaran rutin saat pensiun."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isLoggedIn && isFireDirty && (
                <button
                  type="button"
                  onClick={handleSaveFire}
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/30 transition cursor-pointer"
                >
                  <Save className="h-3 w-3" />
                  Simpan FIRE
                </button>
              )}
              {isFireCustomized && (
                <button
                  type="button"
                  onClick={handleResetFire}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/10 transition cursor-pointer"
                  title="Reset FIRE ke default (20 jt, 4%)"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              )}
              <span className="rounded-full bg-violet-400/15 px-3 py-1 text-[11px] text-violet-200">
                {withdrawalRate}% SWR
              </span>
            </div>
          </div>

          {fireSaveNotice && (
            <p className="flex items-center gap-1.5 text-[11px] text-emerald-300">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{fireSaveNotice}</span>
            </p>
          )}

          {isProMode && (
            <div className="inline-flex rounded-lg border border-white/10 bg-black/30 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setFireSubTab("accumulation")}
                className={`rounded-md px-3 py-1 font-semibold transition cursor-pointer ${
                  fireSubTab === "accumulation" ? "bg-violet-500/25 text-violet-200" : "text-zinc-400 hover:text-white"
                }`}
              >
                Fase Akumulasi &amp; Milestones
              </button>
              <button
                type="button"
                onClick={() => setFireSubTab("retirement")}
                className={`rounded-md px-3 py-1 font-semibold transition cursor-pointer ${
                  fireSubTab === "retirement" ? "bg-violet-500/25 text-violet-200" : "text-zinc-400 hover:text-white"
                }`}
              >
                Simulasi Penarikan (30 Thn Pensiun)
              </button>
            </div>
          )}

          {(!isProMode || fireSubTab === "accumulation") && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <MillionInput
                  label="Target pengeluaran / bulan"
                  value={fireTarget}
                  onChange={setFireTarget}
                  suffix="jt"
                  description="Pengeluaran rutin saat pensiun (dalam nilai uang hari ini)."
                  masked={privacyMode}
                />
                <div className="space-y-2">
                  <p className="text-xs font-medium text-zinc-300">
                    <TermHint termKey="swr" align="left">Withdrawal Rule (SWR)</TermHint>
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {WITHDRAWAL_RATES.map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => setWithdrawalRate(rate)}
                        className={`rounded-lg border px-3 py-2.5 text-xs font-semibold transition cursor-pointer ${
                          withdrawalRate === rate
                            ? "border-violet-300/60 bg-violet-400/20 text-white"
                            : "border-white/10 bg-white/5 text-zinc-400 hover:border-violet-300/30 hover:text-white"
                        }`}
                      >
                        {rate}%
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-zinc-400">
                    {isProMode ? (
                      <>
                        Peluang sukses <TermHint termKey="monte_carlo">Monte Carlo</TermHint> (20 thn):{" "}
                        <strong className="text-violet-200">{fireProbabilities[20] ?? 0}%</strong>
                      </>
                    ) : (
                      "Aturan penarikan dana tahunan saat masa pensiun."
                    )}
                  </p>
                </div>
              </div>

              <div className="grid gap-3 grid-cols-3">
                <div className="rounded-lg border border-white/10 bg-[#0a0c11] p-3 text-center">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-500">FIRE Tercapai</p>
                  <p className="mt-1 text-sm font-semibold text-white">{fireYear !== null ? `Tahun ke-${fireYear}` : ">50 tahun"}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#0a0c11] p-3 text-center">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-500">Progress</p>
                  <p className="mt-1 text-sm font-semibold text-white">{fireProgress.toFixed(1)}%</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#0a0c11] p-3 text-center">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                    <TermHint termKey="fire_number" align="right">FIRE Number</TermHint>
                  </p>
                  <p className="mt-1 text-sm font-semibold text-amber-200">
                    {fireNumber > 0 ? displayCurrency(fireNumber) : "-"}
                  </p>
                </div>
              </div>

              {/* Overall Progress */}
              <div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/5">
                  <div
                    className="h-full bg-gradient-to-r from-violet-500 to-fuchsia-300 transition-all duration-500"
                    style={{ width: `${fireProgress}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-[10px] text-zinc-400">
                  <span>
                    Sisa kebutuhan:{" "}
                    <strong className="text-amber-200">{fireGap > 0 ? displayCurrency(fireGap) : "Tercapai"}</strong>
                  </span>
                  {fireYear !== null && (
                    <span className="text-sky-300">
                      Target nominal thn {fireYear}: {displayCurrency(fireNominalTarget)}
                    </span>
                  )}
                </div>
              </div>

              {/* Coast / Lean / Regular / Fat FIRE Milestones (Pro Mode) */}
              {isProMode && (
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {fireMilestones.map((ms) => {
                    const glossaryMap: Record<string, GlossaryKey> = {
                      coast: "coast_fire",
                      lean: "lean_fire",
                      regular: "regular_fire",
                      fat: "fat_fire",
                    };
                    const termKey = glossaryMap[ms.key];
                    return (
                      <div key={ms.key} className="rounded-lg border border-white/10 bg-[#0a0c11]/80 p-3 space-y-1.5">
                        <div className="flex items-center justify-between text-xs gap-1">
                          <span className="font-semibold text-white">
                            {termKey ? <TermHint termKey={termKey} align="left">{ms.label}</TermHint> : ms.label}
                          </span>
                          <span className="font-mono text-xs text-violet-300 shrink-0">
                            {ms.yearReached !== null ? `Thn ke-${ms.yearReached}` : ">50 thn"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-zinc-400">
                          <span>Target: {displayCurrency(ms.targetToday)}</span>
                          <span>{ms.progressPct.toFixed(0)}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                          <div
                            className="h-full bg-violet-400 transition-all duration-500"
                            style={{ width: `${ms.progressPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {isProMode && fireSubTab === "retirement" && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-white/10 bg-[#0a0c11] p-3">
                  <div className="text-[10px] uppercase text-zinc-500">Status 30 Thn Pensiun (Normal)</div>
                  <div
                    className={`mt-1 text-sm font-bold ${
                      retirementDrawdown.baseSurvives ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {retirementDrawdown.baseSurvives ? "✓ Dana Bertahan (>30 Tahun)" : "⚠ Dana Habis Sebelum 30 Thn"}
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#0a0c11] p-3">
                  <div className="text-[10px] uppercase text-zinc-500">
                    <TermHint termKey="sequence_risk">Uji Sequence-of-Returns Risk (-20%, -12% Awal)</TermHint>
                  </div>
                  <div
                    className={`mt-1 text-sm font-bold ${
                      retirementDrawdown.shockSurvives ? "text-emerald-400" : "text-amber-300"
                    }`}
                  >
                    {retirementDrawdown.shockSurvives ? "✓ Tahan Krisis Awal Pensiun" : "⚠ Perlu SWR Lebih Konservatif (3%)"}
                  </div>
                </div>
              </div>

              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={retirementDrawdown.points} margin={{ top: 5, right: 10, bottom: 5, left: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                    <XAxis dataKey="retireYear" stroke="#71717a" tick={{ fill: "#a1a1aa", fontSize: 10 }} />
                    <YAxis
                      stroke="#71717a"
                      tick={{ fill: "#a1a1aa", fontSize: 10 }}
                      width={74}
                      tickFormatter={(v) => displayAxisJuta(Number(v))}
                    />
                    <Tooltip
                      formatter={(val, name) => [displayCurrency(Number(val ?? 0)), String(name ?? "")]}
                      labelFormatter={(y) => `Tahun Pensiun ke-${y}`}
                      contentStyle={{
                        backgroundColor: "#090d16",
                        borderColor: "rgba(255,255,255,0.15)",
                        borderRadius: "0.75rem",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                    <Area
                      type="monotone"
                      dataKey="baseBalance"
                      name="Jalur Normal"
                      stroke="#34D399"
                      fill="#34D399"
                      fillOpacity={0.14}
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="sequenceShockBalance"
                      name="Shock Awal Pensiun (-20%, -12%)"
                      stroke="#FB7185"
                      fill="#FB7185"
                      fillOpacity={0.12}
                      strokeWidth={2}
                      strokeDasharray="4 4"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. HEALTH SCORE & HISTORICAL STRESS TEST (PRO LAB) */}
      {isProMode && effectiveLabTab === "health" && (
        <div className="space-y-4">
          <Panel
            title="Portfolio Health & Risk Score"
            subtitle="Evaluasi keseimbangan diversifikasi, perlindungan inflasi, dan ketahanan krisis"
            headerAction={
              <div className="flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-1.5">
                <span className="text-[10px] uppercase tracking-wider text-amber-200">Grade</span>
                <span className="text-lg font-extrabold text-amber-300">{healthScore.grade}</span>
                <span className="text-[11px] font-mono text-zinc-400">({healthScore.overall}/100)</span>
              </div>
            }
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { label: "Diversifikasi Aset", score: healthScore.diversification, color: "#60A5FA" },
                { label: "Proteksi Inflasi", score: healthScore.inflationHedge, color: "#FBBF24" },
                { label: "Ketahanan Krisis", score: healthScore.crisisResilience, color: "#34D399" },
                {
                  label: `Risk-Adjusted (Sharpe ~${healthScore.sharpeLike})`,
                  termKey: "sharpe" as GlossaryKey,
                  score: healthScore.riskAdjusted,
                  color: "#A855F7",
                },
              ].map((bar) => (
                <div key={bar.label} className="rounded-lg border border-white/10 bg-[#0a0c11] p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300 font-medium">
                      {"termKey" in bar && bar.termKey ? (
                        <TermHint termKey={bar.termKey} align="left">{bar.label}</TermHint>
                      ) : (
                        bar.label
                      )}
                    </span>
                    <span className="font-mono font-bold text-white">{bar.score}/100</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${bar.score}%`, background: bar.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            title={<TermHint termKey="stress_test" align="left">Uji Tahan Krisis Historis (Stress Test Replay)</TermHint>}
            subtitle="Simulasi dampak 3 tahun krisis nyata pada komposisi portofolio Anda saat ini"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {stressTests.map((st) => (
                <div key={st.id} className="rounded-xl border border-white/10 bg-[#0a0c11] p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" style={{ color: st.color }} />
                        <span>{st.name}</span>
                      </div>
                      <span className="text-[10px] font-mono text-zinc-500">{st.period}</span>
                    </div>
                    <span className="rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-mono font-bold text-rose-300">
                      DD -{st.maxDrawdownPct}%
                    </span>
                  </div>
                  <p className="text-[10px] text-zinc-400 leading-relaxed">{st.desc}</p>
                  <div className="flex items-center justify-between border-t border-white/5 pt-2 text-[10px]">
                    <span className="text-zinc-400">
                      Nilai akhir Thn 3:{" "}
                      <strong className={st.endValuePct >= 100 ? "text-emerald-300" : "text-amber-200"}>
                        {st.endValuePct.toFixed(1)}%
                      </strong>
                    </span>
                    <span className="text-sky-300 font-medium">{st.estimatedRecoveryYears}</span>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {/* 3. ASSET BREAKDOWN & ASSUMPTIONS TABLE */}
      {effectiveLabTab === "breakdown" && (
        <div className="space-y-4">
          <Panel title={`Breakdown per Aset — Tahun ke-${yearsForBreakdown} (${sc.shortLabel})`}>
            <div className="space-y-2">
              {ASSETS.filter((a) => (weights[a.key] || 0) > 0).map((asset) => {
                const alloc = weights[asset.key] || 0;
                const nominal = Number(customDynamicSeries51[yearsForBreakdown]?.[asset.key] ?? 0);
                const real = realValue(nominal, scenario, crisisOnsetYear, yearsForBreakdown, customInflation);
                const defaultCagr = getReturnsCagr(getScenarioReturns(scenario, asset.key, crisisOnsetYear, 20, btcScenario));
                const assetCagr =
                  activeCustomReturns[asset.key] !== undefined ? Number(activeCustomReturns[asset.key]) : defaultCagr;
                return (
                  <div key={asset.key} className="flex items-center gap-3 rounded-lg border border-white/10 bg-[#0a0c11] p-3">
                    <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ background: asset.color }} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-medium text-white truncate">{asset.label}</span>
                        {asset.key === "btc" && btcScenario !== "auto" && (
                          <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-400/10 text-amber-300 border border-amber-400/20">
                            {BTC_SCENARIOS[btcScenario].shortLabel}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-zinc-500">
                        Target {alloc}% · CAGR {assetCagr.toFixed(1)}%/thn
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <div className="text-xs font-semibold font-mono text-white">{displayCurrency(nominal)}</div>
                      <div className="text-[10px] font-mono text-sky-300">{displayCurrency(real)} riil</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>

          {isProMode && (
            <Panel title="Tabel Asumsi Return Tahunan (CAGR 20 Thn)">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[11px]" style={{ minWidth: 680 }}>
                  <thead>
                    <tr className="border-b border-white/10 text-[9px] uppercase tracking-wider text-zinc-500">
                      <th className="pb-2 text-left font-medium">Aset</th>
                      {(["normal", "goldilocks", "aiboom", "mild", "stagflasi", "oilshock", "dalio"] as ScenarioId[]).map((sid) => (
                        <th key={sid} className="pb-2 text-right font-semibold px-1.5" style={{ color: SCENARIOS[sid].color }}>
                          {SCENARIOS[sid].shortLabel}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ASSETS.map((asset) => (
                      <tr key={asset.key} className="border-t border-white/5 hover:bg-white/[0.02]">
                        <td className="py-1.5 pr-2 font-medium text-white">
                          <span className="inline-block h-1.5 w-1.5 rounded-full mr-1.5" style={{ background: asset.color }} />
                          {asset.label}
                        </td>
                        {(["normal", "goldilocks", "aiboom", "mild", "stagflasi", "oilshock", "dalio"] as ScenarioId[]).map((sid) => {
                          const cagr = getReturnsCagr(getScenarioReturns(sid, asset.key, crisisOnsetYear, 20, btcScenario));
                          return (
                            <td
                              key={sid}
                              className={`py-1.5 px-1.5 text-right font-mono ${
                                cagr < 0 ? "text-rose-400" : cagr >= 10 ? "text-emerald-300" : "text-zinc-300"
                              } ${scenario === sid ? "bg-white/[0.04] font-semibold" : ""}`}
                            >
                              {cagr.toFixed(1)}%
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
