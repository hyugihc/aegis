import type { SimulatorFxMode, SimulatorRebalanceMode } from "@/lib/portfolio";

export type ScenarioId =
  | "normal"
  | "goldilocks"
  | "aiboom"
  | "mild"
  | "stagflasi"
  | "oilshock"
  | "dalio";

export type BtcScenarioId = "auto" | "base" | "bull" | "bear";

export type AssetKey = string;

export type WeightMap = Record<string, number>;

export type PresetCategory = "Aegis Core" | "Macro Classics" | "Thematic & Defensive" | "Kustom Saya";

export type Preset = {
  id: string;
  label: string;
  desc: string;
  color: string;
  category: PresetCategory;
  weights: Partial<WeightMap>;
  isCustom?: boolean;
  isCustomized?: boolean;
};

export type AssetMeta = {
  key: AssetKey;
  label: string;
  sublabel: string;
  color: string;
  group: string;
  note: string;
  annualVolatility: number;
  isUsdDenominated: boolean;
  inflationHedgeWeight: number;
  corrGroup: "equity" | "tech" | "gold" | "crypto" | "bond_long" | "bond_short" | "commodity" | "cash";
  returns: Partial<Record<ScenarioId, string>>;
};

export type ScenarioMeta = {
  label: string;
  shortLabel: string;
  color: string;
  source: string;
  group: "bullish" | "neutral" | "bearish" | "crisis";
  desc: string;
  assumptions: {
    inflationRange: string;
    inflationDefault: number;
    gdpGrowthUS: string;
    fedRate: string;
    dollarTrend: string;
    yield10Y: string;
    oilPrice: string;
    keyRisk: string;
    keyOpportunity: string;
  };
};

export type BtcScenarioMeta = {
  label: string;
  shortLabel: string;
  desc: string;
  color: string;
  group: "auto" | "csv";
  cagr10y: string;
  maxDdEst: string;
};

export type HistoricalStressTestMeta = {
  id: string;
  name: string;
  period: string;
  desc: string;
  color: string;
  // Yearly return (%) for 3-year crisis + initial recovery window
  yearlyReturns: Record<string, number[]>;
};

// ══════════════════════════════════════════════════════════════════════════════
// 20-YEAR DYNAMIC YEARLY RETURN TABLES (% per year) - LATE 2026 REALISTIC MODEL
// ══════════════════════════════════════════════════════════════════════════════
export const R: Record<ScenarioId, Record<string, number[]>> = {
  // 1. SOFT LANDING / BASE CASE (NORMAL 2026)
  // Inflasi: 2.3-2.8% | Fed Rate: 3.25-4.0% | Pertumbuhan moderat, utang fiskal tetap jadi latar belakang
  normal: {
    sp500: [9.5, 9.5, 9.0, 9.0, 9.0, 9.0, 9.0, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5],
    qqq: [12.0, 11.5, 11.0, 10.5, 10.0, 10.0, 10.0, 9.5, 9.5, 9.5, 9.5, 9.0, 9.0, 9.0, 9.0, 9.0, 9.0, 9.0, 9.0, 9.0],
    vwra: [8.8, 8.8, 8.8, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5],
    veur: [7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5],
    em: [9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5],
    gold: [6.0, 5.5, 5.0, 5.0, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5],
    silver: [6.5, 6.0, 5.5, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0],
    btc: [22, 18, 16, 14, 13, 12, 11, 10, 10, 9, 9, 9, 8, 8, 8, 8, 7, 7, 7, 7],
    us30y: [4.2, 4.0, 3.8, 3.6, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    us10y: [4.4, 4.2, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0],
    us2y: [3.8, 3.6, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    tips: [3.8, 3.6, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    stablecoin: [4.2, 4.0, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8],
    oil: [3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0],
    natgas: [4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0],
    cmdty: [3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    reit: [8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0],
    cash: [4.2, 4.0, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8],
  },

  // 2. GLOBAL EXPANSION & RATE NORMALIZATION (GOLDILOCKS)
  goldilocks: {
    sp500: [13, 13, 12, 11, 10, 10, 9.5, 9.5, 9.5, 9.5, 9.0, 9.0, 9.0, 9.0, 9.0, 9.0, 9.0, 9.0, 9.0, 9.0],
    qqq: [16, 16, 14, 13, 12, 11, 10.5, 10, 10, 10, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5],
    vwra: [11.5, 12, 11, 10, 9.5, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9],
    veur: [9.5, 10, 9, 8.5, 8, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5],
    em: [12.5, 13, 12, 11, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10],
    gold: [5.5, 5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5],
    silver: [6.5, 6, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
    btc: [32, 26, 20, 16, 14, 12, 11, 10, 9, 9, 8, 8, 8, 8, 7, 7, 7, 7, 7, 7],
    us30y: [7.5, 6.5, 5.0, 4.0, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    us10y: [6.0, 5.0, 4.5, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0],
    us2y: [4.2, 3.8, 3.4, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0],
    tips: [4.0, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    stablecoin: [4.2, 3.8, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    oil: [2.5, 2.5, 2.5, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0],
    natgas: [3.0, 3.0, 3.5, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0],
    cmdty: [4.0, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    reit: [11, 11.5, 10, 9, 8.5, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8],
    cash: [4.2, 3.8, 3.5, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2],
  },

  // 3. AI PRODUCTIVITY SUPERCYCLE (BULLISH)
  aiboom: {
    sp500: [19, 21, 17, 15, 13, 11.5, 11, 10, 9.5, 9.5, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9],
    qqq: [28, 32, 25, 20, 17, 14, 12, 11, 10, 10, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5],
    vwra: [14, 16, 14, 13, 12, 11, 10, 9.5, 9.5, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9],
    veur: [10, 11, 10, 9, 8.5, 8, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5],
    em: [12, 14, 13, 12, 11, 10.5, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10],
    gold: [2.0, 1.5, 2.5, 3.5, 4.0, 4.0, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5],
    silver: [3.0, 2.5, 3.5, 4.0, 4.5, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0],
    btc: [48, 38, 28, 20, 16, 14, 12, 11, 10, 9, 9, 8, 8, 8, 8, 7, 7, 7, 7, 7],
    us30y: [5.0, 4.5, 4.0, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    us10y: [4.0, 3.5, 3.5, 3.5, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0],
    us2y: [3.2, 2.8, 2.8, 3.0, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3],
    tips: [2.5, 2.2, 2.5, 3.0, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3],
    stablecoin: [3.5, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0],
    oil: [-4, -2, 1, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
    natgas: [-2, 0, 2, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
    cmdty: [1, 2, 2.5, 3, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    reit: [12, 14, 12, 10, 9, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8],
    cash: [3.5, 3.0, 3.0, 3.0, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3, 3.3],
  },

  // 4. MILD RECESSION / EARNINGS RESET (KRISIS RINGAN) - bug R.mild.silver fixed!
  mild: {
    sp500: [-18, -7, 8, 10, 10, 9.5, 9.5, 9, 9, 9, 9, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5],
    qqq: [-23, -10, 10, 12, 11, 10.5, 10, 10, 9.5, 9.5, 9.5, 9, 9, 9, 9, 9, 9, 9, 9, 9],
    vwra: [-15, -5, 7, 9, 9, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5],
    veur: [-12, -3, 6, 8, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5],
    em: [-19, -6, 8, 10, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5],
    gold: [20, 12, 7, 5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5],
    silver: [22, 14, 7, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
    btc: [-30, 32, 35, 22, 16, 14, 12, 10, 10, 9, 8, 8, 8, 8, 7, 7, 7, 7, 7, 7],
    us30y: [14, 10, 4, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    us10y: [9, 6, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
    us2y: [4.2, 3.5, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2],
    tips: [5.0, 4.5, 4.0, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    stablecoin: [4.2, 3.8, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    oil: [-14, -4, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
    natgas: [6, 4, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
    cmdty: [10, 7, 4, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    reit: [-18, -4, 6, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8],
    cash: [3.8, 3.5, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2],
  },

  // 5. HIGHER-FOR-LONGER & TARIFF FRICTION (STAGFLASI RINGAN)
  stagflasi: {
    sp500: [2, -2, 2, 4, 5.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5],
    qqq: [0, -4, 1, 3, 5, 6, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5],
    vwra: [2, -1, 2, 3.5, 4.5, 5.5, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6],
    veur: [1, -2, 1, 2.5, 3.5, 4.5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
    em: [3, 1, 3, 5, 6, 7, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5],
    gold: [16, 14, 11, 8, 6.5, 5.5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
    silver: [20, 16, 12, 9, 6.5, 5.5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
    btc: [-15, 12, 22, 18, 14, 12, 11, 10, 9, 9, 8, 8, 8, 8, 7, 7, 7, 7, 7, 7],
    us30y: [-7, -4, -1, 1, 2, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5],
    us10y: [-2, 0, 2, 2.5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
    us2y: [4.8, 4.8, 4.5, 4.2, 4.0, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8],
    tips: [6.5, 7.0, 6.0, 5.5, 4.5, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0, 4.0],
    stablecoin: [5.0, 5.0, 4.8, 4.2, 4.0, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8],
    oil: [22, 18, 13, 8, 6, 4, 3.5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
    natgas: [26, 20, 15, 10, 7, 5, 4.5, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
    cmdty: [18, 15, 12, 9, 6, 4.5, 4, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    reit: [-5, -3, 2, 4, 5, 6, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7],
    cash: [4.8, 4.8, 4.5, 4.2, 4.0, 3.8, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
  },

  // 6. GEOPOLITICAL ENERGY & SUPPLY SHOCK (OIL SHOCK)
  oilshock: {
    sp500: [-20, -12, -3, 5, 7, 7.5, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8],
    qqq: [-24, -15, -5, 4, 6, 7, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8],
    vwra: [-18, -10, -3, 4, 6, 7, 7.5, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8],
    veur: [-26, -16, -6, 2, 5, 6.5, 7, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5, 7.5],
    em: [-14, -6, 2, 6, 8, 9, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5],
    gold: [26, 18, 12, 8, 6, 5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5],
    silver: [24, 18, 12, 8, 6, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
    btc: [-26, 18, 30, 22, 16, 14, 12, 10, 9, 9, 8, 8, 8, 8, 7, 7, 7, 7, 7, 7],
    us30y: [-5, -2, 3, 5, 4.5, 4, 3.5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
    us10y: [-2, 1, 3, 5, 4.5, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
    us2y: [5.2, 5.2, 4.8, 4.2, 3.8, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    tips: [6, 6.5, 5.5, 4.5, 4, 4, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    stablecoin: [5.2, 4.8, 4.5, 4.0, 3.8, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    oil: [48, 36, 18, 10, 6, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
    natgas: [52, 40, 22, 12, 7, 5, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
    cmdty: [38, 28, 15, 9, 6, 4.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    reit: [-22, -12, -3, 4, 6, 7, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8],
    cash: [5.2, 4.8, 4.5, 4.0, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
  },

  // 7. FISCAL DOMINANCE / DALIO STAGE-6 DEBASEMENT (KRISIS STRUKTURAL)
  dalio: {
    sp500: [-30, -15, -3, 4, 6, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7],
    qqq: [-35, -18, -6, 3, 5, 6.5, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7],
    vwra: [-24, -11, -2, 4, 6, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5],
    veur: [-18, -8, 1, 5, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7],
    em: [-26, -10, 6, 13, 11, 9.5, 9.5, 9.5, 9.5, 9.5, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9],
    gold: [34, 26, 18, 10, 7.5, 6, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
    silver: [42, 30, 20, 11, 7.5, 6, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
    btc: [-38, 48, 52, 35, 24, 18, 15, 13, 11, 10, 9, 8, 8, 8, 7, 7, 7, 7, 7, 7],
    us30y: [-18, -11, 3, 6, 4.5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
    us10y: [-9, -4, 3, 5, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
    us2y: [2.5, 2.5, 3, 3.5, 3.5, 3.2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
    tips: [7.5, 6.5, 5.5, 4.5, 4.0, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    stablecoin: [-2, -3, -1, 1.5, 3, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
    oil: [26, 22, 14, 8, 5, 3.5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
    natgas: [30, 24, 16, 9, 6, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
    cmdty: [22, 18, 12, 7, 5, 3.5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
    reit: [-34, -16, -3, 5, 7, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8],
    cash: [-1.5, -2.5, -1.5, 0.5, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
  },
};

export const INFLATION_RATES: Record<ScenarioId, number[]> = {
  normal: [2.6, 2.5, 2.5, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4, 2.4],
  goldilocks: [2.2, 2.1, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0],
  aiboom: [1.9, 1.7, 1.7, 1.8, 1.9, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0],
  mild: [3.2, 2.8, 2.4, 2.3, 2.3, 2.3, 2.3, 2.3, 2.3, 2.3, 2.3, 2.3, 2.3, 2.3, 2.3, 2.3, 2.3, 2.3, 2.3, 2.3],
  stagflasi: [4.5, 4.3, 4.0, 3.8, 3.5, 3.3, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2, 3.2],
  oilshock: [6.2, 5.4, 4.0, 3.3, 3.0, 2.8, 2.8, 2.8, 2.8, 2.8, 2.8, 2.8, 2.8, 2.8, 2.8, 2.8, 2.8, 2.8, 2.8, 2.8],
  dalio: [8.0, 7.2, 5.8, 4.8, 4.2, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8, 3.8],
};

// ══════════════════════════════════════════════════════════════════════════════
// BITCOIN INSTITUTIONAL MATURATION CURVES (51 entries, % per year)
// ══════════════════════════════════════════════════════════════════════════════
export const BTC_CSV_SCENARIOS: Record<"bear" | "base" | "bull", number[]> = {
  // Bear: Regulatory Drag / Winter Prolonged (-50% to -58% drawdowns, slow recovery)
  bear: [
    15.0, 28.0, -55.0, 18.0, 22.0, 30.0, -45.0, 15.0, 18.0, 24.0,
    -35.0, 16.0, 18.0, 20.0, -28.0, 14.0, 15.0, 16.0, -22.0, 14.0,
    12.0, 14.0, -18.0, 12.0, 11.0, 12.0, -15.0, 11.0, 10.0, 11.0,
    -12.0, 10.0, 9.0, 10.0, -10.0, 9.0, 8.5, 9.0, -9.0, 8.5,
    8.0, 8.5, -8.0, 8.0, 7.5, 8.0, -7.0, 7.5, 7.0, 7.5, 7.0,
  ],
  // Base: Institutional Maturation (diminishing 4-year cycles, +35% to +58% bull, -30% to -42% bear -> 8-12%)
  base: [
    48.0, 36.0, -38.0, 26.0, 42.0, 30.0, -32.0, 22.0, 34.0, 24.0,
    -26.0, 18.0, 28.0, 20.0, -22.0, 15.0, 22.0, 16.0, -18.0, 13.0,
    18.0, 14.0, -15.0, 12.0, 15.0, 12.0, -12.0, 11.0, 13.0, 11.0,
    -10.0, 10.0, 12.0, 10.0, -9.0, 9.5, 11.0, 9.5, -8.0, 9.0,
    10.0, 9.0, -7.0, 8.5, 9.0, 8.5, -6.5, 8.0, 8.5, 8.0, 8.0,
  ],
  // Bull: Sovereign / Digital Gold Supercycle (+80% to +115% acceleration, milder -28% to -36% bear -> 10-15%)
  bull: [
    95.0, 68.0, -36.0, 48.0, 75.0, 52.0, -30.0, 38.0, 58.0, 40.0,
    -25.0, 30.0, 44.0, 32.0, -20.0, 24.0, 34.0, 25.0, -16.0, 20.0,
    26.0, 20.0, -14.0, 17.0, 21.0, 16.0, -12.0, 14.0, 17.0, 14.0,
    -10.0, 13.0, 15.0, 12.0, -9.0, 11.5, 13.0, 11.0, -8.0, 10.5,
    12.0, 10.0, -7.0, 10.0, 11.0, 9.5, -6.5, 9.5, 10.0, 9.5, 9.5,
  ],
};

export const BTC_SCENARIOS: Record<BtcScenarioId, BtcScenarioMeta> = {
  auto: {
    label: "Ikuti Makro",
    shortLabel: "Ikuti Makro",
    color: "#94A3B8",
    group: "auto",
    cagr10y: "Sesuai Makro",
    maxDdEst: "Variatif",
    desc: "BTC bergerak sebagai aset likuiditas global ber-beta tinggi mengikuti skenario makro aktif.",
  },
  base: {
    label: "Institutional Maturation",
    shortLabel: "BTC Base",
    color: "#F97316",
    group: "csv",
    cagr10y: "~16.5%/thn",
    maxDdEst: "-38%",
    desc: "Kurva diminishing returns era ETF & korporasi: siklus 4-tahunan lebih teredam lalu melandai ke 8–12%.",
  },
  bull: {
    label: "Sovereign Supercycle",
    shortLabel: "BTC Bull",
    color: "#22C55E",
    group: "csv",
    cagr10y: "~31.4%/thn",
    maxDdEst: "-36%",
    desc: "Adopsi cadangan strategis negara & pelemahan fiat mendorong re-rating kuat lalu maturasi ke 10–15%.",
  },
  bear: {
    label: "Regulatory Drag / Winter",
    shortLabel: "BTC Bear",
    color: "#EF4444",
    group: "csv",
    cagr10y: "~2.8%/thn",
    maxDdEst: "-55%",
    desc: "Adopsi stagnan dan tekanan regulasi menyebabkan koreksi dalam (-55%) dengan pemulihan lambat.",
  },
};

export const SCENARIOS: Record<ScenarioId, ScenarioMeta> = {
  normal: {
    label: "Soft Landing (Base 2026)",
    shortLabel: "Base 2026",
    color: "#3B82F6",
    group: "neutral",
    source: "Konsensus Makro 2026",
    desc: "Inflasi melandai 2.3–2.8%, Fed Rate ternormalisasi 3.25–4.0%, pertumbuhan moderat dengan utang fiskal sebagai latar belakang.",
    assumptions: {
      inflationRange: "2.3–2.8%",
      inflationDefault: 2.5,
      gdpGrowthUS: "2.0–2.4%",
      fedRate: "3.25–4.0%",
      dollarTrend: "Stabil moderat (DXY range-bound)",
      yield10Y: "3.9–4.3%",
      oilPrice: "$68–80/bbl",
      keyRisk: "Kejutan tarif/fiskal yang menahan suku bunga lebih lama",
      keyOpportunity: "Ekuitas global & quality growth bertumbuh stabil dengan volatilitas wajar",
    },
  },
  aiboom: {
    label: "AI Productivity Supercycle",
    shortLabel: "AI Supercycle",
    color: "#A855F7",
    group: "bullish",
    source: "Tech Capex & Margin Expansion",
    desc: "Adopsi AI enterprise mendorong margin & produktivitas, disinflasi struktural, QQQ & S&P 500 memimpin pasar.",
    assumptions: {
      inflationRange: "1.5–2.0% (disinflasi produktivitas)",
      inflationDefault: 1.8,
      gdpGrowthUS: "3.0–4.2% (di atas potensial)",
      fedRate: "2.75–3.25% (normalisasi dovish)",
      dollarTrend: "Menguat moderat (aliran modal ke aset produktif AS)",
      yield10Y: "3.2–3.7%",
      oilPrice: "$60–75/bbl (efisiensi energi & pasokan lancar)",
      keyRisk: "Kompresi valuasi jika monetisasi AI melambat",
      keyOpportunity: "QQQ, S&P 500, & aset berisiko mencetak reli multi-tahun",
    },
  },
  goldilocks: {
    label: "Global Expansion",
    shortLabel: "Goldilocks",
    color: "#22C55E",
    group: "bullish",
    source: "Broad Global Growth",
    desc: "Pertumbuhan global merata di atas tren, inflasi jinak, pemangkasan suku bunga teratur mendorong EM, REIT, dan obligasi.",
    assumptions: {
      inflationRange: "2.0–2.3% (sesuai target bank sentral)",
      inflationDefault: 2.1,
      gdpGrowthUS: "2.5–3.0%",
      fedRate: "3.0–3.5%",
      dollarTrend: "Melemah teratur (-5% DXY, mengangkat EM & global)",
      yield10Y: "3.5–3.9%",
      oilPrice: "$65–78/bbl",
      keyRisk: "Overheating permintaan agregat memicu gelombang inflasi kedua",
      keyOpportunity: "Rotasi ke Emerging Markets, VWRA, REIT, & obligasi durasi panjang",
    },
  },
  stagflasi: {
    label: "Higher-for-Longer & Tarif",
    shortLabel: "Stagflasi",
    color: "#F97316",
    group: "bearish",
    source: "Tariff Friction & Fiscal Deficit",
    desc: "Friksi dagang/tarif + defisit fiskal menahan inflasi sticky 3.5–4.5%, Fed sulit memangkas bunga, aset riil unggul.",
    assumptions: {
      inflationRange: "3.5–4.5% (sticky di atas target)",
      inflationDefault: 4.1,
      gdpGrowthUS: "0.5–1.4% (melambat, tidak resesi dalam)",
      fedRate: "4.5–5.25% (terjebak tinggi)",
      dollarTrend: "Volatil, daya beli riil tergerus inflasi",
      yield10Y: "4.8–5.5% (term premium melebar)",
      oilPrice: "$85–105/bbl",
      keyRisk: "Erosi imbal hasil riil saham & obligasi nominal jangka panjang",
      keyOpportunity: "Emas, TIPS, Komoditas, & T-Bill 2Y menjaga daya beli",
    },
  },
  mild: {
    label: "Mild Recession / Reset",
    shortLabel: "Resesi Ringan",
    color: "#F59E0B",
    group: "bearish",
    source: "Labor Cooling & Earnings Reset",
    desc: "Perlambatan tenaga kerja 1–2 tahun memicu koreksi ekuitas -15% s.d. -25%; Fed memangkas bunga sehingga Treasuries & Emas melindungi.",
    assumptions: {
      inflationRange: "2.2–3.2% (melandai seiring demand turun)",
      inflationDefault: 2.6,
      gdpGrowthUS: "-0.5% s.d. +0.5% (kontraksi ringan)",
      fedRate: "Cut agresif ke 2.5–3.0% untuk menopang ekonomi",
      dollarTrend: "Melemah moderat setelah fase safe-haven awal",
      yield10Y: "Turun ke 3.0–3.5% (reli harga obligasi)",
      oilPrice: "$55–70/bbl",
      keyRisk: "Penurunan laba korporasi lebih dalam dari konsensus",
      keyOpportunity: "US Treasuries 10Y/30Y, Emas, & akumulasi saham di harga diskon",
    },
  },
  oilshock: {
    label: "Geopolitical Energy Shock",
    shortLabel: "Energy Shock",
    color: "#EF4444",
    group: "crisis",
    source: "Supply Disruption Stress",
    desc: "Eskalasi geopolitik memicu lonjakan harga energi & logistik; importir & Eropa terpukul, komoditas & emas melesat.",
    assumptions: {
      inflationRange: "5.0–6.5% (supply shock), lalu mereda ke 3%",
      inflationDefault: 5.5,
      gdpGrowthUS: "-1.0% s.d. -2.0% (resesi akibat biaya energi)",
      fedRate: "Tertahan tinggi 5.25–6.0% melawan inflasi energi",
      dollarTrend: "Menguat sebagai safe haven awal sebelum normalisasi",
      yield10Y: "5.0–6.0%",
      oilPrice: "$120–160/bbl di fase puncak",
      keyRisk: "Gangguan rantai pasok berkepanjangan memperdalam resesi",
      keyOpportunity: "Oil, Natural Gas, Broad Commodities, & Emas fisik",
    },
  },
  dalio: {
    label: "Fiscal Dominance (Dalio 6)",
    shortLabel: "Fiscal Crisis",
    color: "#DC2626",
    group: "crisis",
    source: "Ray Dalio Big Debt Cycle",
    desc: "Krisis utang negara maju & monetisasi fiskal: USD melemah signifikan, obligasi panjang terpukul, hard assets menang.",
    assumptions: {
      inflationRange: "6.0–8.5% (puncak thn 1–2), lalu 4% kronis",
      inflationDefault: 7.2,
      gdpGrowthUS: "-1.5% s.d. -3.5%",
      fedRate: "Volatil — dipaksa tekan real yield negatif (financial repression)",
      dollarTrend: "Debasement besar (-20% s.d. -30% DXY dalam 5 thn)",
      yield10Y: "Selloff awal ke 6–7% lalu kontrol kurva yield",
      oilPrice: "$95–140/bbl",
      keyRisk: "Kehilangan daya beli riil pada kas & obligasi nominal",
      keyOpportunity: "Emas, Perak, BTC, TIPS, Komoditas, & Ekuitas Non-US/EM",
    },
  },
};

export const ASSETS: AssetMeta[] = [
  {
    key: "sp500",
    label: "S&P 500",
    sublabel: "SPY / VOO",
    color: "#3B82F6",
    group: "Saham AS",
    annualVolatility: 16,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.45,
    corrGroup: "equity",
    note: "500 perusahaan besar AS; mesin pertumbuhan inti dengan valuasi sensitif suku bunga",
    returns: {
      normal: "8.5–9.5%/thn",
      goldilocks: "12–13% awal, lalu 9%",
      aiboom: "17–21% awal, lalu 9%",
      mild: "-18%, -7%, lalu pulih 8.5–10%",
      stagflasi: "2%, -2%, lalu 6.5%",
      oilshock: "-20%, -12%, lalu 8%",
      dalio: "-30%, -15%, lalu 7%",
    },
  },
  {
    key: "qqq",
    label: "Nasdaq 100",
    sublabel: "QQQ / QQQM",
    color: "#6366F1",
    group: "Saham AS",
    annualVolatility: 22,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.4,
    corrGroup: "tech",
    note: "100 saham teknologi & pertumbuhan AS; potensi tertinggi di AI Supercycle, drawdown tajam saat krisis",
    returns: {
      normal: "9–12%/thn",
      goldilocks: "14–16% awal, lalu 9.5%",
      aiboom: "25–32% awal (tertinggi!), lalu 9.5%",
      mild: "-23%, -10%, lalu pulih",
      stagflasi: "0%, -4%, lalu 6.5%",
      oilshock: "-24%, -15%, lalu 8%",
      dalio: "-35%, -18%, lalu 7%",
    },
  },
  {
    key: "vwra",
    label: "Global Equities",
    sublabel: "VWRA / IWDA",
    color: "#60A5FA",
    group: "Saham Global",
    annualVolatility: 15,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.5,
    corrGroup: "equity",
    note: "Diversifikasi saham global (~3.700 perusahaan); mengurangi risiko konsentrasi tunggal AS",
    returns: {
      normal: "8.5–8.8%/thn",
      goldilocks: "11–12% awal, lalu 9%",
      aiboom: "14–16% awal, lalu 9%",
      mild: "-15%, -5%, lalu 8.5%",
      stagflasi: "2%, -1%, lalu 6%",
      oilshock: "-18%, -10%, lalu 8%",
      dalio: "-24%, -11%, lalu 6.5%",
    },
  },
  {
    key: "veur",
    label: "European Equity",
    sublabel: "VEUR / EuroStoxx",
    color: "#A78BFA",
    group: "Saham Global",
    annualVolatility: 17,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.45,
    corrGroup: "equity",
    note: "Eksposur pasar maju Eropa; valuasi lebih murah, rentan terhadap guncangan energi",
    returns: {
      normal: "7.5%/thn",
      goldilocks: "9–10% awal, lalu 7.5%",
      aiboom: "10–11% awal, lalu 7.5%",
      mild: "-12%, -3%, lalu 7.5%",
      stagflasi: "1%, -2%, lalu 5%",
      oilshock: "-26%, -16%, lalu 7.5%",
      dalio: "-18%, -8%, lalu 7%",
    },
  },
  {
    key: "em",
    label: "Emerging Markets",
    sublabel: "VWO / EIMI / IDX",
    color: "#34D399",
    group: "Saham Global",
    annualVolatility: 19,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.55,
    corrGroup: "equity",
    note: "Negara berkembang & berbasis komoditas; sangat diuntungkan saat DXY melemah",
    returns: {
      normal: "9.5%/thn",
      goldilocks: "12–13% awal, lalu 10%",
      aiboom: "12–14% awal, lalu 10%",
      mild: "-19%, -6%, lalu 9.5%",
      stagflasi: "3%, 1%, lalu 7.5%",
      oilshock: "-14%, -6%, lalu 9.5%",
      dalio: "-26%, -10%, +13% rebound",
    },
  },
  {
    key: "btc",
    label: "Bitcoin",
    sublabel: "BTC (ETF / Self-Custody)",
    color: "#F97316",
    group: "Digital Asset",
    annualVolatility: 52,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.75,
    corrGroup: "crypto",
    note: "Aset digital berkonveksitas tinggi; volatilitas besar namun lindung nilai kuat terhadap debasement fiskal",
    returns: {
      normal: "10–22% (siklus maturasi)",
      goldilocks: "20–32% awal, lalu 7–10%",
      aiboom: "28–48% awal, lalu 7–10%",
      mild: "-30%, +32%, +35%",
      stagflasi: "-15%, +12%, +22%",
      oilshock: "-26%, +18%, +30%",
      dalio: "-38%, +48%, +52%",
    },
  },
  {
    key: "gold",
    label: "Emas Fisik",
    sublabel: "PAXG / Gold ETF / Antam",
    color: "#FBBF24",
    group: "Safe Haven",
    annualVolatility: 14,
    isUsdDenominated: true,
    inflationHedgeWeight: 1.0,
    corrGroup: "gold",
    note: "Jangkar anti-debasement utama bank sentral; bersinar di Stagflasi, Resesi, dan Fiscal Crisis",
    returns: {
      normal: "4.5–6%/thn",
      goldilocks: "4.5–5.5%/thn",
      aiboom: "1.5–4.5%/thn",
      mild: "+20%, +12%, lalu 4.5%",
      stagflasi: "+16%, +14%, +11%",
      oilshock: "+26%, +18%, +12%",
      dalio: "+34%, +26%, +18%",
    },
  },
  {
    key: "silver",
    label: "Perak",
    sublabel: "Silver ETF / Fisik",
    color: "#94A3B8",
    group: "Safe Haven",
    annualVolatility: 23,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.9,
    corrGroup: "gold",
    note: "Beta tinggi atas emas + permintaan industri energi bersih; volatilitas lebih tinggi",
    returns: {
      normal: "5–6.5%/thn",
      goldilocks: "5–6.5%/thn",
      aiboom: "2.5–5%/thn",
      mild: "+22%, +14%, lalu 5%",
      stagflasi: "+20%, +16%, +12%",
      oilshock: "+24%, +18%, +12%",
      dalio: "+42%, +30%, +20%",
    },
  },
  {
    key: "us30y",
    label: "U.S. 30Y Treasury",
    sublabel: "TLT / GOVZ",
    color: "#38BDF8",
    group: "U.S. Treasuries",
    annualVolatility: 15,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.1,
    corrGroup: "bond_long",
    note: "Durasi panjang: sangat kuat saat resesi deflasioner (+14%), rentan saat inflasi/defisit memburuk",
    returns: {
      normal: "3.5–4.2%/thn",
      goldilocks: "5–7.5% awal, lalu 3.5%",
      aiboom: "3.5–5%/thn",
      mild: "+14%, +10%, lalu 3.5%",
      stagflasi: "-7%, -4%, lalu 2.5%",
      oilshock: "-5%, -2%, lalu 3%",
      dalio: "-18%, -11%, lalu 3%",
    },
  },
  {
    key: "us10y",
    label: "U.S. 10Y Treasury",
    sublabel: "IEF / UST",
    color: "#0EA5E9",
    group: "U.S. Treasuries",
    annualVolatility: 8,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.15,
    corrGroup: "bond_long",
    note: "Penyeimbang moderat terhadap koreksi saham dengan volatilitas lebih rendah daripada 30Y",
    returns: {
      normal: "4.0–4.4%/thn",
      goldilocks: "4.5–6% awal, lalu 4%",
      aiboom: "3.5–4%/thn",
      mild: "+9%, +6%, lalu 4%",
      stagflasi: "-2%, 0%, lalu 3%",
      oilshock: "-2%, +1%, lalu 4%",
      dalio: "-9%, -4%, lalu 3%",
    },
  },
  {
    key: "us2y",
    label: "U.S. 2Y T-Bill",
    sublabel: "SHY / SGOV / T-Bill",
    color: "#0284C7",
    group: "U.S. Treasuries",
    annualVolatility: 2.5,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.35,
    corrGroup: "bond_short",
    note: "Likuiditas USD aman dengan risiko durasi minimal; siap dipakai untuk rebalancing saat crash",
    returns: {
      normal: "3.5–3.8%/thn",
      goldilocks: "3.0–4.2%/thn",
      aiboom: "2.8–3.3%/thn",
      mild: "3.2–4.2%/thn",
      stagflasi: "3.8–4.8%/thn",
      oilshock: "3.5–5.2%/thn",
      dalio: "2.5–3.5%/thn",
    },
  },
  {
    key: "tips",
    label: "TIPS Inflation Bond",
    sublabel: "SCHP / TIPS",
    color: "#22D3EE",
    group: "U.S. Treasuries",
    annualVolatility: 6.5,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.95,
    corrGroup: "bond_short",
    note: "Pokok obligasi otomatis naik mengikuti CPI AS; perisai utama saat Stagflasi",
    returns: {
      normal: "3.5–3.8%/thn",
      goldilocks: "3.5–4.0%/thn",
      aiboom: "2.5–3.3%/thn",
      mild: "3.5–5.0%/thn",
      stagflasi: "6.0–7.0% awal, lalu 4%",
      oilshock: "5.5–6.5% awal, lalu 3.5%",
      dalio: "5.5–7.5% awal, lalu 3.5%",
    },
  },
  {
    key: "stablecoin",
    label: "Stablecoin Yield",
    sublabel: "USDC / USDT Treasury Yield",
    color: "#10B981",
    group: "Stablecoin",
    annualVolatility: 2.0,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.3,
    corrGroup: "cash",
    note: "Imbal hasil on-chain / tokenized T-Bill; praktis namun menanggung risiko debasement & smart contract",
    returns: {
      normal: "3.8–4.2%/thn",
      goldilocks: "3.5–4.2%/thn",
      aiboom: "3.0–3.5%/thn",
      mild: "3.5–4.2%/thn",
      stagflasi: "4.0–5.0%/thn",
      oilshock: "3.5–5.2%/thn",
      dalio: "-2%, -3%, lalu 3.5%",
    },
  },
  {
    key: "oil",
    label: "Crude Oil",
    sublabel: "USO / Energy ETF",
    color: "#92400E",
    group: "Komoditas",
    annualVolatility: 30,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.9,
    corrGroup: "commodity",
    note: "Hedge langsung terhadap guncangan pasokan geopolitik; sangat siklikal dan volatil",
    returns: {
      normal: "3%/thn",
      goldilocks: "2.5–3%/thn",
      aiboom: "-4%, -2%, lalu 3%",
      mild: "-14%, -4%, lalu 3%",
      stagflasi: "+22%, +18%, lalu 3%",
      oilshock: "+48%, +36%, lalu 3%",
      dalio: "+26%, +22%, lalu 3%",
    },
  },
  {
    key: "natgas",
    label: "Natural Gas",
    sublabel: "UNG / Energy",
    color: "#B45309",
    group: "Komoditas",
    annualVolatility: 38,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.85,
    corrGroup: "commodity",
    note: "Komoditas energi bervolatilitas tinggi; sensitif terhadap krisis pasokan & kebutuhan listrik AI data center",
    returns: {
      normal: "4%/thn",
      goldilocks: "3–4%/thn",
      aiboom: "-2%, 0%, lalu 4%",
      mild: "+6%, +4%, lalu 4%",
      stagflasi: "+26%, +20%, lalu 4%",
      oilshock: "+52%, +40%, lalu 4%",
      dalio: "+30%, +24%, lalu 4%",
    },
  },
  {
    key: "cmdty",
    label: "Broad Commodities",
    sublabel: "DJP / PDBC",
    color: "#84CC16",
    group: "Komoditas",
    annualVolatility: 17,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.9,
    corrGroup: "commodity",
    note: "Keranjang energi, logam industri, dan agrikultur; penyeimbang klasik portofolio All-Weather",
    returns: {
      normal: "3.5%/thn",
      goldilocks: "3.5–4%/thn",
      aiboom: "1–3.5%/thn",
      mild: "+10%, +7%, lalu 3.5%",
      stagflasi: "+18%, +15%, lalu 3.5%",
      oilshock: "+38%, +28%, lalu 3.5%",
      dalio: "+22%, +18%, lalu 3%",
    },
  },
  {
    key: "reit",
    label: "REIT Properti",
    sublabel: "VNQ / Global REIT",
    color: "#FB7185",
    group: "Real Asset",
    annualVolatility: 18,
    isUsdDenominated: true,
    inflationHedgeWeight: 0.6,
    corrGroup: "equity",
    note: "Pendapatan sewa & aset riil; diuntungkan saat suku bunga turun, tertekan saat yield melonjak",
    returns: {
      normal: "8%/thn",
      goldilocks: "10–11.5% awal, lalu 8%",
      aiboom: "12–14% awal, lalu 8%",
      mild: "-18%, -4%, lalu 8%",
      stagflasi: "-5%, -3%, lalu 7%",
      oilshock: "-22%, -12%, lalu 8%",
      dalio: "-34%, -16%, lalu 8%",
    },
  },
  {
    key: "cash",
    label: "Cash / SBN / RDPU",
    sublabel: "ORI / SBR / Money Market",
    color: "#B0BEC5",
    group: "Likuiditas",
    annualVolatility: 1.5,
    isUsdDenominated: false,
    inflationHedgeWeight: 0.3,
    corrGroup: "cash",
    note: "Likuiditas Rupiah / pasar uang; sangat stabil secara nominal untuk dana darurat & dry powder",
    returns: {
      normal: "3.8–4.2%/thn",
      goldilocks: "3.2–4.2%/thn",
      aiboom: "3.0–3.5%/thn",
      mild: "3.2–3.8%/thn",
      stagflasi: "3.5–4.8%/thn",
      oilshock: "3.5–5.2%/thn",
      dalio: "-1.5%, -2.5%, lalu 3%",
    },
  },
];

// ══════════════════════════════════════════════════════════════════════════════
// CURATED PORTFOLIO PRESETS (2026) - GROUPED BY CATEGORY
// ══════════════════════════════════════════════════════════════════════════════
export const PRESETS: Preset[] = [
  {
    id: "aegis_a",
    label: "Aegis Core (65/15/10/10)",
    desc: "4-kantong modern: 65% Global Equity + 15% BTC + 10% Emas + 10% Likuiditas USD",
    color: "#60A5FA",
    category: "Aegis Core",
    weights: { vwra: 65, btc: 15, gold: 10, us2y: 5, stablecoin: 5 },
  },
  {
    id: "aegis_b",
    label: "Aegis Hard-Asset Tilt",
    desc: "Tambahkan bobot Emas 15% & TIPS 5% untuk ketahanan terhadap pelemahan daya beli",
    color: "#FBBF24",
    category: "Aegis Core",
    weights: { vwra: 60, gold: 15, btc: 15, tips: 5, us2y: 5 },
  },
  {
    id: "global_core",
    label: "Global Core 80/20",
    desc: "Bogleheads modern: 70% VWRA + 10% Emerging Market + 15% US 10Y + 5% Emas",
    color: "#34D399",
    category: "Macro Classics",
    weights: { vwra: 70, em: 10, us10y: 15, gold: 5 },
  },
  {
    id: "all_weather",
    label: "Dalio All-Weather (2026)",
    desc: "Keseimbangan 4 kuadran makro: Ekuitas, Treasury 10Y/30Y, TIPS, Emas & Komoditas",
    color: "#10B981",
    category: "Macro Classics",
    weights: { sp500: 30, us10y: 15, us30y: 10, tips: 15, gold: 15, cmdty: 10, us2y: 5 },
  },
  {
    id: "barbell",
    label: "Barbell Asymmetric (Taleb)",
    desc: "60% benteng ultra-aman (2Y/TIPS/Emas) + 40% aset berkonveksitas tinggi (QQQ/S&P/BTC)",
    color: "#A78BFA",
    category: "Macro Classics",
    weights: { us2y: 35, tips: 15, gold: 10, qqq: 15, sp500: 10, btc: 15 },
  },
  {
    id: "stagflasi_port",
    label: "Stagflation & Debasement Shield",
    desc: "Fokus hard assets: Emas, Perak, TIPS, Komoditas, Oil, BTC & Ekuitas Global",
    color: "#F97316",
    category: "Thematic & Defensive",
    weights: { vwra: 20, gold: 25, silver: 10, tips: 15, btc: 10, cmdty: 10, oil: 5, cash: 5 },
  },
  {
    id: "growth",
    label: "High-Conviction Growth",
    desc: "Agresif jangka panjang: dominasi S&P 500 + Nasdaq 100 + BTC + Emerging Markets",
    color: "#EC4899",
    category: "Thematic & Defensive",
    weights: { sp500: 40, qqq: 25, btc: 15, em: 10, gold: 5, cash: 5 },
  },
  {
    id: "conservative",
    label: "Income & Defensive",
    desc: "Pelestarian modal & volatilitas rendah: US 2Y, TIPS, Emas, 10Y & Ekuitas inti",
    color: "#38BDF8",
    category: "Thematic & Defensive",
    weights: { vwra: 20, gold: 20, us2y: 25, tips: 20, us10y: 10, cash: 5 },
  },
];

// ══════════════════════════════════════════════════════════════════════════════
// HISTORICAL STRESS TESTS ("Uji Tahan Krisis Nyata")
// ══════════════════════════════════════════════════════════════════════════════
export const HISTORICAL_STRESS_TESTS: HistoricalStressTestMeta[] = [
  {
    id: "gfc_2008",
    name: "2008 Global Financial Crisis",
    period: "2008 – 2010",
    desc: "Krisis perbankan & kredit global: saham jatuh tajam, US Treasuries & Emas menyelamatkan portofolio.",
    color: "#EF4444",
    yearlyReturns: {
      sp500: [-37, 26, 15],
      qqq: [-41, 54, 20],
      vwra: [-40, 30, 13],
      veur: [-46, 35, 4],
      em: [-53, 78, 19],
      gold: [5, 24, 29],
      silver: [-24, 57, 83],
      btc: [-45, 60, 45], // Stress-modeled proxy for high-beta liquidity shock
      us30y: [34, -21, 9],
      us10y: [20, -9, 9],
      us2y: [6, 1, 2],
      tips: [-2, 11, 6],
      stablecoin: [2, 0.5, 0.5],
      oil: [-54, 78, 15],
      natgas: [-28, -5, -20],
      cmdty: [-36, 19, 17],
      reit: [-37, 28, 28],
      cash: [4, 2, 2],
    },
  },
  {
    id: "covid_2020",
    name: "2020 COVID Shock & Stimulus",
    period: "2020 – 2022",
    desc: "Crash likuiditas cepat lalu injeksi stimulus masif, diikuti pengetatan suku bunga 2022.",
    color: "#F59E0B",
    yearlyReturns: {
      sp500: [18, 28, -18],
      qqq: [48, 27, -32],
      vwra: [16, 19, -18],
      veur: [5, 16, -15],
      em: [18, -2, -20],
      gold: [25, -4, 0],
      silver: [47, -12, 3],
      btc: [300, 60, -64],
      us30y: [18, -5, -31],
      us10y: [11, -3, -15],
      us2y: [3, -0.5, -4],
      tips: [11, 6, -12],
      stablecoin: [4, 5, 3],
      oil: [-21, 55, 7],
      natgas: [16, 47, 20],
      cmdty: [-3, 27, 16],
      reit: [-5, 41, -25],
      cash: [4, 3.5, 3.5],
    },
  },
  {
    id: "tightening_2022",
    name: "2022 Rate Hike & Bond Crash",
    period: "2022 – 2024",
    desc: "Inflasi tinggi memaksa kenaikan Fed Rate tercepat: saham DAN obligasi turun bersamaan.",
    color: "#F97316",
    yearlyReturns: {
      sp500: [-18, 26, 25],
      qqq: [-32, 54, 26],
      vwra: [-18, 22, 18],
      veur: [-15, 20, 4],
      em: [-20, 10, 8],
      gold: [0, 13, 27],
      silver: [3, 0, 21],
      btc: [-64, 155, 120],
      us30y: [-31, 3, -8],
      us10y: [-15, 3, -1],
      us2y: [-4, 4, 4.5],
      tips: [-12, 4, 2],
      stablecoin: [2.5, 5, 5],
      oil: [7, -10, 0],
      natgas: [20, -44, 40],
      cmdty: [16, -8, 5],
      reit: [-25, 12, 5],
      cash: [3.5, 5, 5],
    },
  },
  {
    id: "stagflation_1970s",
    name: "1970s Stagflation Wave",
    period: "1973 – 1975",
    desc: "Embargo minyak + inflasi dua digit + resesi: aset kertas tergerus, Emas & Komoditas melambung.",
    color: "#A855F7",
    yearlyReturns: {
      sp500: [-15, -26, 37],
      qqq: [-25, -35, 32],
      vwra: [-16, -24, 34],
      veur: [-18, -28, 30],
      em: [-10, -18, 25],
      gold: [73, 66, -24],
      silver: [60, 35, -5],
      btc: [-20, 25, 35], // Modelled hard-asset / risk-off behavior
      us30y: [-1, 4, 9],
      us10y: [3, 4, 6],
      us2y: [6, 7, 6],
      tips: [8, 10, 7],
      stablecoin: [5, 6, 5],
      oil: [45, 65, 10],
      natgas: [30, 40, 12],
      cmdty: [42, 24, -5],
      reit: [-20, -28, 22],
      cash: [6, 7, 5.5],
    },
  },
];

export const REBALANCE_MODES: Array<{
  id: SimulatorRebalanceMode;
  label: string;
  shortLabel: string;
  desc: string;
}> = [
  {
    id: "annual",
    label: "Annual Rebalance",
    shortLabel: "Tahunan",
    desc: "Kembalikan bobot aset ke target setiap akhir tahun (disiplin & kendalikan risiko konsentrasi).",
  },
  {
    id: "threshold",
    label: "Threshold (±5% Drift)",
    shortLabel: "Drift ±5%",
    desc: "Rebalance otomatis hanya jika bobot aset menyimpang lebih dari ±5% dari target.",
  },
  {
    id: "none",
    label: "Buy & Hold (Tanpa Rebalance)",
    shortLabel: "Buy & Hold",
    desc: "Biarkan pemenang terus melaju bebas (memperlihatkan pergeseran bobot aset dari waktu ke waktu).",
  },
];

export const FX_MODES: Array<{
  id: SimulatorFxMode;
  label: string;
  shortLabel: string;
  annualPct: number;
  desc: string;
}> = [
  {
    id: "flat",
    label: "Kurs Datar (0%/thn)",
    shortLabel: "0% Flat",
    annualPct: 0,
    desc: "Mengabaikan perubahan kurs USD/IDR (fokus murni pada return aset dalam mata uang aslinya).",
  },
  {
    id: "historical",
    label: "Depresiasi Historis (+1.5%/thn)",
    shortLabel: "+1.5%/thn",
    annualPct: 1.5,
    desc: "Asumsi IDR melemah moderat 1.5%/thn terhadap USD dalam jangka panjang (mengangkat aset USD).",
  },
  {
    id: "high_dep",
    label: "Tekanan Kurs (+3.0%/thn)",
    shortLabel: "+3.0%/thn",
    annualPct: 3.0,
    desc: "Depresiasi IDR lebih tinggi akibat pelebaran selisih inflasi atau aliran modal keluar.",
  },
  {
    id: "crisis_fx",
    label: "Krisis FX (Lonjakan +12% lalu +2%/thn)",
    shortLabel: "Krisis FX",
    annualPct: 2.0,
    desc: "Simulasi lonjakan USD/IDR +12% saat tahun krisis dimulai, lalu kembali ke tren +2%/thn.",
  },
];

export function emptyWeights(): WeightMap {
  return Object.fromEntries(ASSETS.map((a) => [a.key, 0]));
}
