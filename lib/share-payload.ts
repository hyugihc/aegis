import { buildDssPayload } from "@/lib/dss";
import { breakdown, latestSnapshot, lineRows, type PortfolioData } from "@/lib/portfolio";

export type PublicShareBreakdownItem = {
  name: string;
  percentage: number;
  value?: number | null;
};

export type PublicShareHoldingItem = {
  asset: string;
  symbol: string;
  platform: string;
  category: string;
  percentage: number;
  value?: number | null;
};

export type PublicShareHistoryPoint = {
  date: string;
  totalValue?: number | null;
  indexedBase100: number;
};

export type PublicSharePayload = {
  token: string;
  ownerId: string;
  ownerName: string;
  label: string;
  active: boolean;
  hideValues: boolean;
  createdAt: string;
  expiresAt?: string;
  updatedAt: string;
  snapshotDate: string;
  holdingsCount: number;
  totalValue?: number | null;
  riskScore?: number | null;
  riskLabel?: string;
  categoryBreakdown: PublicShareBreakdownItem[];
  platformBreakdown: PublicShareBreakdownItem[];
  topHoldings: PublicShareHoldingItem[];
  historyPoints: PublicShareHistoryPoint[];
};

export function buildPublicSharePayload(
  data: PortfolioData,
  tokenMeta: {
    token: string;
    label: string;
    createdAt: string;
    expiresAt?: string;
    active: boolean;
    hideValues?: boolean;
  },
  ownerId: string,
): PublicSharePayload {
  const snapshot = latestSnapshot(data);
  const rows = lineRows(data, snapshot);
  const total = snapshot?.totalValue ?? rows.reduce((sum, r) => sum + r.value, 0);
  const dss = buildDssPayload(data, snapshot?.id);
  const hideValues = Boolean(tokenMeta.hideValues);

  const catBreakdown = breakdown(rows, "accountCategory").map((item) => ({
    name: item.name,
    percentage: total > 0 ? Number(((item.value / total) * 100).toFixed(1)) : 0,
    value: hideValues ? null : item.value,
  }));

  const platBreakdown = breakdown(rows, "platform").map((item) => ({
    name: item.name,
    percentage: total > 0 ? Number(((item.value / total) * 100).toFixed(1)) : 0,
    value: hideValues ? null : item.value,
  }));

  const topHoldings = rows.slice(0, 15).map((row) => ({
    asset: row.holding.asset,
    symbol: row.holding.assetSymbol,
    platform: row.holding.platform || "-",
    category: row.holding.accountCategory || "-",
    percentage: total > 0 ? Number(((row.value / total) * 100).toFixed(1)) : 0,
    value: hideValues ? null : row.value,
  }));

  const sortedSnapshots = [...data.snapshots]
    .filter((s) => s.totalValue > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-24);
  const baseValue = sortedSnapshots[0]?.totalValue || 1;
  const historyPoints: PublicShareHistoryPoint[] = sortedSnapshots.map((s) => ({
    date: s.date,
    totalValue: hideValues ? null : s.totalValue,
    indexedBase100: Number(((s.totalValue / baseValue) * 100).toFixed(1)),
  }));

  return {
    token: tokenMeta.token,
    ownerId,
    ownerName: data.profile.displayName || "Aegis Investor",
    label: tokenMeta.label || "Read-only portfolio",
    active: tokenMeta.active,
    hideValues,
    createdAt: tokenMeta.createdAt,
    ...(tokenMeta.expiresAt ? { expiresAt: tokenMeta.expiresAt } : {}),
    updatedAt: new Date().toISOString(),
    snapshotDate: snapshot?.date ?? "-",
    holdingsCount: rows.length,
    totalValue: hideValues ? null : total,
    riskScore: dss ? Number(dss.weightedRiskScore) : null,
    riskLabel: dss?.riskLabel,
    categoryBreakdown: catBreakdown,
    platformBreakdown: platBreakdown,
    topHoldings,
    historyPoints,
  };
}
