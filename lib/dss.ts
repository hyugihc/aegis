import {
  breakdown,
  holdingFieldByMasterKey,
  lineRows,
  previousSnapshot,
  type Holding,
  type HoldingSnapshot,
  type PortfolioData,
  type Snapshot,
} from "@/lib/portfolio";

export type DssCategory = {
  name: string;
  value: number;
  target: number;
  threshold: number;
  color: string;
};

export type DssAsset = HoldingSnapshot & {
  holding: Holding;
  previousValue: number | null;
  pnl: number | null;
  share: number;
  riskScore: number;
};

export type DssHealthFactor = {
  label: string;
  score: number;
  detail: string;
};

export type DssPayload = {
  snapshot: Snapshot;
  previous?: Snapshot;
  total: number;
  change: { value: number; percent: number | null } | null;
  weightedRiskScore: number;
  riskLabel: string;
  categories: DssCategory[];
  riskBreakdown: Array<{ name: string; value: number }>;
  platformBreakdown: Array<{ name: string; value: number }>;
  liquidityBreakdown: Array<{ name: string; value: number; share: number }>;
  assets: DssAsset[];
  warnings: Array<{ level: "high" | "medium"; title: string; detail: string }>;
  healthScore: number;
  healthGrade: "A+" | "A" | "B+" | "B" | "C" | "D";
  healthFactors: DssHealthFactor[];
  hhiIndex: number;
  diversificationScore: number;
  totalDrift: number;
  historicalTrend: Array<{ date: string; total: number; changePercent: number | null }>;
  topNewsAssets: Array<{ symbol: string; name: string; share: number }>;
};

const colors = ["#38bdf8", "#f59e0b", "#34d399", "#c084fc", "#fb7185", "#22d3ee", "#a3e635", "#f97316"];

const categoryHints = [
  { target: 55, threshold: 5, color: "#38bdf8", keywords: ["stock", "equity", "saham", "etf", "vwra", "iwda"] },
  { target: 15, threshold: 7, color: "#f59e0b", keywords: ["alternativ", "alternative", "crypto", "bitcoin", "btc", "speculative"] },
  { target: 15, threshold: 5, color: "#34d399", keywords: ["bond", "cash", "fixed income", "stable", "usd token", "obligasi"] },
  { target: 15, threshold: 5, color: "#c084fc", keywords: ["physical", "gold", "emas", "metal"] },
];

function normalize(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9\s]+/g, " ").replace(/\s+/g, " ");
}

function profileForCategory(name: string, index: number, count: number) {
  const normalized = normalize(name);
  const matched = categoryHints.find((hint) => hint.keywords.some((keyword) => normalized.includes(keyword)));
  if (matched) return matched;
  return {
    target: Math.round((100 / Math.max(1, count)) * 100) / 100,
    threshold: 5,
    color: colors[index % colors.length],
  };
}

export function riskScore(label: string) {
  switch (label.trim().toUpperCase()) {
    case "VERY LOW RISK":
    case "CASH":
      return 1;
    case "LOW RISK":
      return 2;
    case "MEDIUM RISK":
      return 3;
    case "HIGH RISK":
      return 4;
    case "VERY HIGH RISK":
      return 5;
    default:
      return 3;
  }
}

function riskLabel(score: number) {
  if (score >= 4.5) return "Very High";
  if (score >= 3.5) return "High";
  if (score >= 2.5) return "Medium";
  if (score >= 1.5) return "Low";
  return "Very Low";
}

function gradeFromScore(score: number): DssPayload["healthGrade"] {
  if (score >= 90) return "A+";
  if (score >= 82) return "A";
  if (score >= 74) return "B+";
  if (score >= 64) return "B";
  if (score >= 50) return "C";
  return "D";
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

const FIAT_NEWS_SKIP = new Set(["IDR", "RUPIAH", "CASH", "BANK", "DEPOSITO", "TABUNGAN"]);

export function buildDssPayload(data: PortfolioData, snapshotId?: string): DssPayload | null {
  const snapshot = snapshotId
    ? data.snapshots.find((item) => item.id === snapshotId)
    : data.snapshots.slice().sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!snapshot) return null;

  const previous = previousSnapshot(data, snapshot.date);
  const rows = lineRows(data, snapshot);
  const previousRows = previous ? lineRows(data, previous) : [];
  const previousByHolding = new Map(previousRows.map((row) => [row.holdingId, row.value]));
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  const rebalanceDimension = data.settings.dss?.rebalanceDimension || "accountCategories";
  const holdingField = (holdingFieldByMasterKey[rebalanceDimension] || rebalanceDimension) as keyof Holding;

  const categoryNames = Array.from(
    new Set(rows.map((row) => String(row.holding[holdingField] ?? "") || "Unassigned")),
  );
  const categoryTotals = breakdown(rows, holdingField as string);
  const weightedRiskTotal = rows.reduce((sum, row) => sum + row.value * riskScore(row.holding.riskFactor), 0);

  const categories = categoryNames.map((name, index) => {
    const defaultProfile = profileForCategory(name, index, categoryNames.length);
    return {
      name,
      value: categoryTotals.find((item) => item.name === name)?.value ?? 0,
      target: data.settings.dss.targetAllocations[name] ?? defaultProfile.target,
      threshold: data.settings.dss.rebalanceThresholds[name] ?? defaultProfile.threshold,
      color: defaultProfile.color,
    };
  });

  const assets = rows
    .map((row) => {
      const previousValue = previousByHolding.get(row.holdingId) ?? null;
      return {
        ...row,
        previousValue,
        pnl: previousValue === null ? null : row.value - previousValue,
        share: total > 0 ? (row.value / total) * 100 : 0,
        riskScore: riskScore(row.holding.riskFactor),
      };
    })
    .sort((a, b) => b.value - a.value);

  const platforms = breakdown(rows, "platform");
  const liquidityRaw = breakdown(rows, "liquidity");
  const liquidityBreakdown = liquidityRaw.map((item) => ({
    ...item,
    share: total > 0 ? (item.value / total) * 100 : 0,
  }));

  const warnings: DssPayload["warnings"] = [];
  const highRiskValue = assets.filter((asset) => asset.riskScore >= 4).reduce((sum, asset) => sum + asset.value, 0);
  const highRiskPct = total > 0 ? (highRiskValue / total) * 100 : 0;
  if (total > 0 && highRiskPct > data.settings.dss.riskWarningThreshold) {
    warnings.push({
      level: "high",
      title: "Eksposur risiko tinggi melewati threshold",
      detail: `${highRiskPct.toFixed(2)}% portofolio berada di aset HIGH/VERY HIGH RISK (batas ${data.settings.dss.riskWarningThreshold}%).`,
    });
  }
  platforms.forEach((platform) => {
    const share = total > 0 ? (platform.value / total) * 100 : 0;
    if (share >= 30) {
      warnings.push({
        level: "medium",
        title: `Konsentrasi platform ${platform.name || "Unassigned"} besar`,
        detail: `${platform.name || "Unassigned"} menampung ${share.toFixed(2)}% dari nilai snapshot.`,
      });
    }
  });

  const previousTotal = previous?.totalValue ?? null;
  const change =
    previousTotal === null
      ? null
      : {
          value: total - previousTotal,
          percent: previousTotal > 0 ? ((total - previousTotal) / previousTotal) * 100 : null,
        };
  const weightedRiskScore = total > 0 ? Math.round((weightedRiskTotal / total) * 100) / 100 : 0;

  // Drift & Health telemetry
  const totalDrift =
    categories.reduce((sum, c) => {
      const currentPct = total > 0 ? (c.value / total) * 100 : 0;
      return sum + Math.abs(currentPct - c.target);
    }, 0) / 2;

  const hardBreaches = categories.filter((c) => {
    const currentPct = total > 0 ? (c.value / total) * 100 : 0;
    return Math.abs(currentPct - c.target) > c.threshold;
  }).length;

  // Herfindahl-Hirschman Index across holdings (0..10000 -> normalized 0..100 diversification)
  const hhiIndex = Math.round(
    assets.reduce((sum, a) => sum + a.share * a.share, 0),
  );
  const diversificationScore =
    assets.length <= 1 ? 15 : clamp(Math.round(100 - (hhiIndex / 10000) * 100 * 1.35), 10, 100);

  const driftScore = clamp(Math.round(100 - totalDrift * 2.4 - hardBreaches * 6), 15, 100);
  const riskAlignmentScore = clamp(
    Math.round(100 - Math.max(0, highRiskPct - data.settings.dss.riskWarningThreshold) * 1.8),
    20,
    100,
  );
  const maxPlatformShare = platforms.reduce(
    (max, p) => Math.max(max, total > 0 ? (p.value / total) * 100 : 0),
    0,
  );
  const custodyScore = clamp(Math.round(100 - Math.max(0, maxPlatformShare - 30) * 1.5), 25, 100);
  const liquidShare = liquidityBreakdown
    .filter((l) => /high|instant|liquid|cash/i.test(l.name))
    .reduce((sum, l) => sum + l.share, 0);
  const liquidityScore = clamp(Math.round(55 + Math.min(45, liquidShare * 1.2)), 40, 100);

  const healthFactors: DssHealthFactor[] = [
    { label: "Target Accuracy", score: driftScore, detail: `Total drift ${totalDrift.toFixed(1)}%` },
    { label: "Diversifikasi", score: diversificationScore, detail: `HHI ${hhiIndex} · ${assets.length} aset` },
    { label: "Risk Alignment", score: riskAlignmentScore, detail: `High risk ${highRiskPct.toFixed(1)}%` },
    { label: "Custody Spread", score: custodyScore, detail: `Top platform ${maxPlatformShare.toFixed(1)}%` },
    { label: "Likuiditas", score: liquidityScore, detail: `Aset likuid ${liquidShare.toFixed(1)}%` },
  ];

  const healthScore = Math.round(
    driftScore * 0.3 +
      diversificationScore * 0.25 +
      riskAlignmentScore * 0.2 +
      custodyScore * 0.15 +
      liquidityScore * 0.1,
  );

  // Historical trend across snapshots up to selected date
  const sortedSnapshots = data.snapshots
    .slice()
    .filter((s) => s.date <= snapshot.date)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-24);
  const historicalTrend = sortedSnapshots.map((s, idx) => {
    const prev = idx > 0 ? sortedSnapshots[idx - 1].totalValue : null;
    return {
      date: s.date,
      total: s.totalValue,
      changePercent: prev && prev > 0 ? ((s.totalValue - prev) / prev) * 100 : null,
    };
  });

  // Top non-fiat-cash symbols for News Intelligence matching
  const seenNewsSym = new Set<string>();
  const topNewsAssets: DssPayload["topNewsAssets"] = [];
  for (const a of assets) {
    const rawSym = (a.holding.assetSymbol || a.holding.asset || "").trim().toUpperCase();
    const cleanSym = rawSym.replace(/\s+/g, "");
    if (!cleanSym || FIAT_NEWS_SKIP.has(cleanSym) || seenNewsSym.has(cleanSym)) continue;
    seenNewsSym.add(cleanSym);
    topNewsAssets.push({
      symbol: cleanSym,
      name: a.holding.asset,
      share: a.share,
    });
    if (topNewsAssets.length >= 6) break;
  }

  return {
    snapshot,
    previous,
    total,
    change,
    weightedRiskScore,
    riskLabel: riskLabel(weightedRiskScore),
    categories,
    riskBreakdown: breakdown(rows, "riskFactor"),
    platformBreakdown: platforms,
    liquidityBreakdown,
    assets,
    warnings,
    healthScore,
    healthGrade: gradeFromScore(healthScore),
    healthFactors,
    hhiIndex,
    diversificationScore,
    totalDrift,
    historicalTrend,
    topNewsAssets,
  };
}
