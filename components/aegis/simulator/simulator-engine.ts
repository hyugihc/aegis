import { lineRows, type Holding, type PortfolioData, type SimulatorFxMode, type SimulatorMilestoneConfig, type SimulatorRebalanceMode, type Snapshot } from "@/lib/portfolio";
import {
  ASSETS,
  BTC_CSV_SCENARIOS,
  FX_MODES,
  HISTORICAL_STRESS_TESTS,
  INFLATION_RATES,
  R,
  emptyWeights,
  type AssetKey,
  type BtcScenarioId,
  type ScenarioId,
  type WeightMap,
} from "./simulator-data";

export function cleanWeightsRecord(weights: WeightMap): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of ASSETS) {
    const val = Number(weights[a.key] || 0);
    if (Number.isFinite(val) && val > 0) {
      out[a.key] = Math.round(val * 100) / 100;
    }
  }
  return out;
}

export function weightsEqual(a: Partial<WeightMap>, b: Partial<WeightMap>): boolean {
  return ASSETS.every((asset) => Math.abs((Number(a[asset.key]) || 0) - (Number(b[asset.key]) || 0)) < 0.01);
}

export function mapHoldingToSimulatorAsset(holding: Holding): AssetKey {
  const text = `${holding.assetSymbol} ${holding.asset} ${holding.label} ${holding.assetType} ${holding.accountCategory} ${holding.investmentType}`.toLowerCase();
  if (/\b(btc|bitcoin)\b/.test(text)) return "btc";
  if (/\b(paxg|xau|gold|emas|antam)\b/.test(text) || text.includes("logam mulia")) return "gold";
  if (/\b(xag|silver|perak)\b/.test(text)) return "silver";
  if (/\b(usdt|usdc|dai|busd|fdusd|pyusd|stablecoin)\b/.test(text)) return "stablecoin";
  if (/\b(qqq|qqqm|nasdaq)\b/.test(text)) return "qqq";
  if (/\b(spy|voo|ivv|sp500|s&p)\b/.test(text)) return "sp500";
  if (/\b(vwra|iwda|swda|vt)\b/.test(text) || text.includes("global equity") || text.includes("global stock")) return "vwra";
  if (/\b(veur|eustoxx)\b/.test(text) || text.includes("europe")) return "veur";
  if (/\b(vwo|eimi|eem|ihsg|idx|lq45|bbca|bbri|bmri|tlkm|asii)\b/.test(text) || text.includes("emerging") || text.includes("indonesia")) return "em";
  if (/\b(tlt|govz|30y)\b/.test(text)) return "us30y";
  if (/\b(ief|10y)\b/.test(text)) return "us10y";
  if (/\b(shy|sgov|bil|tbill|2y)\b/.test(text) || text.includes("t-bill")) return "us2y";
  if (/\b(tips|schp)\b/.test(text)) return "tips";
  if (/\b(reit|vnq)\b/.test(text) || text.includes("properti") || text.includes("real estate")) return "reit";
  if (/\b(uso|wti|brent|oil)\b/.test(text)) return "oil";
  if (/\b(ung|natgas)\b/.test(text) || text.includes("natural gas")) return "natgas";
  if (/\b(djp|gsg|dbc|cmdty)\b/.test(text) || text.includes("commodity") || text.includes("komoditas")) return "cmdty";
  if (/\b(cash|ori|sbr|sbn|rdpu|deposito|idr|usd)\b/.test(text) || text.includes("money market") || text.includes("tabungan")) return "cash";

  const typeText = `${holding.assetType} ${holding.accountCategory}`.toLowerCase();
  if (typeText.includes("crypto")) return "btc";
  if (typeText.includes("stock") || typeText.includes("equity") || typeText.includes("etf") || typeText.includes("saham")) return "vwra";
  if (typeText.includes("bond") || typeText.includes("obligasi") || typeText.includes("fixed")) return "us10y";
  if (typeText.includes("commodity") || typeText.includes("komoditas")) return "cmdty";
  return "cash";
}

export function buildWeightsFromSnapshot(data: PortfolioData, snapshot: Snapshot): WeightMap {
  const rows = lineRows(data, snapshot).filter((row) => row.value > 0);
  const totals: Record<string, number> = {};
  let grandTotal = 0;

  for (const row of rows) {
    const key = mapHoldingToSimulatorAsset(row.holding);
    totals[key] = (totals[key] ?? 0) + row.value;
    grandTotal += row.value;
  }

  const next = emptyWeights();
  if (grandTotal <= 0) return next;

  const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  let allocated = 0;
  entries.forEach(([key, value], index) => {
    if (index === entries.length - 1) {
      next[key] = Math.max(0, 100 - allocated);
    } else {
      const pct = Math.round((value / grandTotal) * 100);
      next[key] = pct;
      allocated += pct;
    }
  });

  return next;
}

export function getReturnsCagr(returns: number[]): number {
  if (!returns.length) return 0;
  let val = 1.0;
  for (const r of returns) val *= 1 + r / 100;
  if (val <= 0) return -100;
  return (Math.pow(val, 1 / returns.length) - 1) * 100;
}

export function findShiftForCagr(baseReturns: number[], targetCagr: number): number {
  let lo = -50;
  let hi = 100;
  for (let iter = 0; iter < 50; iter++) {
    const mid = (lo + hi) / 2;
    let val = 1.0;
    for (const r of baseReturns) {
      const shifted = Math.max(-99.9, r + mid);
      val *= 1 + shifted / 100;
    }
    const cagr = val > 0 ? (Math.pow(val, 1 / baseReturns.length) - 1) * 100 : -100;
    if (cagr < targetCagr) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function getSeriesMaxDrawdown(values: number[]): number {
  let peak = values[0] || 100;
  let maxDD = 0;
  for (const v of values) {
    if (v > peak) peak = v;
    const dd = peak > 0 ? ((peak - v) / peak) * 100 : 0;
    if (dd > maxDD) maxDD = dd;
  }
  return maxDD;
}

export function totalInvested(
  init: number,
  monthly: number,
  years: number,
  stepUp: number,
  milestones: SimulatorMilestoneConfig[] = [],
) {
  let total = init;
  const fullYears = Math.floor(years);
  const partialMonth = (years - fullYears) * 12;
  for (let y = 0; y < fullYears; y++) {
    total += monthly * 12 * Math.pow(1 + stepUp / 100, y);
    for (const m of milestones) {
      if (m.year === y + 1 && m.amount > 0) total += m.amount;
    }
  }
  if (partialMonth > 0) {
    total += monthly * partialMonth * Math.pow(1 + stepUp / 100, fullYears);
  }
  return total;
}

export function getInflationCagr(rates: number[]): number {
  if (!rates.length) return 2.5;
  let val = 1.0;
  for (const r of rates) val *= 1 + r / 100;
  return (Math.pow(val, 1 / rates.length) - 1) * 100;
}

export function getScenarioInflationRates(
  scenarioId: ScenarioId,
  onsetYear: number,
  length = 51,
  customTargetCagr?: number,
): number[] {
  const normalRates = INFLATION_RATES.normal;
  const scenRates = INFLATION_RATES[scenarioId] || normalRates;
  const onsetIndex = Math.max(0, onsetYear - 1);

  const rawRates20: number[] = [];
  for (let y = 0; y < 20; y++) {
    if (scenarioId === "normal") {
      rawRates20.push(normalRates[y]);
    } else if (y < onsetIndex) {
      rawRates20.push(normalRates[y]);
    } else {
      const idx = Math.min(19, y - onsetIndex);
      rawRates20.push(scenRates[idx]);
    }
  }

  let shift = 0;
  if (customTargetCagr !== undefined) {
    shift = findShiftForCagr(rawRates20, customTargetCagr);
  }

  const out: number[] = [];
  for (let y = 0; y < length; y++) {
    const base = y < 20 ? rawRates20[y] : rawRates20[19];
    out.push(Math.round(Math.max(0, base + shift) * 10) / 10);
  }
  return out;
}

export function getInflationFactor(
  scenarioId: ScenarioId,
  onsetYear: number,
  years: number,
  customTargetCagr?: number,
): number {
  if (years <= 0) return 1;
  const rates = getScenarioInflationRates(scenarioId, onsetYear, Math.max(20, Math.ceil(years)), customTargetCagr);
  const fullYears = Math.floor(years);
  const frac = years - fullYears;
  let factor = 1.0;
  for (let y = 0; y < fullYears; y++) {
    factor *= 1 + rates[y] / 100;
  }
  if (frac > 0) {
    const r = rates[fullYears] ?? rates[rates.length - 1];
    factor *= Math.pow(1 + r / 100, frac);
  }
  return factor;
}

export function realValue(
  nominal: number,
  scenarioId: ScenarioId,
  onsetYear: number,
  years: number,
  customTargetCagr?: number,
): number {
  const factor = getInflationFactor(scenarioId, onsetYear, years, customTargetCagr);
  return factor > 0 ? nominal / factor : nominal;
}

export function getScenarioReturns(
  scenarioId: ScenarioId,
  assetKey: AssetKey,
  onsetYear: number,
  length = 20,
  btcScenario: BtcScenarioId = "base",
): number[] {
  if (assetKey === "btc" && btcScenario !== "auto" && BTC_CSV_SCENARIOS[btcScenario]) {
    const csvReturns = BTC_CSV_SCENARIOS[btcScenario];
    return Array.from({ length }, (_, y) => csvReturns[Math.min(y, csvReturns.length - 1)]);
  }

  const normalReturns = R.normal[assetKey] || Array(20).fill(5);
  const scenReturns = R[scenarioId]?.[assetKey] || normalReturns;
  const onsetIndex = Math.max(0, onsetYear - 1);

  const out: number[] = [];
  for (let y = 0; y < length; y++) {
    if (scenarioId === "normal") {
      out.push(normalReturns[Math.min(y, 19)]);
    } else if (y < onsetIndex) {
      out.push(normalReturns[Math.min(y, 19)]);
    } else {
      const idx = Math.min(19, y - onsetIndex);
      out.push(scenReturns[idx]);
    }
  }
  return out;
}

export function getFxReturnForYear(
  fxMode: SimulatorFxMode,
  yearIndex: number,
  scenarioId: ScenarioId,
  onsetYear: number,
): number {
  const fxConfig = FX_MODES.find((f) => f.id === fxMode);
  if (!fxConfig) return 0;
  if (fxMode === "crisis_fx") {
    const targetIdx = scenarioId === "normal" ? 2 : Math.max(0, onsetYear - 1);
    if (yearIndex === targetIdx) return 12.0;
    return 2.0;
  }
  return fxConfig.annualPct;
}

function getEffectiveYearReturn(
  baseReturnPct: number,
  isUsdAsset: boolean,
  fxMode: SimulatorFxMode,
  yearIndex: number,
  scenarioId: ScenarioId,
  onsetYear: number,
): number {
  if (!isUsdAsset || fxMode === "flat") return baseReturnPct;
  const fxPct = getFxReturnForYear(fxMode, yearIndex, scenarioId, onsetYear);
  return ((1 + baseReturnPct / 100) * (1 + fxPct / 100) - 1) * 100;
}

function rebalanceBalances(
  balances: Record<AssetKey, number>,
  targetWeights: WeightMap,
  total: number,
  mode: SimulatorRebalanceMode,
) {
  if (mode === "none" || total <= 0) return;

  if (mode === "annual") {
    for (const a of ASSETS) {
      balances[a.key] = total * ((targetWeights[a.key] || 0) / 100);
    }
    return;
  }

  if (mode === "threshold") {
    let maxDrift = 0;
    for (const a of ASSETS) {
      const currentPct = (balances[a.key] / total) * 100;
      const targetPct = targetWeights[a.key] || 0;
      const drift = Math.abs(currentPct - targetPct);
      if (drift > maxDrift) maxDrift = drift;
    }
    if (maxDrift >= 5) {
      for (const a of ASSETS) {
        balances[a.key] = total * ((targetWeights[a.key] || 0) / 100);
      }
    }
  }
}

export type ScenarioSeriesRow = {
  year: number;
  portfolio: number;
  weightsSnapshot: Record<AssetKey, number>;
  [assetKey: string]: number | Record<AssetKey, number>;
};

export function calcScenarioSeries(
  init: number,
  monthly: number,
  stepUp: number,
  weights: WeightMap,
  customReturns: Partial<WeightMap>,
  scenarioId: ScenarioId,
  onsetYear: number,
  length = 51,
  btcScenario: BtcScenarioId = "base",
  rebalanceMode: SimulatorRebalanceMode = "annual",
  fxMode: SimulatorFxMode = "flat",
  milestones: SimulatorMilestoneConfig[] = [],
): ScenarioSeriesRow[] {
  const balances: Record<AssetKey, number> = {};
  const assetReturnsList: Record<AssetKey, number[]> = {};

  ASSETS.forEach((a) => {
    balances[a.key] = init * ((weights[a.key] || 0) / 100);
    const baseRet = getScenarioReturns(scenarioId, a.key, onsetYear, length, btcScenario);
    const customCagr = customReturns[a.key];

    if (customCagr !== undefined) {
      const baseRet20 = getScenarioReturns(scenarioId, a.key, onsetYear, 20, btcScenario);
      const shift = findShiftForCagr(baseRet20, customCagr);
      assetReturnsList[a.key] = baseRet.map((r) => Math.max(-99.9, r + shift));
    } else {
      assetReturnsList[a.key] = baseRet;
    }
  });

  const makeRow = (y: number): ScenarioSeriesRow => {
    let total = 0;
    const row: Record<string, number | Record<AssetKey, number>> = { year: y };
    for (const a of ASSETS) {
      total += balances[a.key];
      row[a.key] = balances[a.key];
    }
    const weightsSnapshot: Record<AssetKey, number> = {};
    for (const a of ASSETS) {
      weightsSnapshot[a.key] = total > 0 ? Math.round((balances[a.key] / total) * 1000) / 10 : weights[a.key] || 0;
    }
    row.portfolio = total;
    row.weightsSnapshot = weightsSnapshot;
    return row as ScenarioSeriesRow;
  };

  const results: ScenarioSeriesRow[] = [makeRow(0)];

  for (let y = 1; y < length; y++) {
    const yearIdx = y - 1;
    const annualDca = monthly * 12 * Math.pow(1 + stepUp / 100, yearIdx);

    // Grow each asset & contribute DCA
    for (const a of ASSETS) {
      const w = (weights[a.key] || 0) / 100;
      const rawR = assetReturnsList[a.key][yearIdx] ?? assetReturnsList[a.key][assetReturnsList[a.key].length - 1];
      const effR = getEffectiveYearReturn(rawR, a.isUsdDenominated, fxMode, yearIdx, scenarioId, onsetYear);
      const r = effR / 100;
      const contrib = annualDca * w;
      const monthlyRate = r > -1 ? Math.pow(1 + r, 1 / 12) - 1 : -0.1;
      const monthlyContrib = contrib / 12;

      let dcaEndVal = 0;
      if (Math.abs(monthlyRate) < 1e-6) {
        dcaEndVal = contrib;
      } else {
        dcaEndVal = monthlyContrib * ((Math.pow(1 + monthlyRate, 12) - 1) / monthlyRate) * (1 + monthlyRate);
      }

      balances[a.key] = Math.max(0, balances[a.key] * (1 + r) + dcaEndVal);
    }

    // Apply one-time cashflow milestones at end of year y
    const yearEvents = milestones.filter((m) => m.year === y && m.amount !== 0);
    for (const ev of yearEvents) {
      if (ev.amount > 0) {
        for (const a of ASSETS) {
          balances[a.key] += ev.amount * ((weights[a.key] || 0) / 100);
        }
      } else {
        const curTotal = ASSETS.reduce((s, a) => s + balances[a.key], 0);
        const withdrawal = Math.min(curTotal, Math.abs(ev.amount));
        if (curTotal > 0 && withdrawal > 0) {
          const ratio = (curTotal - withdrawal) / curTotal;
          for (const a of ASSETS) {
            balances[a.key] *= ratio;
          }
        }
      }
    }

    const total = ASSETS.reduce((s, a) => s + balances[a.key], 0);
    rebalanceBalances(balances, weights, total, rebalanceMode);
    results.push(makeRow(y));
  }

  return results;
}

export function calcPureSeries(
  weights: WeightMap,
  scenario: ScenarioId,
  onsetYear: number,
  customReturns: Partial<WeightMap> = {},
  length = 21,
  btcScenario: BtcScenarioId = "base",
  rebalanceMode: SimulatorRebalanceMode = "annual",
  fxMode: SimulatorFxMode = "flat",
) {
  const balances: Record<AssetKey, number> = {};
  const assetReturnsList: Record<AssetKey, number[]> = {};

  ASSETS.forEach((a) => {
    balances[a.key] = weights[a.key] || 0;
    const baseRet = getScenarioReturns(scenario, a.key, onsetYear, length - 1, btcScenario);
    const customCagr = customReturns[a.key];
    if (customCagr !== undefined) {
      const baseRet20 = getScenarioReturns(scenario, a.key, onsetYear, 20, btcScenario);
      const shift = findShiftForCagr(baseRet20, customCagr);
      assetReturnsList[a.key] = baseRet.map((r) => Math.max(-99.9, r + shift));
    } else {
      assetReturnsList[a.key] = baseRet;
    }
  });

  const out: { year: number; value: number }[] = [{ year: 0, value: 100 }];

  for (let y = 1; y < length; y++) {
    const yearIdx = y - 1;
    let total = 0;
    for (const a of ASSETS) {
      const rawR = assetReturnsList[a.key][yearIdx] ?? assetReturnsList[a.key][assetReturnsList[a.key].length - 1];
      const effR = getEffectiveYearReturn(rawR, a.isUsdDenominated, fxMode, yearIdx, scenario, onsetYear);
      balances[a.key] = Math.max(0, balances[a.key] * (1 + effR / 100));
      total += balances[a.key];
    }
    rebalanceBalances(balances, weights, total, rebalanceMode);
    out.push({ year: y, value: Math.round(total * 10) / 10 });
  }
  return out;
}

export function getMetrics(series: { year: number; value: number }[]) {
  const vals = series.map((s) => s.value);
  const start = vals[0] || 100;
  const end = vals[vals.length - 1] || start;
  const n = Math.max(1, vals.length - 1);
  const cagr = start > 0 ? (Math.pow(end / start, 1 / n) - 1) * 100 : 0;
  const maxDD = getSeriesMaxDrawdown(vals);
  return {
    y5: series[5]?.value ?? end,
    y10: series[10]?.value ?? end,
    y20: end,
    mult: (end / start).toFixed(2),
    cagr: cagr.toFixed(1),
    maxDD: maxDD.toFixed(1),
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// DETERMINISTIC SEEDED MONTE CARLO ENGINE
// ══════════════════════════════════════════════════════════════════════════════
function createSeededRng(seed: number) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalRandom(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export type MonteCarloBandPoint = {
  year: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
};

export type MonteCarloResult = {
  bands: MonteCarloBandPoint[];
  fireProbabilities: Record<number, number>; // horizon -> % chance of reaching inflated FIRE target
  medianFinal: number;
};

export function runMonteCarloSimulation({
  init,
  monthly,
  stepUp,
  weights,
  customReturns,
  scenarioId,
  onsetYear,
  years,
  btcScenario,
  rebalanceMode,
  fxMode,
  milestones,
  fireNumber,
  customInflation,
  simulations = 320,
}: {
  init: number;
  monthly: number;
  stepUp: number;
  weights: WeightMap;
  customReturns: Partial<WeightMap>;
  scenarioId: ScenarioId;
  onsetYear: number;
  years: number;
  btcScenario: BtcScenarioId;
  rebalanceMode: SimulatorRebalanceMode;
  fxMode: SimulatorFxMode;
  milestones: SimulatorMilestoneConfig[];
  fireNumber: number;
  customInflation?: number;
  simulations?: number;
}): MonteCarloResult {
  const activeAssets = ASSETS.filter((a) => (weights[a.key] || 0) > 0);
  const length = years + 1;

  if (activeAssets.length === 0) {
    return {
      bands: Array.from({ length }, (_, y) => ({ year: y, p10: init, p25: init, p50: init, p75: init, p90: init })),
      fireProbabilities: { 10: 0, 15: 0, 20: 0, 30: 0 },
      medianFinal: init,
    };
  }

  // Deterministic seed derived from inputs so identical parameters never flicker
  const seedBase =
    Math.round(init * 7 + monthly * 13 + stepUp * 17 + onsetYear * 31) ^
    activeAssets.reduce((acc, a, i) => acc + Math.round((weights[a.key] || 0) * (i + 3)), 0);
  const rng = createSeededRng(seedBase + 2026);

  // Precompute base expected return paths
  const expectedPaths: Record<AssetKey, number[]> = {};
  for (const a of activeAssets) {
    const baseRet = getScenarioReturns(scenarioId, a.key, onsetYear, years, btcScenario);
    const customCagr = customReturns[a.key];
    if (customCagr !== undefined) {
      const baseRet20 = getScenarioReturns(scenarioId, a.key, onsetYear, 20, btcScenario);
      const shift = findShiftForCagr(baseRet20, customCagr);
      expectedPaths[a.key] = baseRet.map((r) => Math.max(-95, r + shift));
    } else {
      expectedPaths[a.key] = baseRet;
    }
  }

  // Inflation targets at key horizons for FIRE success probability
  const fireCheckHorizons = [10, 15, 20, 30];
  const inflatedTargets: Record<number, number> = {};
  for (const h of fireCheckHorizons) {
    inflatedTargets[h] = fireNumber > 0 ? fireNumber * getInflationFactor(scenarioId, onsetYear, h, customInflation) : 0;
  }

  const pathsByYear: number[][] = Array.from({ length }, () => []);
  const fireSuccessCounts: Record<number, number> = { 10: 0, 15: 0, 20: 0, 30: 0 };

  for (let sim = 0; sim < simulations; sim++) {
    const balances: Record<AssetKey, number> = {};
    for (const a of activeAssets) {
      balances[a.key] = init * ((weights[a.key] || 0) / 100);
    }
    pathsByYear[0].push(init);

    for (let y = 1; y < length; y++) {
      const yearIdx = y - 1;
      const annualDca = monthly * 12 * Math.pow(1 + stepUp / 100, yearIdx);

      // Correlated market factor shocks: equity/risk-on vs defensive/gold vs bond
      const zGlobal = normalRandom(rng);
      const zRates = normalRandom(rng);
      const zGold = normalRandom(rng);

      for (const a of activeAssets) {
        const w = (weights[a.key] || 0) / 100;
        const baseR = expectedPaths[a.key][yearIdx] ?? expectedPaths[a.key][expectedPaths[a.key].length - 1];
        const meanR = getEffectiveYearReturn(baseR, a.isUsdDenominated, fxMode, yearIdx, scenarioId, onsetYear);
        const sigma = a.annualVolatility / 100;
        const zIdio = normalRandom(rng);

        let zCorr = zIdio;
        if (a.corrGroup === "equity" || a.corrGroup === "tech") {
          zCorr = 0.78 * zGlobal + Math.sqrt(1 - 0.78 * 0.78) * zIdio;
        } else if (a.corrGroup === "crypto") {
          zCorr = 0.48 * zGlobal + Math.sqrt(1 - 0.48 * 0.48) * zIdio;
        } else if (a.corrGroup === "gold") {
          zCorr = -0.15 * zGlobal + 0.65 * zGold + 0.74 * zIdio;
        } else if (a.corrGroup === "bond_long") {
          zCorr = -0.25 * zGlobal + 0.75 * zRates + 0.61 * zIdio;
        } else if (a.corrGroup === "commodity") {
          zCorr = 0.35 * zGold + 0.25 * zGlobal + 0.9 * zIdio;
        }

        // Lognormal-style annual shock around expected mean return
        const muLog = Math.log(Math.max(0.05, 1 + meanR / 100)) - 0.5 * sigma * sigma;
        const realizedR = Math.max(-0.85, Math.exp(muLog + sigma * zCorr) - 1);

        const contrib = annualDca * w;
        balances[a.key] = Math.max(0, balances[a.key] * (1 + realizedR) + contrib * (1 + realizedR * 0.5));
      }

      const yearEvents = milestones.filter((m) => m.year === y && m.amount !== 0);
      for (const ev of yearEvents) {
        if (ev.amount > 0) {
          for (const a of activeAssets) balances[a.key] += ev.amount * ((weights[a.key] || 0) / 100);
        } else {
          const curTotal = activeAssets.reduce((s, a) => s + balances[a.key], 0);
          const withdrawal = Math.min(curTotal, Math.abs(ev.amount));
          if (curTotal > 0 && withdrawal > 0) {
            const ratio = (curTotal - withdrawal) / curTotal;
            for (const a of activeAssets) balances[a.key] *= ratio;
          }
        }
      }

      const total = activeAssets.reduce((s, a) => s + balances[a.key], 0);
      if (rebalanceMode === "annual" && total > 0) {
        for (const a of activeAssets) balances[a.key] = total * ((weights[a.key] || 0) / 100);
      } else if (rebalanceMode === "threshold" && total > 0) {
        let maxDrift = 0;
        for (const a of activeAssets) {
          const drift = Math.abs((balances[a.key] / total) * 100 - (weights[a.key] || 0));
          if (drift > maxDrift) maxDrift = drift;
        }
        if (maxDrift >= 5) {
          for (const a of activeAssets) balances[a.key] = total * ((weights[a.key] || 0) / 100);
        }
      }

      pathsByYear[y].push(total);
      if (fireCheckHorizons.includes(y) && fireNumber > 0 && total >= inflatedTargets[y]) {
        fireSuccessCounts[y] += 1;
      }
    }
  }

  const percentile = (sorted: number[], p: number) => {
    if (sorted.length === 0) return 0;
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
    return Math.round(sorted[idx] * 10) / 10;
  };

  const bands: MonteCarloBandPoint[] = pathsByYear.map((vals, y) => {
    const sorted = [...vals].sort((a, b) => a - b);
    return {
      year: y,
      p10: percentile(sorted, 0.1),
      p25: percentile(sorted, 0.25),
      p50: percentile(sorted, 0.5),
      p75: percentile(sorted, 0.75),
      p90: percentile(sorted, 0.9),
    };
  });

  const fireProbabilities: Record<number, number> = {};
  for (const h of fireCheckHorizons) {
    fireProbabilities[h] = fireNumber > 0 ? Math.round((fireSuccessCounts[h] / simulations) * 100) : 0;
  }

  return {
    bands,
    fireProbabilities,
    medianFinal: bands[bands.length - 1]?.p50 ?? init,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// PORTFOLIO HEALTH & RISK SCORE
// ══════════════════════════════════════════════════════════════════════════════
export type PortfolioHealthScore = {
  grade: "A+" | "A" | "B+" | "B" | "C" | "D";
  overall: number;
  diversification: number;
  inflationHedge: number;
  crisisResilience: number;
  riskAdjusted: number;
  estimatedVolatility: number;
  sharpeLike: number;
};

export function calcPortfolioHealth(
  weights: WeightMap,
  effectiveCagr: number,
  onsetYear: number,
  btcScenario: BtcScenarioId,
  rebalanceMode: SimulatorRebalanceMode,
  fxMode: SimulatorFxMode,
): PortfolioHealthScore {
  const active = ASSETS.filter((a) => (weights[a.key] || 0) > 0);
  if (active.length === 0) {
    return {
      grade: "D",
      overall: 0,
      diversification: 0,
      inflationHedge: 0,
      crisisResilience: 0,
      riskAdjusted: 0,
      estimatedVolatility: 0,
      sharpeLike: 0,
    };
  }

  // 1. Diversification: Herfindahl index across assets & asset groups
  const hhi = active.reduce((s, a) => {
    const w = (weights[a.key] || 0) / 100;
    return s + w * w;
  }, 0);
  const effN = hhi > 0 ? 1 / hhi : 1;
  const groupsUsed = new Set(active.map((a) => a.group)).size;
  const maxSingle = Math.max(...active.map((a) => weights[a.key] || 0));
  const concentrationPenalty = maxSingle > 70 ? (maxSingle - 70) * 1.1 : 0;
  const diversification = Math.max(
    10,
    Math.min(100, Math.round(effN * 14 + groupsUsed * 9 - concentrationPenalty)),
  );

  // 2. Inflation Hedge exposure
  const hedgeWeighted = active.reduce((s, a) => s + ((weights[a.key] || 0) / 100) * a.inflationHedgeWeight, 0);
  const inflationHedge = Math.max(10, Math.min(100, Math.round(hedgeWeighted * 115)));

  // 3. Crisis Resilience (average/worst MaxDD across Mild, Stagflasi, Dalio)
  const crisisIds: ScenarioId[] = ["mild", "stagflasi", "dalio"];
  const drawdowns = crisisIds.map((sid) => {
    const ser = calcPureSeries(weights, sid, onsetYear, {}, 21, btcScenario, rebalanceMode, fxMode);
    return getSeriesMaxDrawdown(ser.map((p) => p.value));
  });
  const worstDd = Math.max(...drawdowns);
  const crisisResilience = Math.max(10, Math.min(100, Math.round(105 - worstDd * 1.45)));

  // 4. Risk-Adjusted Return (Sharpe-like)
  // Account for simple diversification dampening (correlation < 1)
  const weightedVol = active.reduce((s, a) => s + ((weights[a.key] || 0) / 100) * a.annualVolatility, 0);
  const diversificationDampener = Math.max(0.68, 1 - (groupsUsed - 1) * 0.055);
  const estimatedVolatility = Math.round(weightedVol * diversificationDampener * 10) / 10;
  const riskFreeRate = 3.8;
  const sharpeLike = estimatedVolatility > 0 ? (effectiveCagr - riskFreeRate) / estimatedVolatility : 0;
  const riskAdjusted = Math.max(10, Math.min(100, Math.round(35 + sharpeLike * 95)));

  const overall = Math.round(
    diversification * 0.25 + inflationHedge * 0.25 + crisisResilience * 0.25 + riskAdjusted * 0.25,
  );

  let grade: PortfolioHealthScore["grade"] = "C";
  if (overall >= 88) grade = "A+";
  else if (overall >= 78) grade = "A";
  else if (overall >= 68) grade = "B+";
  else if (overall >= 58) grade = "B";
  else if (overall >= 45) grade = "C";
  else grade = "D";

  return {
    grade,
    overall,
    diversification,
    inflationHedge,
    crisisResilience,
    riskAdjusted,
    estimatedVolatility,
    sharpeLike: Math.round(sharpeLike * 100) / 100,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// HISTORICAL STRESS TEST REPLAY
// ══════════════════════════════════════════════════════════════════════════════
export type StressTestResult = {
  id: string;
  name: string;
  period: string;
  desc: string;
  color: string;
  path: number[]; // base 100 at year 0..3
  maxDrawdownPct: number;
  endValuePct: number;
  estimatedRecoveryYears: string;
};

export function runHistoricalStressTests(weights: WeightMap): StressTestResult[] {
  return HISTORICAL_STRESS_TESTS.map((test) => {
    const path = [100];
    const balances: Record<AssetKey, number> = {};
    for (const a of ASSETS) balances[a.key] = weights[a.key] || 0;

    for (let y = 0; y < 3; y++) {
      let total = 0;
      for (const a of ASSETS) {
        const ret = test.yearlyReturns[a.key]?.[y] ?? 0;
        balances[a.key] = Math.max(0, balances[a.key] * (1 + ret / 100));
        total += balances[a.key];
      }
      // Annual rebalance inside stress window
      if (total > 0) {
        for (const a of ASSETS) balances[a.key] = total * ((weights[a.key] || 0) / 100);
      }
      path.push(Math.round(total * 10) / 10);
    }

    const maxDrawdownPct = Math.round(getSeriesMaxDrawdown(path) * 10) / 10;
    const endValuePct = path[path.length - 1];
    let estimatedRecoveryYears = "Pulih < 3 thn";
    if (endValuePct < 75) estimatedRecoveryYears = "~5–7 thn";
    else if (endValuePct < 90) estimatedRecoveryYears = "~3–5 thn";
    else if (endValuePct < 100) estimatedRecoveryYears = "~3–4 thn";

    return {
      id: test.id,
      name: test.name,
      period: test.period,
      desc: test.desc,
      color: test.color,
      path,
      maxDrawdownPct,
      endValuePct,
      estimatedRecoveryYears,
    };
  });
}

// ══════════════════════════════════════════════════════════════════════════════
// FIRE MILESTONES & RETIREMENT DRAWDOWN SIMULATOR
// ══════════════════════════════════════════════════════════════════════════════
export type FireMilestoneStatus = {
  key: "coast" | "lean" | "regular" | "fat";
  label: string;
  targetToday: number;
  yearReached: number | null;
  progressPct: number;
};

export function calcFireMilestones(
  series51: ScenarioSeriesRow[],
  fireNumber: number,
  effectiveCagr: number,
  scenarioId: ScenarioId,
  onsetYear: number,
  customInflation?: number,
): FireMilestoneStatus[] {
  const currentVal = series51[0]?.portfolio ?? 0;
  const coastHorizon = 20;
  const realReturnRate = Math.max(0.01, (effectiveCagr - (customInflation ?? 2.5)) / 100);
  const coastTarget = fireNumber > 0 ? fireNumber / Math.pow(1 + realReturnRate, coastHorizon) : 0;

  const definitions: Array<{ key: FireMilestoneStatus["key"]; label: string; target: number }> = [
    { key: "coast", label: "Coast FIRE (20 Thn)", target: coastTarget },
    { key: "lean", label: "Lean FIRE (70%)", target: fireNumber * 0.7 },
    { key: "regular", label: "Regular FIRE (100%)", target: fireNumber },
    { key: "fat", label: "Fat FIRE (150%)", target: fireNumber * 1.5 },
  ];

  return definitions.map((def) => {
    let yearReached: number | null = null;
    if (def.target > 0) {
      for (let y = 0; y < series51.length; y++) {
        const inflatedTarget =
          def.key === "coast"
            ? def.target * getInflationFactor(scenarioId, onsetYear, y, customInflation)
            : def.target * getInflationFactor(scenarioId, onsetYear, y, customInflation);
        if (series51[y].portfolio >= inflatedTarget) {
          yearReached = y;
          break;
        }
      }
    }
    const progressPct = def.target > 0 ? Math.min(100, (currentVal / def.target) * 100) : 0;
    return {
      key: def.key,
      label: def.label,
      targetToday: def.target,
      yearReached,
      progressPct,
    };
  });
}

export type RetirementDrawdownPoint = {
  retireYear: number;
  baseBalance: number;
  sequenceShockBalance: number;
  annualWithdrawal: number;
};

export function calcRetirementDrawdown({
  startingBalance,
  withdrawalRate,
  effectiveCagr,
  inflationRate,
  years = 30,
}: {
  startingBalance: number;
  withdrawalRate: number;
  effectiveCagr: number;
  inflationRate: number;
  years?: number;
}): {
  points: RetirementDrawdownPoint[];
  baseSurvives: boolean;
  shockSurvives: boolean;
} {
  const points: RetirementDrawdownPoint[] = [];
  let baseBal = startingBalance;
  let shockBal = startingBalance;
  const initialWithdrawal = startingBalance * (withdrawalRate / 100);

  points.push({
    retireYear: 0,
    baseBalance: Math.round(baseBal * 10) / 10,
    sequenceShockBalance: Math.round(shockBal * 10) / 10,
    annualWithdrawal: Math.round(initialWithdrawal * 10) / 10,
  });

  const baseR = effectiveCagr / 100;
  const infR = inflationRate / 100;

  for (let y = 1; y <= years; y++) {
    const withdrawal = initialWithdrawal * Math.pow(1 + infR, y - 1);
    // Sequence-of-returns shock: -20% in year 1, -12% in year 2, then normal effectiveCagr
    const shockR = y === 1 ? -0.2 : y === 2 ? -0.12 : baseR;

    baseBal = Math.max(0, (baseBal - withdrawal) * (1 + baseR));
    shockBal = Math.max(0, (shockBal - withdrawal) * (1 + shockR));

    points.push({
      retireYear: y,
      baseBalance: Math.round(baseBal * 10) / 10,
      sequenceShockBalance: Math.round(shockBal * 10) / 10,
      annualWithdrawal: Math.round(withdrawal * 10) / 10,
    });
  }

  return {
    points,
    baseSurvives: baseBal > 0,
    shockSurvives: shockBal > 0,
  };
}

export function fmtJuta(value: number) {
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toLocaleString("id-ID", { maximumFractionDigits: 2 })} M`;
  return `${Math.round(value).toLocaleString("id-ID")} jt`;
}

export function fmtCurrency(value: number) {
  return `Rp ${fmtJuta(value)}`;
}

export function fmtPct(v: number) {
  return `${v.toFixed(1)}%`;
}
