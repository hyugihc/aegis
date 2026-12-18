"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  AlertTriangle,
  Box,
  Brain,
  Compass,
  Gauge,
  GitBranch,
  Layers,
  Newspaper,
  Orbit,
  PieChart as PieChartIcon,
  Radar,
  Scale,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { formInputClass, formSelectClass } from "@/components/aegis/constants";
import { AiQuantLab } from "@/components/aegis/dss/AiQuantLab";
import {
  D3AllocationSunburst,
  D3HealthGauge,
  D3PortfolioTreemap,
  D3RiskConstellation,
  D3TrajectoryChart,
  type CategoryRowMetric,
} from "@/components/aegis/dss/D3Charts";
import { DssConfigPanel } from "@/components/aegis/dss/DssConfigPanel";
import { D3CapitalFlow } from "@/components/aegis/dss/D3CapitalFlow";
import { MarketPulsePanel, type NewsFeedPayload } from "@/components/aegis/dss/MarketPulsePanel";
import { PortfolioSpatial3D } from "@/components/aegis/dss/PortfolioSpatial3D";
import { RebalanceStudio } from "@/components/aegis/dss/RebalanceStudio";
import { usePortfolioContext } from "@/context/portfolio-context";
import { buildDssPayload, type DssPayload } from "@/lib/dss";
import { firebaseAuth } from "@/lib/firebase";
import {
  holdingFieldByMasterKey,
  normalizeDssNewsSettings,
  type PortfolioData,
} from "@/lib/portfolio";

type DssTab = "command" | "rebalance" | "risk" | "news" | "ai" | "config";

const DSS_TABS: Array<{ id: DssTab; label: string; icon: typeof Compass }> = [
  { id: "command", label: "Command Deck", icon: Compass },
  { id: "rebalance", label: "Rebalance & DCA", icon: Scale },
  { id: "risk", label: "Risk & Topology", icon: Radar },
  { id: "news", label: "Market Pulse", icon: Newspaper },
  { id: "ai", label: "AI Quant Lab", icon: Brain },
  { id: "config", label: "DSS Config", icon: SlidersHorizontal },
];

function percent(value: number) {
  return `${Number(value || 0).toFixed(2)}%`;
}

function computeCategoryRows(payload: DssPayload): CategoryRowMetric[] {
  return payload.categories.map((category) => {
    const current = payload.total > 0 ? (category.value / payload.total) * 100 : 0;
    const gap = current - category.target;
    const targetValue = (payload.total * category.target) / 100;
    return {
      ...category,
      current,
      gap,
      targetValue,
      deltaValue: category.value - targetValue,
      hard: Math.abs(gap) > category.threshold,
    };
  });
}

export function DssPage({
  data,
  onChange,
}: {
  data: PortfolioData;
  onChange: (next: PortfolioData) => void;
}) {
  const {
    formatSensitiveCurrency,
    formatSensitiveCompactCurrency,
    theme,
    user,
  } = usePortfolioContext();
  const isLight = theme === "light";

  const [tab, setTab] = useState<DssTab>("command");
  const [snapshotId, setSnapshotId] = useState("");
  const [dcaBudget, setDcaBudget] = useState(5_000_000);
  const [allocationView, setAllocationView] = useState<"spatial3d" | "sunburst" | "treemap">("sunburst");
  const [topologyView, setTopologyView] = useState<"flow" | "constellation">("flow");
  const [assetQuery, setAssetQuery] = useState("");

  // Market Pulse state
  const [newsFeed, setNewsFeed] = useState<NewsFeedPayload | null>(null);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsError, setNewsError] = useState("");
  const [newsRefreshNonce, setNewsRefreshNonce] = useState(0);

  const payload = useMemo(() => buildDssPayload(data, snapshotId), [data, snapshotId]);
  const rows = useMemo(() => (payload ? computeCategoryRows(payload) : []), [payload]);

  const rebalanceDimension = data.settings.dss?.rebalanceDimension || "accountCategories";
  const rebalanceField = holdingFieldByMasterKey[rebalanceDimension] || rebalanceDimension;
  const newsSettings = useMemo(() => normalizeDssNewsSettings(data.settings.dss?.news), [data.settings.dss?.news]);
  const topNewsSymbolsKey = useMemo(
    () => (payload?.topNewsAssets ?? []).map((a) => a.symbol).join(","),
    [payload?.topNewsAssets],
  );
  const activeNewsProvidersKey = useMemo(
    () =>
      Object.entries(newsSettings.enabledProviders)
        .filter(([, enabled]) => enabled)
        .map(([id]) => id)
        .join(","),
    [newsSettings.enabledProviders],
  );
  const topicsKey = useMemo(() => newsSettings.customTopics.join(","), [newsSettings.customTopics]);

  const fetchNews = useCallback(
    async (forceRefresh = false) => {
      setNewsLoading(true);
      setNewsError("");
      try {
        const sp = new URLSearchParams();
        if (topNewsSymbolsKey) sp.set("assets", topNewsSymbolsKey);
        if (topicsKey) sp.set("topics", topicsKey);
        sp.set("region", newsSettings.region);
        sp.set("ttl", String(newsSettings.cacheTtlMinutes));
        sp.set("rss", newsSettings.enableRss ? "1" : "0");
        if (activeNewsProvidersKey) sp.set("providers", activeNewsProvidersKey);
        if (forceRefresh) sp.set("refresh", "1");

        const headers: Record<string, string> = {};
        if (activeNewsProvidersKey && user) {
          const token = await firebaseAuth.currentUser?.getIdToken().catch(() => null);
          if (token) headers.Authorization = `Bearer ${token}`;
        }

        const res = await fetch(`/api/dss/news?${sp.toString()}`, { headers });
        const json = (await res.json()) as NewsFeedPayload & { error?: string };
        if (!res.ok && json.error) {
          throw new Error(json.error);
        }
        setNewsFeed(json);
      } catch (err) {
        setNewsError(err instanceof Error ? err.message : "Gagal memuat Market Pulse.");
      } finally {
        setNewsLoading(false);
      }
    },
    [
      activeNewsProvidersKey,
      newsSettings.cacheTtlMinutes,
      newsSettings.enableRss,
      newsSettings.region,
      topNewsSymbolsKey,
      topicsKey,
      user,
    ],
  );

  useEffect(() => {
    if (!payload) return;
    const timer = window.setTimeout(() => {
      void fetchNews(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchNews, newsRefreshNonce, payload]);

  if (!payload) {
    return (
      <Card className="p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-400/10 text-amber-300">
          <Orbit size={24} />
        </div>
        <h2 className={`mt-4 text-xl font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
          Aegis Quant Command Center (DSS)
        </h2>
        <p className="mt-2 text-sm text-zinc-500">
          Buat atau import minimal satu snapshot portofolio untuk mengaktifkan telemetri DSS, grafik D3, &amp; Market Pulse.
        </p>
      </Card>
    );
  }

  const hardCount = rows.filter((row) => row.hard).length;
  const filteredAssets = payload.assets.filter((asset) => {
    const text = `${asset.holding.asset} ${asset.holding.assetSymbol} ${asset.holding.platform} ${asset.holding.accountCategory} ${asset.holding.riskFactor}`.toLowerCase();
    return text.includes(assetQuery.toLowerCase());
  });

  function autoNormalizeTargets() {
    if (rows.length === 0) return;
    const sum = rows.reduce((s, r) => s + Math.max(0, r.target), 0);
    const nextTargets: Record<string, number> = { ...data.settings.dss.targetAllocations };

    if (sum <= 0) {
      const equal = Math.round((100 / rows.length) * 100) / 100;
      rows.forEach((r, idx) => {
        nextTargets[r.name] =
          idx === rows.length - 1
            ? Math.round((100 - equal * (rows.length - 1)) * 100) / 100
            : equal;
      });
    } else {
      let running = 0;
      rows.forEach((r, idx) => {
        if (idx === rows.length - 1) {
          nextTargets[r.name] = Math.max(0, Math.round((100 - running) * 100) / 100);
        } else {
          const scaled = Math.round(((Math.max(0, r.target) / sum) * 100) * 100) / 100;
          nextTargets[r.name] = scaled;
          running += scaled;
        }
      });
    }

    onChange({
      ...data,
      settings: {
        ...data.settings,
        dss: {
          ...data.settings.dss,
          targetAllocations: nextTargets,
        },
      },
    });
  }

  return (
    <div className="space-y-5">
      {/* Futuristic Command Hero Header */}
      <Card className="relative overflow-hidden p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-amber-500/12 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-48 w-72 rounded-full bg-sky-500/10 blur-3xl" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/75 to-transparent" />

        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/35 bg-gradient-to-br from-amber-500/25 via-orange-500/15 to-sky-500/10 text-amber-300 shadow-[0_0_28px_-10px_rgba(245,158,11,0.85)]">
              <Orbit size={22} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.24em] text-amber-400">
                  Aegis Quant Command
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  D3 Telemetry Active
                </span>
              </div>
              <h2 className={`mt-0.5 text-2xl font-bold tracking-tight ${isLight ? "text-stone-900" : "text-white"}`}>
                Decision Support System
              </h2>
              <p className={`mt-1 text-xs ${isLight ? "text-stone-600" : "text-zinc-400"}`}>
                Analitik D3.js real-time, Rebalance &amp; DCA Studio, Topologi Risiko, Market Pulse RSS/API, &amp; AI Quant Lab.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <select
              aria-label="Pilih Snapshot DSS"
              value={payload.snapshot.id}
              onChange={(event) => setSnapshotId(event.target.value)}
              className={`${formSelectClass} mt-0 max-w-xs text-xs font-medium`}
            >
              {data.snapshots
                .slice()
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((snapshot) => (
                  <option key={snapshot.id} value={snapshot.id}>
                    {snapshot.date} — {formatSensitiveCompactCurrency(snapshot.totalValue)}
                  </option>
                ))}
            </select>
          </div>
        </div>
      </Card>

      {/* 4 Futuristic Telemetry KPI Cards */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
          <Card className="flex items-center justify-between gap-3 p-4">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                <Activity size={14} className="text-emerald-400" /> Portfolio Health
              </div>
              <p className={`mt-2 text-lg font-bold ${isLight ? "text-stone-900" : "text-white"}`}>
                Grade {payload.healthGrade}
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">
                Diversifikasi {payload.diversificationScore}/100 · HHI {payload.hhiIndex}
              </p>
            </div>
            <D3HealthGauge score={payload.healthScore} grade={payload.healthGrade} isLight={isLight} size={84} />
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, delay: 0.04 }}>
          <Card className="h-full p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
              <Layers size={14} className="text-amber-400" /> Snapshot Valuation
            </div>
            <p className={`mt-3 text-xl font-bold ${isLight ? "text-stone-900" : "text-white"}`}>
              {formatSensitiveCurrency(payload.total)}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-xs">
              {payload.change ? (
                <>
                  {payload.change.value >= 0 ? (
                    <TrendingUp size={13} className="text-emerald-400" />
                  ) : (
                    <TrendingDown size={13} className="text-rose-400" />
                  )}
                  <span className={payload.change.value >= 0 ? "text-emerald-400" : "text-rose-400"}>
                    {payload.change.value >= 0 ? "+" : ""}
                    {formatSensitiveCompactCurrency(payload.change.value)}
                    {payload.change.percent !== null ? ` (${payload.change.percent.toFixed(2)}%)` : ""}
                  </span>
                </>
              ) : (
                <span className="text-zinc-500">{payload.assets.length} aset aktif pada {payload.snapshot.date}</span>
              )}
            </p>
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, delay: 0.08 }}>
          <Card className="h-full p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
              <Gauge size={14} className="text-sky-400" /> Weighted Risk
            </div>
            <p className={`mt-3 text-xl font-bold ${isLight ? "text-stone-900" : "text-white"}`}>
              {payload.weightedRiskScore}/5{" "}
              <span className="text-sm font-medium text-amber-400">({payload.riskLabel})</span>
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              {payload.warnings.length > 0
                ? `${payload.warnings.length} alert aktif · cek Risk & Topology`
                : "Tidak ada pelanggaran risiko kritis"}
            </p>
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, delay: 0.12 }}>
          <Card className="h-full p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
              <Target size={14} className="text-rose-400" /> Rebalance Pulse
            </div>
            <p className={`mt-3 text-xl font-bold ${isLight ? "text-stone-900" : "text-white"}`}>
              {hardCount} Bucket{" "}
              <span className="text-sm font-medium text-zinc-400">· Drift {payload.totalDrift.toFixed(1)}%</span>
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              {hardCount > 0 ? "Melewati threshold toleransi · siap DCA/Rebalance" : "Semua bucket berada dalam zona aman"}
            </p>
          </Card>
        </motion.div>
      </div>

      {/* Motion Animated Command Module Switcher */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-white/10 bg-black/20 p-1.5">
        {DSS_TABS.map((item) => {
          const Icon = item.icon;
          const isActive = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                isActive
                  ? isLight
                    ? "text-amber-900"
                    : "text-amber-100"
                  : isLight
                    ? "text-stone-600 hover:text-stone-900"
                    : "text-zinc-400 hover:text-white"
              }`}
            >
              {isActive ? (
                <motion.span
                  layoutId="dss-nav-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className={`absolute inset-0 rounded-xl border ${
                    isLight
                      ? "border-amber-500/40 bg-amber-400/20"
                      : "border-amber-400/40 bg-amber-400/15 shadow-[0_0_20px_-10px_rgba(245,158,11,0.85)]"
                  }`}
                />
              ) : null}
              <Icon size={14} className={`relative z-10 ${isActive ? "text-amber-400" : ""}`} />
              <span className="relative z-10">{item.label}</span>
              {item.id === "news" && newsFeed?.articles?.length ? (
                <span className="relative z-10 rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-mono text-amber-300">
                  {newsFeed.articles.length}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Active Module Viewport */}
      <AnimatePresence mode="wait">
        {tab === "command" ? (
          <motion.div
            key="command"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }}
            className="space-y-5"
          >
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
              {/* Allocation Constellation / Treemap */}
              <Card className="p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className={`flex items-center gap-2 font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
                      {allocationView === "spatial3d" ? (
                        <Box size={16} className="text-amber-400" />
                      ) : (
                        <PieChartIcon size={16} className="text-amber-400" />
                      )}
                      {allocationView === "spatial3d"
                        ? "3D Spatial Portfolio Map (WebGL)"
                        : "Portfolio Constellation"}
                    </h3>
                    <p className={`text-xs ${isLight ? "text-stone-500" : "text-zinc-400"}`}>
                      {allocationView === "spatial3d"
                        ? "Peta menara 3D interaktif · drag untuk orbit, klik menara untuk target lock."
                        : "Hover segmen untuk inspeksi bobot kategori & aset penyusunnya."}
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl border border-white/10 bg-black/25 p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setAllocationView("sunburst")}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                        allocationView === "sunburst"
                          ? "bg-amber-400/20 text-amber-300"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      Sunburst
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllocationView("spatial3d")}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                        allocationView === "spatial3d"
                          ? "bg-amber-400/20 text-amber-300"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      3D Map
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllocationView("treemap")}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                        allocationView === "treemap"
                          ? "bg-amber-400/20 text-amber-300"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      Treemap
                    </button>
                  </div>
                </div>

                {allocationView === "spatial3d" ? (
                  <PortfolioSpatial3D
                    assets={payload.assets}
                    categories={rows}
                    rebalanceField={rebalanceField}
                    formatValue={formatSensitiveCurrency}
                    formatCompactValue={formatSensitiveCompactCurrency}
                    isLight={isLight}
                  />
                ) : allocationView === "sunburst" ? (
                  <D3AllocationSunburst
                    categories={rows}
                    assets={payload.assets}
                    total={payload.total}
                    rebalanceField={rebalanceField}
                    formatValue={formatSensitiveCurrency}
                    isLight={isLight}
                  />
                ) : (
                  <D3PortfolioTreemap
                    assets={payload.assets}
                    categories={rows}
                    rebalanceField={rebalanceField}
                    formatValue={formatSensitiveCurrency}
                    isLight={isLight}
                  />
                )}
              </Card>

              {/* Right column: Trajectory + Health Telemetry Breakdown */}
              <div className="space-y-5">
                <Card className="p-5">
                  <h3 className={`mb-2 flex items-center gap-2 font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
                    <TrendingUp size={16} className="text-amber-400" /> Trajektori Nilai Portofolio
                  </h3>
                  <D3TrajectoryChart
                    points={payload.historicalTrend}
                    formatValue={formatSensitiveCurrency}
                    isLight={isLight}
                  />
                </Card>

                <Card className="p-5">
                  <div className="flex items-center justify-between">
                    <h3 className={`flex items-center gap-2 font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
                      <Sparkles size={16} className="text-emerald-400" /> Health Telemetry Factors
                    </h3>
                    <button
                      type="button"
                      onClick={() => setTab("rebalance")}
                      className="text-xs font-semibold text-amber-400 hover:underline cursor-pointer"
                    >
                      Buka Rebalance Studio →
                    </button>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    {payload.healthFactors.map((f) => (
                      <div key={f.label} className="text-xs">
                        <div className="flex items-center justify-between">
                          <span className={isLight ? "font-medium text-stone-800" : "font-medium text-zinc-200"}>
                            {f.label}
                          </span>
                          <span className="text-zinc-400">
                            {f.detail} · <strong className="text-amber-400">{f.score}/100</strong>
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${f.score}%`,
                              backgroundColor:
                                f.score >= 80 ? "#34d399" : f.score >= 60 ? "#f59e0b" : "#fb7185",
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            </div>

            {/* Compact Market Pulse Preview on Command Deck */}
            <MarketPulsePanel
              feed={newsFeed}
              loading={newsLoading}
              error={newsError}
              ownedAssets={payload.topNewsAssets}
              onRefresh={() => void fetchNews(true)}
              onOpenSettings={() => setTab("config")}
              onOpenFullTab={() => setTab("news")}
              compact
              isLight={isLight}
            />
          </motion.div>
        ) : null}

        {tab === "rebalance" ? (
          <RebalanceStudio
            key="rebalance"
            data={data}
            rows={rows}
            total={payload.total}
            dcaBudget={dcaBudget}
            onChangeDcaBudget={setDcaBudget}
            onChangePortfolio={onChange}
            onAutoNormalizeTargets={autoNormalizeTargets}
            formatValue={formatSensitiveCurrency}
            formatCompactValue={formatSensitiveCompactCurrency}
            isLight={isLight}
          />
        ) : null}

        {tab === "risk" ? (
          <motion.div
            key="risk"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }}
            className="space-y-5"
          >
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
              <Card className="p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className={`flex items-center gap-2 font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
                      {topologyView === "flow" ? (
                        <GitBranch size={16} className="text-amber-400" />
                      ) : (
                        <Radar size={16} className="text-amber-400" />
                      )}
                      {topologyView === "flow"
                        ? "Aliran Modal (Platform → Kategori → Risiko)"
                        : "Risk & Concentration Constellation"}
                    </h3>
                    <p className={`text-xs ${isLight ? "text-stone-500" : "text-zinc-400"}`}>
                      {topologyView === "flow"
                        ? "Diagram Sankey D3 menelusuri eksposur dari platform kustodi ke tingkat risiko."
                        : "Ukuran gelembung = bobot portofolio · Posisi horizontal = Tier Risiko · Klik gelembung untuk filter tabel."}
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl border border-white/10 bg-black/25 p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setTopologyView("flow")}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                        topologyView === "flow"
                          ? "bg-amber-400/20 text-amber-300"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      Capital Flow
                    </button>
                    <button
                      type="button"
                      onClick={() => setTopologyView("constellation")}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                        topologyView === "constellation"
                          ? "bg-amber-400/20 text-amber-300"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      Risk Bubbles
                    </button>
                  </div>
                </div>
                {topologyView === "flow" ? (
                  <D3CapitalFlow
                    assets={payload.assets}
                    categories={rows}
                    total={payload.total}
                    rebalanceField={rebalanceField}
                    formatValue={formatSensitiveCurrency}
                    isLight={isLight}
                  />
                ) : (
                  <D3RiskConstellation
                    assets={payload.assets}
                    formatValue={formatSensitiveCurrency}
                    isLight={isLight}
                    onSelectAsset={(sym) => setAssetQuery(sym)}
                  />
                )}
              </Card>

              <div className="space-y-5">
                <Card className="p-5">
                  <h3 className={`flex items-center gap-2 font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
                    <ShieldAlert size={16} className="text-amber-400" /> Risk Guardian Warnings
                  </h3>
                  <div className="mt-3 space-y-2.5">
                    {payload.warnings.length === 0 ? (
                      <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
                        Tidak ada peringatan risiko kritis atau konsentrasi platform berlebih pada snapshot ini.
                      </div>
                    ) : (
                      payload.warnings.map((w, idx) => (
                        <div
                          key={`${w.title}-${idx}`}
                          className={`rounded-xl border p-3.5 text-xs ${
                            w.level === "high"
                              ? "border-rose-400/30 bg-rose-500/10 text-rose-200"
                              : "border-amber-400/30 bg-amber-500/10 text-amber-100"
                          }`}
                        >
                          <p className="font-semibold flex items-center gap-1.5">
                            <AlertTriangle size={13} /> {w.title}
                          </p>
                          <p className="mt-1 opacity-85">{w.detail}</p>
                        </div>
                      ))
                    )}
                  </div>
                </Card>

                <Card className="p-5">
                  <h3 className={`font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
                    Liquidity &amp; Platform Exposure
                  </h3>
                  <div className="mt-3 space-y-2.5 text-xs">
                    {payload.platformBreakdown.slice(0, 5).map((p, idx) => {
                      const share = payload.total > 0 ? (p.value / payload.total) * 100 : 0;
                      return (
                        <div key={`${p.name}-${idx}`}>
                          <div className="flex justify-between">
                            <span className={isLight ? "text-stone-800" : "text-zinc-200"}>{p.name || "Unassigned"}</span>
                            <span className="font-mono text-zinc-400">
                              {formatSensitiveCompactCurrency(p.value)} ({share.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-sky-400"
                              style={{ width: `${Math.min(100, share)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              </div>
            </div>

            {/* Searchable Snapshot Asset Ledger */}
            <Card className="overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-white/10 p-5 sm:flex-row sm:items-center sm:justify-between">
                <h3 className={`flex items-center gap-2 font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
                  <Sparkles size={16} className="text-amber-400" /> Snapshot Asset Ledger ({filteredAssets.length})
                </h3>
                <div className="flex items-center gap-2">
                  {assetQuery ? (
                    <button
                      type="button"
                      onClick={() => setAssetQuery("")}
                      className="ghost-button py-1.5 px-2.5 text-xs"
                    >
                      Reset Filter
                    </button>
                  ) : null}
                  <label className="relative max-w-xs">
                    <Search className="absolute left-3 top-2.5 text-zinc-500" size={14} />
                    <input
                      value={assetQuery}
                      onChange={(event) => setAssetQuery(event.target.value)}
                      className={`${formInputClass} mt-0 py-1.5 pl-8 text-xs`}
                      placeholder="Cari aset, ticker, platform..."
                    />
                  </label>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="border-b border-white/10 text-xs uppercase text-zinc-500">
                    <tr>
                      <th className="px-5 py-3 text-left">Asset</th>
                      <th className="px-3 py-3 text-left">Platform</th>
                      <th className="px-3 py-3 text-left">Risk</th>
                      <th className="px-3 py-3 text-right">Value</th>
                      <th className="px-3 py-3 text-right">Share</th>
                      <th className="px-5 py-3 text-right">P/L vs Prev</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {filteredAssets.map((asset, idx) => (
                      <tr key={`${asset.holdingId}-${idx}`} className="hover:bg-white/[0.02]">
                        <td className={`px-5 py-3 font-medium ${isLight ? "text-stone-900" : "text-white"}`}>
                          {asset.holding.asset}
                          {asset.holding.assetSymbol ? (
                            <span className="ml-2 text-xs text-zinc-500">{asset.holding.assetSymbol}</span>
                          ) : null}
                        </td>
                        <td className="px-3 py-3 text-xs text-zinc-400">{asset.holding.platform || "-"}</td>
                        <td className="px-3 py-3 text-xs text-zinc-400">{asset.holding.riskFactor || "-"}</td>
                        <td className="px-3 py-3 text-right font-mono text-xs text-amber-400">
                          {formatSensitiveCurrency(asset.value)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-xs">{percent(asset.share)}</td>
                        <td
                          className={`px-5 py-3 text-right font-mono text-xs ${
                            asset.pnl === null
                              ? "text-zinc-500"
                              : asset.pnl >= 0
                                ? "text-emerald-400"
                                : "text-rose-400"
                          }`}
                        >
                          {asset.pnl === null
                            ? "-"
                            : `${asset.pnl >= 0 ? "+" : ""}${formatSensitiveCurrency(asset.pnl)}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </motion.div>
        ) : null}

        {tab === "news" ? (
          <motion.div
            key="news"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }}
          >
            <MarketPulsePanel
              feed={newsFeed}
              loading={newsLoading}
              error={newsError}
              ownedAssets={payload.topNewsAssets}
              onRefresh={() => void fetchNews(true)}
              onOpenSettings={() => setTab("config")}
              isLight={isLight}
            />
          </motion.div>
        ) : null}

        {tab === "ai" ? (
          <AiQuantLab
            key="ai"
            data={data}
            payload={payload}
            rows={rows}
            newsArticles={newsFeed?.articles ?? []}
            formatValue={formatSensitiveCurrency}
            isLight={isLight}
          />
        ) : null}

        {tab === "config" ? (
          <DssConfigPanel
            key="config"
            data={data}
            rows={rows}
            onChangePortfolio={onChange}
            onAutoNormalizeTargets={autoNormalizeTargets}
            onNewsConfigSaved={() => setNewsRefreshNonce((n) => n + 1)}
            isLight={isLight}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}
