import Papa from "papaparse";
import { isUnlockedTheme, type AppTheme } from "@/lib/themes";

export const CSV_METADATA_COLUMNS = [
  "active",
  "label",
  "asset",
  "liquidity",
  "risk_factor",
  "account_category",
  "asset_medium",
  "platform",
  "investment_type",
  "notes",
] as const;

const CSV_HOLDING_ID_COLUMN = "holding_id";

export type MasterKey = string;

export const holdingFieldByMasterKey: Record<string, string> = {
  assets: "asset",
  platforms: "platform",
  labels: "label",
  accountCategories: "accountCategory",
  investmentTypes: "investmentType",
  assetMediums: "assetMedium",
  riskFactors: "riskFactor",
  liquidities: "liquidity",
};

export function getHoldingLabels(settings: any): Array<{ id: string; name: string }> {
  return settings?.holdingLabels || [
    { id: "labels", name: "Labels" },
    { id: "accountCategories", name: "Account categories" },
    { id: "investmentTypes", name: "Investment types" },
    { id: "assetMediums", name: "Asset mediums" },
    { id: "riskFactors", name: "Risk factors" },
    { id: "liquidities", name: "Liquidities" },
  ];
}

export type PriceSourceType =
  | "auto"
  | "fiat_fx"
  | "manual"
  | "coingecko"
  | "coinmarketcap"
  | "binance_public"
  | "twelve_data"
  | "alpha_vantage"
  | "finnhub"
  | "metals_dev"
  | "yahoo_finance";

export type MasterItem = {
  id: string;
  name: string;
  symbol?: string;
  type?: string;
  priceSource?: PriceSourceType;
  priceTicker?: string;
  priceUnit?: "toz" | "g" | "kg";
};

export type Holding = {
  id: string;
  active: boolean;
  label: string;
  asset: string;
  assetSymbol: string;
  assetType: string;
  liquidity: string;
  riskFactor: string;
  accountCategory: string;
  assetMedium: string;
  platform: string;
  investmentType: string;
  notes: string;
  source: "manual" | "binance" | "okx" | "mexc" | "ibkr" | "wallet" | "bitcoin" | "etoro";
  externalId?: string;
  autoPortfolioAssetId?: string;
};

export type HoldingSnapshot = {
  holdingId: string;
  amount: number;
  price: number;
  value: number;
  useCalculated: boolean;
};

export type AutoPortfolioPlatform = "binance" | "okx" | "mexc" | "ibkr" | "wallet" | "bitcoin" | "etoro";

export type AutoPortfolioConnection = {
  id: string;
  platform: AutoPortfolioPlatform;
  label: string;
  status: "active" | "pending" | "error";
  isVerified: boolean;
  hasCredentials: boolean;
  lastSyncedAt?: string;
  lastError?: string;
  createdAt: string;
  publicAddress?: string;
  network?: string;
  baseUrl?: string;
  flexQueryId?: string;
};

export type AutoPortfolioAsset = {
  id: string;
  connectionId: string;
  platform: AutoPortfolioPlatform;
  assetType: string;
  symbol: string;
  name: string;
  quantity: number;
  currentPrice: number;
  value: number;
  syncedAt: string;
};

export type Snapshot = {
  id: string;
  date: string;
  notes: string;
  totalValue: number;
  lines: HoldingSnapshot[];
};

export type IncomeSource = {
  id: string;
  name: string;
  description: string;
  showOnDashboard: boolean;
};

export type ExpenseCategory = {
  id: string;
  name: string;
  description: string;
  isPortfolioCashflow: boolean;
  showOnDashboard: boolean;
};

export type CashflowLine = {
  id: string;
  sourceId?: string;
  categoryId?: string;
  name: string;
  amount: number;
};

export type CashflowRecord = {
  id: string;
  year: number;
  month: number;
  notes: string;
  incomes: CashflowLine[];
  allocations: CashflowLine[];
};

export type PortfolioCashflowPoint = {
  time: string;
  value: number;
  monthlyValue: number;
};

export type SimulatorPresetConfig = {
  id: string;
  label: string;
  desc?: string;
  color?: string;
  weights: Record<string, number>;
};

export type SimulatorCapitalConfig = {
  init: number;
  monthly: number;
  stepUp: number;
};

export type SimulatorFireConfig = {
  fireTarget: number;
  withdrawalRate: number;
};

export type SimulatorRebalanceMode = "annual" | "threshold" | "none";
export type SimulatorFxMode = "flat" | "historical" | "high_dep" | "crisis_fx";

export type SimulatorMilestoneConfig = {
  id: string;
  year: number;
  amount: number;
  label: string;
};

export type SimulatorSettings = {
  presetOverrides: Record<string, Record<string, number>>;
  customPresets: SimulatorPresetConfig[];
  scenarioReturns: Record<string, Record<string, number>>;
  scenarioInflation: Record<string, number>;
  capital?: SimulatorCapitalConfig;
  fire?: SimulatorFireConfig;
  rebalanceMode?: SimulatorRebalanceMode;
  fxMode?: SimulatorFxMode;
  milestones?: SimulatorMilestoneConfig[];
};

export const emptySimulatorSettings = (): SimulatorSettings => ({
  presetOverrides: {},
  customPresets: [],
  scenarioReturns: {},
  scenarioInflation: {},
});

function cleanNumericRecord(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const num = Number(value);
    if (Number.isFinite(num)) {
      out[key] = num;
    }
  }
  return out;
}

function cleanNestedNumericRecord(raw: unknown): Record<string, Record<string, number>> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, Record<string, number>> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const cleaned = cleanNumericRecord(value);
    if (Object.keys(cleaned).length > 0) {
      out[key] = cleaned;
    }
  }
  return out;
}

export function normalizeQuickNotes(raw: unknown): QuickNote[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const now = new Date().toISOString();
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => {
      const text = String(item.text ?? "").trim();
      const id = String(item.id ?? "").trim() || `note_${crypto.randomUUID()}`;
      return {
        id,
        text,
        pinned: Boolean(item.pinned),
        done: Boolean(item.done),
        createdAt: String(item.createdAt ?? now),
        updatedAt: String(item.updatedAt ?? item.createdAt ?? now),
      };
    })
    .filter((note) => {
      if (!note.text || seen.has(note.id)) return false;
      seen.add(note.id);
      return true;
    });
}

export function normalizeSimulatorSettings(raw: unknown): SimulatorSettings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const customPresetsRaw = Array.isArray(input.customPresets) ? input.customPresets : [];
  const customPresets: SimulatorPresetConfig[] = customPresetsRaw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      id: String(item.id ?? "").trim(),
      label: String(item.label ?? "").trim(),
      desc: item.desc ? String(item.desc) : undefined,
      color: item.color ? String(item.color) : undefined,
      weights: cleanNumericRecord(item.weights),
    }))
    .filter((item) => item.id && item.label);

  const capitalRaw = input.capital && typeof input.capital === "object" ? (input.capital as Record<string, unknown>) : null;
  const capital: SimulatorCapitalConfig | undefined =
    capitalRaw &&
    Number.isFinite(Number(capitalRaw.init)) &&
    Number.isFinite(Number(capitalRaw.monthly)) &&
    Number.isFinite(Number(capitalRaw.stepUp))
      ? {
          init: Math.max(0, Number(capitalRaw.init)),
          monthly: Math.max(0, Number(capitalRaw.monthly)),
          stepUp: Math.max(0, Number(capitalRaw.stepUp)),
        }
      : undefined;

  const fireRaw = input.fire && typeof input.fire === "object" ? (input.fire as Record<string, unknown>) : null;
  const fire: SimulatorFireConfig | undefined =
    fireRaw &&
    Number.isFinite(Number(fireRaw.fireTarget)) &&
    Number.isFinite(Number(fireRaw.withdrawalRate))
      ? {
          fireTarget: Math.max(0, Number(fireRaw.fireTarget)),
          withdrawalRate: Math.max(0.1, Number(fireRaw.withdrawalRate)),
        }
      : undefined;

  const rebalanceModeRaw = String(input.rebalanceMode ?? "");
  const rebalanceMode: SimulatorRebalanceMode | undefined =
    rebalanceModeRaw === "annual" || rebalanceModeRaw === "threshold" || rebalanceModeRaw === "none"
      ? rebalanceModeRaw
      : undefined;

  const fxModeRaw = String(input.fxMode ?? "");
  const fxMode: SimulatorFxMode | undefined =
    fxModeRaw === "flat" || fxModeRaw === "historical" || fxModeRaw === "high_dep" || fxModeRaw === "crisis_fx"
      ? fxModeRaw
      : undefined;

  const milestonesRaw = Array.isArray(input.milestones) ? input.milestones : null;
  const milestones: SimulatorMilestoneConfig[] | undefined = milestonesRaw
    ? milestonesRaw
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
        .map((item) => ({
          id: String(item.id ?? "").trim(),
          year: Math.max(1, Math.min(50, Math.round(Number(item.year ?? 1)))),
          amount: Number(item.amount ?? 0),
          label: String(item.label ?? "").trim(),
        }))
        .filter((item) => item.id && Number.isFinite(item.amount) && item.amount !== 0)
    : undefined;

  return {
    presetOverrides: cleanNestedNumericRecord(input.presetOverrides),
    customPresets,
    scenarioReturns: cleanNestedNumericRecord(input.scenarioReturns),
    scenarioInflation: cleanNumericRecord(input.scenarioInflation),
    ...(capital ? { capital } : {}),
    ...(fire ? { fire } : {}),
    ...(rebalanceMode ? { rebalanceMode } : {}),
    ...(fxMode ? { fxMode } : {}),
    ...(milestones && milestones.length > 0 ? { milestones } : {}),
  };
}

export type QuickNote = {
  id: string;
  text: string;
  pinned?: boolean;
  done?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AutoSnapshotFrequency = "weekly" | "biweekly" | "monthly" | "disabled";
export const DEFAULT_AUTO_SNAPSHOT_FREQUENCY: AutoSnapshotFrequency = "biweekly";

export function normalizeAutoSnapshotFrequency(raw: unknown): AutoSnapshotFrequency {
  if (raw === "weekly" || raw === "biweekly" || raw === "monthly" || raw === "disabled") {
    return raw;
  }
  return DEFAULT_AUTO_SNAPSHOT_FREQUENCY;
}

export type DssNewsRegion = "all" | "global" | "id";

export type DssNewsSettings = {
  region: DssNewsRegion;
  cacheTtlMinutes: 15 | 30 | 60;
  enableRss: boolean;
  customTopics: string[];
  enabledProviders: {
    finnhub: boolean;
    alphaVantage: boolean;
    marketaux: boolean;
    gnews: boolean;
  };
};

export const DEFAULT_DSS_NEWS_SETTINGS = (): DssNewsSettings => ({
  region: "all",
  cacheTtlMinutes: 15,
  enableRss: true,
  customTopics: [],
  enabledProviders: {
    finnhub: false,
    alphaVantage: false,
    marketaux: false,
    gnews: false,
  },
});

export function normalizeDssNewsSettings(raw: unknown): DssNewsSettings {
  const defaults = DEFAULT_DSS_NEWS_SETTINGS();
  if (!raw || typeof raw !== "object") return defaults;
  const obj = raw as Record<string, unknown>;
  const rawRegion = String(obj.region ?? "");
  const region: DssNewsRegion = rawRegion === "global" || rawRegion === "id" || rawRegion === "all" ? rawRegion : "all";
  const rawTtl = Number(obj.cacheTtlMinutes);
  const cacheTtlMinutes: 15 | 30 | 60 = rawTtl === 30 || rawTtl === 60 ? rawTtl : 15;
  const customTopics = Array.isArray(obj.customTopics)
    ? Array.from(new Set(obj.customTopics.map((t) => String(t ?? "").trim()).filter(Boolean))).slice(0, 12)
    : [];
  const rawProviders =
    obj.enabledProviders && typeof obj.enabledProviders === "object"
      ? (obj.enabledProviders as Record<string, unknown>)
      : {};
  return {
    region,
    cacheTtlMinutes,
    enableRss: obj.enableRss === undefined ? true : Boolean(obj.enableRss),
    customTopics,
    enabledProviders: {
      finnhub: Boolean(rawProviders.finnhub),
      alphaVantage: Boolean(rawProviders.alphaVantage),
      marketaux: Boolean(rawProviders.marketaux),
      gnews: Boolean(rawProviders.gnews),
    },
  };
}

export type PortfolioData = {
  profile: {
    displayName: string;
    email: string;
    currency: "IDR";
  };
  settings: {
    theme?: AppTheme;
    priceServices: {
      alphaVantageApiKey: string;
      finnhubApiKey: string;
      metalsDevApiKey: string;
      coinGeckoApiKey: string;
      coinMarketCapApiKey: string;
      twelveDataApiKey: string;
      marketTileSymbols: string[];
    };
    weeklyReminderEnabled: boolean;
    autoSnapshotFrequency: AutoSnapshotFrequency;
    ai: {
      enabled: boolean;
      provider: "gemini" | "claude" | "openai" | "disabled";
      apiKey: string;
      model: string;
      apiKeys?: {
        gemini?: string;
        claude?: string;
        openai?: string;
      };
      models?: {
        gemini?: string;
        claude?: string;
        openai?: string;
      };
      promptTemplate: string;
    };
    dss: {
      targetAllocations: Record<string, number>;
      rebalanceThresholds: Record<string, number>;
      riskWarningThreshold: number;
      rebalanceDimension?: string;
      news?: DssNewsSettings;
    };
    holdingLabels?: Array<{ id: string; name: string }>;
    mcp?: {
      enabled: boolean;
      apiKey: string;
    };
    simulator?: SimulatorSettings;
    holdingsColumnOrder?: string[];
    quickNotes?: QuickNote[];
  };
  shareTokens: Array<{
    token: string;
    label: string;
    createdAt: string;
    expiresAt?: string;
    active: boolean;
    hideValues?: boolean;
    lastPublishedAt?: string;
  }>;
  holdings: Holding[];
  snapshots: Snapshot[];
  autoPortfolio: {
    connections: AutoPortfolioConnection[];
    assets: AutoPortfolioAsset[];
  };
  cashflow: {
    incomeSources: IncomeSource[];
    expenseCategories: ExpenseCategory[];
    records: CashflowRecord[];
  };
  masters: Record<string, MasterItem[]>;
};

export const DEFAULT_ALPHA_VANTAGE_API_KEY = "GFMO4SK60GRB17HH";
export const DEFAULT_FINNHUB_API_KEY = "d8080lhr01qq9ln2ua70d8080lhr01qq9ln2ua7g";
export const DEFAULT_METALS_DEV_API_KEY = "BBMW6VAL0PDVM02FBIBO7272FBIBO";
export const DEFAULT_COINGECKO_API_KEY = "CG-wpg7DzyKxV5jfLegWZPymQqe";
export const DEFAULT_COINMARKETCAP_API_KEY = "b036e5a40e704f609cdc24e797ddad32";

export const masterKeys: string[] = [
  "assets",
  "platforms",
  "labels",
  "accountCategories",
  "investmentTypes",
  "assetMediums",
  "riskFactors",
  "liquidities",
];

export const emptyPortfolio = (): PortfolioData => ({
  profile: { displayName: "Aegis User", email: "local@aegis.dev", currency: "IDR" },
  settings: {
    theme: undefined,
    priceServices: {
      alphaVantageApiKey: DEFAULT_ALPHA_VANTAGE_API_KEY,
      finnhubApiKey: DEFAULT_FINNHUB_API_KEY,
      metalsDevApiKey: DEFAULT_METALS_DEV_API_KEY,
      coinGeckoApiKey: DEFAULT_COINGECKO_API_KEY,
      coinMarketCapApiKey: DEFAULT_COINMARKETCAP_API_KEY,
      twelveDataApiKey: "",
      marketTileSymbols: ["VWRA", "PAXG", "BTC"],
    },
    weeklyReminderEnabled: false,
    autoSnapshotFrequency: DEFAULT_AUTO_SNAPSHOT_FREQUENCY,
    ai: {
      enabled: false,
      provider: "disabled",
      apiKey: "",
      model: "gemini-3.8-flash",
      apiKeys: {
        gemini: "",
        claude: "",
        openai: "",
      },
      models: {
        gemini: "gemini-3.8-flash",
        claude: "claude-sonnet-5-5",
        openai: "gpt-5",
      },
      promptTemplate:
        "Analisa portofolio ini dalam Bahasa Indonesia. Fokus pada kekuatan, kelemahan, risiko konsentrasi, rebalancing, dan DCA bulan ini.",
    },
    dss: {
      targetAllocations: {},
      rebalanceThresholds: {},
      riskWarningThreshold: 35,
      rebalanceDimension: "accountCategories",
      news: DEFAULT_DSS_NEWS_SETTINGS(),
    },
    holdingLabels: [
      { id: "labels", name: "Labels" },
      { id: "accountCategories", name: "Account categories" },
      { id: "investmentTypes", name: "Investment types" },
      { id: "assetMediums", name: "Asset mediums" },
      { id: "riskFactors", name: "Risk factors" },
      { id: "liquidities", name: "Liquidities" },
    ],
    mcp: {
      enabled: true,
      apiKey: "",
    },
    simulator: emptySimulatorSettings(),
  },
  shareTokens: [],
  holdings: [],
  snapshots: [],
  autoPortfolio: {
    connections: [],
    assets: [],
  },
  cashflow: {
    incomeSources: [],
    expenseCategories: [],
    records: [],
  },
  masters: {
    assets: [
      { id: "bitcoin", name: "Bitcoin", symbol: "BTC", type: "crypto", priceSource: "coingecko", priceTicker: "bitcoin" },
      { id: "voo", name: "VOO", symbol: "VOO", type: "stock", priceSource: "finnhub", priceTicker: "VOO" },
      { id: "usd", name: "USD", symbol: "USD", type: "currency", priceSource: "fiat_fx", priceTicker: "USD" },
      { id: "gld", name: "GLD", symbol: "GLD", type: "commodity", priceSource: "finnhub", priceTicker: "GLD" },
    ],
    platforms: [
      { id: "ibkr", name: "IBKR" },
      { id: "binance", name: "Binance" },
      { id: "okx", name: "OKX" },
      { id: "etoro", name: "Etoro" },
    ],
    labels: [
      { id: "cash", name: "Cash" },
      { id: "equity", name: "Equity" },
      { id: "bond", name: "Bond" },
      { id: "crypto", name: "Crypto" },
    ],
    accountCategories: [],
    investmentTypes: [
      { id: "deposito", name: "Deposito" },
      { id: "exchange-earn", name: "Exchange Earn" },
      { id: "liquidity-provider", name: "Liquidity Provider" },
    ],
    assetMediums: [
      { id: "rupiah", name: "Rupiah" },
      { id: "usd-dollar", name: "USD Dollar" },
      { id: "bitcoin", name: "Bitcoin" },
      { id: "gold", name: "Gold" },
    ],
    riskFactors: [
      { id: "very-low-risk", name: "Very Low Risk" },
      { id: "low-risk", name: "Low Risk" },
      { id: "medium-risk", name: "Medium Risk" },
      { id: "high-risk", name: "High Risk" },
      { id: "very-high-risk", name: "Very High Risk" },
    ],
    liquidities: [
      { id: "low", name: "Low" },
      { id: "medium", name: "Medium" },
      { id: "high", name: "High" },
    ],
  },
});

export type DisplayCurrency = "IDR" | "USD";
export const DEFAULT_USD_IDR_RATE = 16_500;

export const formatCurrency = (
  value: number,
  currency: DisplayCurrency = "IDR",
  usdIdrRate = DEFAULT_USD_IDR_RATE,
) => {
  const safeVal = Number.isFinite(value) ? value : 0;
  if (currency === "USD") {
    const rate = Number.isFinite(usdIdrRate) && usdIdrRate > 0 ? usdIdrRate : DEFAULT_USD_IDR_RATE;
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safeVal / rate);
  }
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(safeVal);
};

export function formatCompactCurrency(
  value: number,
  currency: DisplayCurrency = "IDR",
  usdIdrRate = DEFAULT_USD_IDR_RATE,
): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  if (currency === "USD") {
    const rate = Number.isFinite(usdIdrRate) && usdIdrRate > 0 ? usdIdrRate : DEFAULT_USD_IDR_RATE;
    const usd = safeVal / rate;
    const abs = Math.abs(usd);
    const sign = usd < 0 ? "-" : "";
    if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
    if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(2)}K`;
    return formatCurrency(safeVal, "USD", rate);
  }

  const abs = Math.abs(safeVal);
  const sign = safeVal < 0 ? "-" : "";
  if (abs >= 1_000_000_000_000) return `${sign}Rp ${(abs / 1_000_000_000_000).toFixed(2).replace(".", ",")} T`;
  if (abs >= 1_000_000_000) return `${sign}Rp ${(abs / 1_000_000_000).toFixed(2).replace(".", ",")} M`;
  if (abs >= 1_000_000) return `${sign}Rp ${(abs / 1_000_000).toFixed(2).replace(".", ",")} Jt`;
  return formatCurrency(safeVal, "IDR");
}

export const formatNumber = (value: number) =>
  new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(
    Number.isFinite(value) ? value : 0,
  );

export function dateIdToIso(value: string) {
  const [day, month, year] = value.split("/").map(Number);
  if (!day || !month || !year) return "";
  return `${year.toString().padStart(4, "0")}-${month.toString().padStart(2, "0")}-${day
    .toString()
    .padStart(2, "0")}`;
}

export function isoToDateId(value: string) {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

function slug(value: string) {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "item"
  );
}

function uniqueMasterId(baseId: string, usedIds: Set<string>) {
  const cleanBaseId = slug(baseId);
  if (!usedIds.has(cleanBaseId)) {
    usedIds.add(cleanBaseId);
    return cleanBaseId;
  }

  let suffix = 2;
  let candidate = `${cleanBaseId}-${suffix}`;
  while (usedIds.has(candidate)) {
    suffix += 1;
    candidate = `${cleanBaseId}-${suffix}`;
  }
  usedIds.add(candidate);
  return candidate;
}

export function normalizePortfolioData(data: PortfolioData): PortfolioData {
  const defaults = emptyPortfolio();
  const holdingLabels = getHoldingLabels(data.settings);
  const activeMasterKeys = ["assets", "platforms", ...holdingLabels.map((l) => l.id)];
  
  const masters = activeMasterKeys.reduce(
    (nextMasters, key) => {
      const usedIds = new Set<string>();
      const usedNames = new Set<string>();
      nextMasters[key] = (data.masters[key] ?? []).reduce<MasterItem[]>((items, item) => {
        const name = String(item.name ?? "").trim();
        const normalizedName = name.toLowerCase();
        if (!name || usedNames.has(normalizedName)) return items;
        usedNames.add(normalizedName);
        items.push({
          ...item,
          id: uniqueMasterId(item.id || name, usedIds),
          name,
          symbol: item.symbol ? String(item.symbol).trim() : "",
          type: item.type ? String(item.type).trim() : "",
          priceSource:
            item.priceSource === "fiat_fx" ||
            item.priceSource === "manual" ||
            item.priceSource === "coingecko" ||
            item.priceSource === "coinmarketcap" ||
            item.priceSource === "binance_public" ||
            item.priceSource === "twelve_data" ||
            item.priceSource === "alpha_vantage" ||
            item.priceSource === "finnhub" ||
            item.priceSource === "metals_dev" ||
            item.priceSource === "yahoo_finance"
              ? item.priceSource
              : "auto",
          priceTicker: item.priceTicker ? String(item.priceTicker).trim() : (item.symbol ? String(item.symbol).trim() : ""),
          priceUnit: item.priceUnit === "g" || item.priceUnit === "kg" ? item.priceUnit : "toz",
        });
        return items;
      }, []);
      return nextMasters;
    },
    {} as Record<string, MasterItem[]>,
  );

  return {
    ...data,
    autoPortfolio: {
      connections: (data.autoPortfolio?.connections ?? []).map((connection) => ({
        id: String(connection.id ?? crypto.randomUUID()),
        platform: ["binance", "okx", "mexc", "ibkr", "wallet", "bitcoin", "etoro"].includes(String(connection.platform))
          ? connection.platform
          : "binance",
        label: String(connection.label ?? ""),
        status: ["active", "pending", "error"].includes(String(connection.status))
          ? connection.status
          : "pending",
        isVerified: Boolean(connection.isVerified),
        hasCredentials: Boolean(connection.hasCredentials),
        lastSyncedAt: connection.lastSyncedAt ? String(connection.lastSyncedAt) : undefined,
        lastError: connection.lastError ? String(connection.lastError) : undefined,
        createdAt: String(connection.createdAt ?? new Date().toISOString()),
        publicAddress: connection.publicAddress ? String(connection.publicAddress) : undefined,
        network: connection.network ? String(connection.network) : undefined,
        baseUrl: connection.baseUrl ? String(connection.baseUrl) : undefined,
        flexQueryId: connection.flexQueryId ? String(connection.flexQueryId).trim() : undefined,
      })),
      assets: (data.autoPortfolio?.assets ?? []).map((asset) => ({
        id: String(asset.id ?? crypto.randomUUID()),
        connectionId: String(asset.connectionId ?? ""),
        platform: ["binance", "okx", "mexc", "ibkr", "wallet", "bitcoin", "etoro"].includes(String(asset.platform)) ? asset.platform : "binance",
        assetType: String(asset.assetType ?? "spot"),
        symbol: String(asset.symbol ?? "").trim().toUpperCase(),
        name: String(asset.name ?? ""),
        quantity: Number(asset.quantity ?? 0),
        currentPrice: Number(asset.currentPrice ?? 0),
        value: Number(asset.value ?? 0),
        syncedAt: String(asset.syncedAt ?? new Date().toISOString()),
      })),
    },
    cashflow: {
      incomeSources: (data.cashflow?.incomeSources ?? []).map((source) => ({
        id: String(source.id ?? crypto.randomUUID()),
        name: String(source.name ?? ""),
        description: String(source.description ?? ""),
        showOnDashboard: source.showOnDashboard ?? true,
      })).filter((source) => source.name.trim()),
      expenseCategories: (data.cashflow?.expenseCategories ?? []).map((category) => ({
        id: String(category.id ?? crypto.randomUUID()),
        name: String(category.name ?? ""),
        description: String(category.description ?? ""),
        isPortfolioCashflow: Boolean(category.isPortfolioCashflow),
        showOnDashboard: category.showOnDashboard ?? true,
      })).filter((category) => category.name.trim()),
      records: (data.cashflow?.records ?? []).map((record) => ({
        id: String(record.id ?? crypto.randomUUID()),
        year: Number(record.year ?? new Date().getFullYear()),
        month: Number(record.month ?? new Date().getMonth() + 1),
        notes: String(record.notes ?? ""),
        incomes: (record.incomes ?? []).map((line) => ({
          id: String(line.id ?? crypto.randomUUID()),
          sourceId: line.sourceId ? String(line.sourceId) : undefined,
          name: String(line.name ?? ""),
          amount: Number(line.amount ?? 0),
        })),
        allocations: (record.allocations ?? []).map((line) => ({
          id: String(line.id ?? crypto.randomUUID()),
          categoryId: line.categoryId ? String(line.categoryId) : undefined,
          name: String(line.name ?? ""),
          amount: Number(line.amount ?? 0),
        })),
      })),
    },
    settings: {
      ...defaults.settings,
      ...(data.settings ?? {}),
      theme: isUnlockedTheme(data.settings?.theme) ? data.settings.theme : undefined,
      priceServices: {
        ...defaults.settings.priceServices,
        ...(data.settings?.priceServices ?? {}),
        finnhubApiKey: String(data.settings?.priceServices?.finnhubApiKey ?? defaults.settings.priceServices.finnhubApiKey),
        metalsDevApiKey: String(data.settings?.priceServices?.metalsDevApiKey ?? defaults.settings.priceServices.metalsDevApiKey),
        coinGeckoApiKey: String(data.settings?.priceServices?.coinGeckoApiKey ?? defaults.settings.priceServices.coinGeckoApiKey),
        coinMarketCapApiKey: String(data.settings?.priceServices?.coinMarketCapApiKey ?? defaults.settings.priceServices.coinMarketCapApiKey),
        twelveDataApiKey: String(data.settings?.priceServices?.twelveDataApiKey ?? defaults.settings.priceServices.twelveDataApiKey),
        marketTileSymbols: Array.isArray(data.settings?.priceServices?.marketTileSymbols)
          ? data.settings.priceServices.marketTileSymbols.map(String).map((symbol) => symbol.trim().toUpperCase()).filter(Boolean)
          : defaults.settings.priceServices.marketTileSymbols,
      },
      weeklyReminderEnabled: Boolean(data.settings?.weeklyReminderEnabled ?? defaults.settings.weeklyReminderEnabled),
      autoSnapshotFrequency: normalizeAutoSnapshotFrequency(data.settings?.autoSnapshotFrequency),
      ai: (() => {
        const rawAi = data.settings?.ai;
        const provider = ["gemini", "claude", "openai", "disabled"].includes(String(rawAi?.provider))
          ? rawAi!.provider
          : defaults.settings.ai.provider;
        const legacyKey = String(rawAi?.apiKey ?? "");
        const legacyModel = String(rawAi?.model ?? defaults.settings.ai.model);
        const apiKeys = {
          gemini: String(rawAi?.apiKeys?.gemini ?? (provider === "gemini" ? legacyKey : "")),
          claude: String(rawAi?.apiKeys?.claude ?? (provider === "claude" ? legacyKey : "")),
          openai: String(rawAi?.apiKeys?.openai ?? (provider === "openai" ? legacyKey : "")),
        };
        const models = {
          gemini: String(rawAi?.models?.gemini || (provider === "gemini" && legacyModel ? legacyModel : "gemini-3.8-flash")),
          claude: String(rawAi?.models?.claude || (provider === "claude" && legacyModel ? legacyModel : "claude-sonnet-5-5")),
          openai: String(rawAi?.models?.openai || (provider === "openai" && legacyModel ? legacyModel : "gpt-5")),
        };
        const activeApiKey = provider !== "disabled" ? (apiKeys[provider] || legacyKey) : legacyKey;
        const activeModel = provider !== "disabled" ? (models[provider] || legacyModel) : legacyModel;
        return {
          ...defaults.settings.ai,
          ...(rawAi ?? {}),
          enabled: Boolean(rawAi?.enabled ?? defaults.settings.ai.enabled),
          provider,
          apiKey: activeApiKey,
          model: activeModel,
          apiKeys,
          models,
          promptTemplate: String(rawAi?.promptTemplate ?? defaults.settings.ai.promptTemplate),
        };
      })(),
      dss: {
        ...defaults.settings.dss,
        ...(data.settings?.dss ?? {}),
        targetAllocations: { ...(data.settings?.dss?.targetAllocations ?? {}) },
        rebalanceThresholds: { ...(data.settings?.dss?.rebalanceThresholds ?? {}) },
        riskWarningThreshold: Number(data.settings?.dss?.riskWarningThreshold ?? defaults.settings.dss.riskWarningThreshold),
        rebalanceDimension: String(data.settings?.dss?.rebalanceDimension ?? defaults.settings.dss.rebalanceDimension),
        news: normalizeDssNewsSettings(data.settings?.dss?.news),
      },
      holdingLabels: Array.isArray(data.settings?.holdingLabels)
        ? data.settings.holdingLabels.map((l) => ({ id: String(l.id), name: String(l.name) }))
        : defaults.settings.holdingLabels,
      simulator: normalizeSimulatorSettings(data.settings?.simulator),
      holdingsColumnOrder: Array.isArray(data.settings?.holdingsColumnOrder)
        ? Array.from(new Set(data.settings.holdingsColumnOrder.map(String).map((id) => id.trim()).filter(Boolean)))
        : undefined,
      quickNotes: normalizeQuickNotes(data.settings?.quickNotes),
    },
    shareTokens: (data.shareTokens ?? []).map((token) => ({
      token: String(token.token ?? ""),
      label: String(token.label ?? "Read-only share link"),
      createdAt: String(token.createdAt ?? new Date().toISOString()),
      expiresAt: token.expiresAt ? String(token.expiresAt) : undefined,
      active: Boolean(token.active ?? true),
      hideValues: Boolean(token.hideValues ?? false),
      lastPublishedAt: token.lastPublishedAt ? String(token.lastPublishedAt) : undefined,
    })).filter((token) => token.token.trim()),
    masters,
  };
}

function holdingKey(row: Pick<Holding, "label" | "asset" | "platform" | "investmentType">) {
  return [row.label, row.asset, row.platform, row.investmentType].map(slug).join("__");
}

function sourceFromPlatform(platform: string): Holding["source"] {
  const value = platform.toLowerCase();
  if (value.includes("binance")) return "binance";
  if (value.includes("okx")) return "okx";
  if (value.includes("mexc")) return "mexc";
  if (value.includes("ibkr")) return "ibkr";
  if (value.includes("bitcoin") || value === "btc") return "bitcoin";
  if (value.includes("wallet")) return "wallet";
  if (value.includes("etoro")) return "etoro";
  return "manual";
}

function guessAssetType(asset: string, investmentType: string, medium: string) {
  const joined = `${asset} ${investmentType} ${medium}`.toLowerCase();
  if (joined.includes("cash") || joined.includes("rupiah") || joined.includes("dollar")) return "Cash";
  if (joined.includes("crypto") || joined.includes("bitcoin") || joined.includes("token")) return "Crypto";
  if (joined.includes("gold") || joined.includes("emas")) return "Gold";
  if (joined.includes("stock") || joined.includes("etf")) return "Stock";
  return investmentType || "Other";
}

function numberCell(value: unknown) {
  const raw = String(value ?? "").replace(/\uFEFF/g, "").trim();
  if (raw === "") return null;

  let normalized = raw;
  if (raw.includes(",") && raw.includes(".")) {
    normalized = raw.replace(/\./g, "").replace(",", ".");
  } else if (raw.includes(",")) {
    normalized = raw.replace(",", ".");
  } else {
    const dotCount = (raw.match(/\./g) ?? []).length;
    if (dotCount > 1) {
      normalized = raw.replace(/\./g, "");
    } else if (dotCount === 1) {
      const [left, right] = raw.split(".");
      if (/^\d+$/.test(left + right) && right.length === 3) {
        normalized = left + right;
      }
    }
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function pushUnique(items: MasterItem[], name: string, extra: Partial<MasterItem> = {}) {
  const cleanName = name.trim();
  if (!cleanName) return;
  if (!items.some((item) => item.name.toLowerCase() === cleanName.toLowerCase())) {
    items.push({
      id: uniqueMasterId(cleanName, new Set(items.map((item) => item.id))),
      name: cleanName,
      symbol: "",
      type: "",
      priceSource: "auto",
      priceTicker: "",
      priceUnit: "toz",
      ...extra,
    });
  }
}

function clonePortfolioData(data: PortfolioData): PortfolioData {
  return {
    ...data,
    profile: { ...data.profile },
    settings: {
      ...data.settings,
      priceServices: {
        ...data.settings.priceServices,
        marketTileSymbols: [...data.settings.priceServices.marketTileSymbols],
      },
      ai: {
        ...data.settings.ai,
        ...(data.settings.ai.apiKeys ? { apiKeys: { ...data.settings.ai.apiKeys } } : {}),
        ...(data.settings.ai.models ? { models: { ...data.settings.ai.models } } : {}),
      },
      dss: {
        ...data.settings.dss,
        targetAllocations: { ...data.settings.dss.targetAllocations },
        rebalanceThresholds: { ...data.settings.dss.rebalanceThresholds },
        news: normalizeDssNewsSettings(data.settings.dss.news),
      },
      ...(data.settings.holdingsColumnOrder
        ? { holdingsColumnOrder: [...data.settings.holdingsColumnOrder] }
        : {}),
    },
    shareTokens: data.shareTokens.map((token) => ({ ...token })),
    holdings: data.holdings.map((holding) => ({ ...holding })),
    snapshots: data.snapshots.map((snapshot) => ({
      ...snapshot,
      lines: snapshot.lines.map((line) => ({ ...line })),
    })),
    autoPortfolio: {
      connections: data.autoPortfolio.connections.map((connection) => ({ ...connection })),
      assets: data.autoPortfolio.assets.map((asset) => ({ ...asset })),
    },
    cashflow: {
      incomeSources: data.cashflow.incomeSources.map((source) => ({ ...source })),
      expenseCategories: data.cashflow.expenseCategories.map((category) => ({ ...category })),
      records: data.cashflow.records.map((record) => ({
        ...record,
        incomes: record.incomes.map((line) => ({ ...line })),
        allocations: record.allocations.map((line) => ({ ...line })),
      })),
    },
    masters: Object.keys(data.masters).reduce((masters, key) => {
      masters[key] = (data.masters[key] || []).map((item) => ({ ...item }));
      return masters;
    }, {} as Record<string, MasterItem[]>),
  };
}

type SnapshotColumn =
  | {
      kind: "legacy";
      iso: string;
      valueIndex: number;
    }
  | {
      kind: "detailed";
      iso: string;
      amountIndex?: number;
      priceIndex?: number;
      valueIndex?: number;
    };

function parseSnapshotColumns(header: string[]) {
  const detailedColumns = new Map<string, Extract<SnapshotColumn, { kind: "detailed" }>>();
  const legacyColumns: SnapshotColumn[] = [];

  header.forEach((label, index) => {
    const detailedMatch = /^(amount|price|value)_(\d{2}\/\d{2}\/\d{4})$/i.exec(label);
    if (detailedMatch) {
      const [, field, dateId] = detailedMatch;
      const iso = dateIdToIso(dateId);
      if (!iso) return;
      const current = detailedColumns.get(iso) ?? { kind: "detailed", iso };
      if (field.toLowerCase() === "amount") current.amountIndex = index;
      if (field.toLowerCase() === "price") current.priceIndex = index;
      if (field.toLowerCase() === "value") current.valueIndex = index;
      detailedColumns.set(iso, current);
      return;
    }

    const iso = dateIdToIso(label);
    if (iso) {
      legacyColumns.push({ kind: "legacy", iso, valueIndex: index });
    }
  });

  return detailedColumns.size > 0
    ? Array.from(detailedColumns.values()).sort((a, b) => a.iso.localeCompare(b.iso))
    : legacyColumns.sort((a, b) => a.iso.localeCompare(b.iso));
}

function hasMetadataHeader(header: string[]) {
  // A CSV is considered to have portfolio metadata if it contains at least "asset" and "platform" columns,
  // which are the minimum required fields to identify or create a holding.
  const hasAsset = header.some((cell) => cell.toLowerCase() === "asset");
  const hasPlatform = header.some((cell) => cell.toLowerCase() === "platform");
  return hasAsset && hasPlatform;
}

function headerIndex(header: string[], column: string, fallbackIndex?: number) {
  const index = header.findIndex((cell) => cell.toLowerCase() === column.toLowerCase());
  return index >= 0 ? index : fallbackIndex;
}

function rowCell(row: string[], header: string[], column: string, fallbackIndex?: number) {
  const index = headerIndex(header, column, fallbackIndex);
  return index === undefined ? "" : row[index] ?? "";
}

function mergeImportedSnapshots(currentSnapshots: Snapshot[], importedSnapshots: Snapshot[]) {
  const snapshotsByDate = new Map(currentSnapshots.map((snapshot) => [snapshot.date, { ...snapshot, lines: snapshot.lines.map((line) => ({ ...line })) }]));

  importedSnapshots.forEach((importedSnapshot) => {
    if (importedSnapshot.lines.length === 0) return;
    const existing = snapshotsByDate.get(importedSnapshot.date);
    const linesByHolding = new Map(existing?.lines.map((line) => [line.holdingId, { ...line }]) ?? []);
    importedSnapshot.lines.forEach((line) => {
      linesByHolding.set(line.holdingId, { ...line });
    });
    const lines = Array.from(linesByHolding.values());
    snapshotsByDate.set(importedSnapshot.date, {
      id: existing?.id ?? importedSnapshot.id,
      date: importedSnapshot.date,
      notes: existing?.notes ?? importedSnapshot.notes,
      lines,
      totalValue: lines.reduce((sum, line) => sum + line.value, 0),
    });
  });

  return Array.from(snapshotsByDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function readSnapshotLine(row: string[], snapshotColumn: SnapshotColumn): Omit<HoldingSnapshot, "holdingId"> | null {
  if (snapshotColumn.kind === "legacy") {
    const value = numberCell(row[snapshotColumn.valueIndex]);
    return value === null ? null : { amount: value, price: 1, value, useCalculated: false };
  }

  const amount = snapshotColumn.amountIndex === undefined ? null : numberCell(row[snapshotColumn.amountIndex]);
  const price = snapshotColumn.priceIndex === undefined ? null : numberCell(row[snapshotColumn.priceIndex]);
  const explicitValue = snapshotColumn.valueIndex === undefined ? null : numberCell(row[snapshotColumn.valueIndex]);
  const calculatedValue = amount !== null && price !== null ? amount * price : null;
  const value = explicitValue ?? calculatedValue ?? amount;

  if (value === null) return null;

  return {
    amount: amount ?? value,
    price: price ?? (amount && amount !== 0 ? value / amount : 1),
    value,
    useCalculated: explicitValue === null && calculatedValue !== null,
  };
}

export function parsePortfolioCsv(csvText: string, existingData?: PortfolioData): PortfolioData {
  const parsed = Papa.parse<string[]>(csvText.replace(/^\uFEFF/, ""), {
    delimiter: ";",
    skipEmptyLines: "greedy",
  });
  const [rawHeader, ...rows] = parsed.data;
  if (!rawHeader) {
    throw new Error("CSV header tidak valid.");
  }

  const header = rawHeader.map((cell) => cell.replace(/^\uFEFF/, "").trim());
  const snapshotColumns = parseSnapshotColumns(header);
  const hasHoldingIdColumn = headerIndex(header, CSV_HOLDING_ID_COLUMN) !== undefined;
  const hasMetadataColumns = hasMetadataHeader(header);
  const isSnapshotInsert = hasHoldingIdColumn && snapshotColumns.length > 0 && !hasMetadataColumns;
  if (snapshotColumns.length === 0 || (!hasMetadataColumns && !isSnapshotInsert)) {
    throw new Error("CSV header tidak valid.");
  }
  const data = existingData ? clonePortfolioData(existingData) : emptyPortfolio();
  const holdingLabels = getHoldingLabels(data.settings);
  const importedHoldingsById = new Map<string, Holding>();
  const holdingsById = new Map(data.holdings.map((holding) => [holding.id, holding]));
  const holdingsByKey = new Map(data.holdings.map((holding) => [holdingKey(holding), holding]));
  const importedSnapshotsByDate = new Map<string, Snapshot>();

  snapshotColumns.forEach((snapshotColumn) => {
    if (snapshotColumn.iso) {
      importedSnapshotsByDate.set(snapshotColumn.iso, {
        id: `snapshot-${snapshotColumn.iso}`,
        date: snapshotColumn.iso,
        notes: "Imported from legacy Murub CSV",
        totalValue: 0,
        lines: [],
      });
    }
  });

  rows.forEach((row, rowIndex) => {
    const importedHoldingId = String(rowCell(row, header, CSV_HOLDING_ID_COLUMN) ?? "").trim();
    if (isSnapshotInsert && !importedHoldingId) return;

    const rowHolding: any = {
      active: String(rowCell(row, header, "active", 0) ?? "1").trim() !== "0",
      asset: String(rowCell(row, header, "asset", 2) ?? "").trim(),
      platform: String(rowCell(row, header, "platform", 7) ?? "").trim(),
      notes: String(rowCell(row, header, "notes", 9) ?? "").trim(),
    };

    holdingLabels.forEach((l) => {
      const field = holdingFieldByMasterKey[l.id] || l.id;
      const csvHeaderName = l.name.toLowerCase().replace(/\s+/g, "_");
      let val = String(rowCell(row, header, csvHeaderName) || rowCell(row, header, l.name) || "").trim();
      if (!val) {
        if (l.id === "labels") val = String(rowCell(row, header, "label", 1) ?? "").trim();
        else if (l.id === "liquidities") val = String(rowCell(row, header, "liquidity", 3) ?? "").trim();
        else if (l.id === "riskFactors") val = String(rowCell(row, header, "risk_factor", 4) ?? "").trim();
        else if (l.id === "accountCategories") val = String(rowCell(row, header, "account_category", 5) ?? "").trim();
        else if (l.id === "assetMediums") val = String(rowCell(row, header, "asset_medium", 6) ?? "").trim();
        else if (l.id === "investmentTypes") val = String(rowCell(row, header, "investment_type", 8) ?? "").trim();
      }
      rowHolding[field] = val;
    });

    const holding: Holding = {
      id: importedHoldingId || `holding-${rowIndex + 1}-${holdingKey(rowHolding)}`,
      ...rowHolding,
      assetSymbol: rowHolding.asset.toUpperCase().replace(/\s+/g, ""),
      assetType: guessAssetType(rowHolding.asset, rowHolding.investmentType || "", rowHolding.assetMedium || ""),
      source: sourceFromPlatform(rowHolding.platform),
    } as Holding;

    const key = holdingKey(holding);
    const canonicalHolding = importedHoldingId ? holdingsById.get(importedHoldingId) ?? (isSnapshotInsert ? undefined : holding) : holdingsByKey.get(key) ?? holding;
    if (!canonicalHolding) return;

    if (!holdingsById.has(canonicalHolding.id)) {
      holdingsById.set(canonicalHolding.id, canonicalHolding);
      holdingsByKey.set(key, canonicalHolding);
    }
    if (!importedHoldingsById.has(canonicalHolding.id)) {
      importedHoldingsById.set(canonicalHolding.id, canonicalHolding);
    }

    if (!isSnapshotInsert) {
      pushUnique(data.masters.assets, canonicalHolding.asset, {
        symbol: canonicalHolding.assetSymbol,
        type: canonicalHolding.assetType,
      });
      pushUnique(data.masters.platforms, canonicalHolding.platform);

      holdingLabels.forEach((l) => {
        const field = holdingFieldByMasterKey[l.id] || l.id;
        const val = (canonicalHolding as any)[field];
        if (val) {
          if (!data.masters[l.id]) {
            data.masters[l.id] = [];
          }
          pushUnique(data.masters[l.id], val);
        }
      });
    }

    snapshotColumns.forEach((snapshotColumn) => {
      const line = readSnapshotLine(row, snapshotColumn);
      const snapshot = importedSnapshotsByDate.get(snapshotColumn.iso);
      if (!line || !snapshot) return;
      snapshot.lines.push({
        holdingId: canonicalHolding.id,
        ...line,
      });
    });
  });

  data.holdings = Array.from(holdingsById.values());
  const importedSnapshots = Array.from(importedSnapshotsByDate.values())
    .map((snapshot) => {
      // Merge duplicate lines for the same holdingId to prevent batch write failures in Firestore
      const mergedLinesMap = new Map<string, HoldingSnapshot>();
      snapshot.lines.forEach((line) => {
        const existing = mergedLinesMap.get(line.holdingId);
        if (existing) {
          existing.amount += line.amount;
          existing.value += line.value;
          if (existing.amount > 0) {
            existing.price = existing.value / existing.amount;
          } else {
            existing.price = line.price || existing.price;
          }
        } else {
          mergedLinesMap.set(line.holdingId, { ...line });
        }
      });
      const lines = Array.from(mergedLinesMap.values());
      return {
        ...snapshot,
        lines,
        totalValue: lines.reduce((sum, line) => sum + line.value, 0),
      };
    })
    .filter((snapshot) => snapshot.lines.length > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  data.snapshots = existingData ? mergeImportedSnapshots(data.snapshots, importedSnapshots) : importedSnapshots;
  if (!existingData) {
    data.holdings = Array.from(importedHoldingsById.values());
  }

  return normalizePortfolioData(data);
}

export function exportPortfolioCsv(
  data: PortfolioData,
  selectedIds?: Set<string>,
  format: "legacy" | "detailed" = "legacy"
) {
  const snapshots = selectedIds && selectedIds.size > 0
    ? data.snapshots.filter((s) => selectedIds.has(s.id))
    : data.snapshots;

  const dates = snapshots.map((snapshot) => snapshot.date).sort();
  const holdingLabels = getHoldingLabels(data.settings);

  const rows = data.holdings.map((holding) => {
    const valuesByDate = new Map(
      snapshots.map((snapshot) => [
        snapshot.date,
        snapshot.lines.find((line) => line.holdingId === holding.id),
      ]),
    );
    const extraColumns = dates.flatMap((date) => {
      const line = valuesByDate.get(date);
      if (format === "detailed") {
        return [
          line?.amount !== undefined ? String(line.amount) : "",
          line?.price !== undefined ? String(line.price) : "",
          line?.value !== undefined ? String(Math.round(line.value)) : "",
        ];
      } else {
        return [line?.value === undefined ? "" : String(Math.round(line.value))];
      }
    });

    const metadataValues = [
      holding.active ? "1" : "0",
      holding.asset,
      holding.platform,
      holding.notes,
      ...holdingLabels.map((l) => {
        const field = holdingFieldByMasterKey[l.id] || l.id;
        return (holding as any)[field] || "";
      }),
    ];

    return [
      ...(format === "detailed" ? [holding.id] : []),
      ...metadataValues,
      ...extraColumns,
    ];
  });

  const metadataHeaders = [
    "active",
    "asset",
    "platform",
    "notes",
    ...holdingLabels.map((l) => l.name.toLowerCase().replace(/\s+/g, "_")),
  ];

  const fields = [
    ...(format === "detailed" ? [CSV_HOLDING_ID_COLUMN] : []),
    ...metadataHeaders,
    ...dates.flatMap((date) => {
      const dateId = isoToDateId(date);
      if (format === "detailed") {
        return [`amount_${dateId}`, `price_${dateId}`, `value_${dateId}`];
      } else {
        return [dateId];
      }
    }),
  ];

  return `\uFEFF${Papa.unparse(
    {
      fields,
      data: rows,
    },
    { delimiter: ";" },
  )}`;
}

export function latestSnapshot(data: PortfolioData) {
  return [...data.snapshots].sort((a, b) => b.date.localeCompare(a.date))[0];
}

export function previousSnapshot(data: PortfolioData, selectedDate: string) {
  return [...data.snapshots]
    .filter((snapshot) => snapshot.date < selectedDate)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
}

export function autoPortfolioAssetForHolding(data: PortfolioData, holding: Holding) {
  if (!holding.autoPortfolioAssetId) return undefined;
  return data.autoPortfolio.assets.find((asset) => asset.id === holding.autoPortfolioAssetId);
}

export function autoPortfolioAssetLabel(data: PortfolioData, asset: AutoPortfolioAsset) {
  const connection = data.autoPortfolio.connections.find((item) => item.id === asset.connectionId);
  const connectionLabel = connection?.label ? ` - ${connection.label}` : "";
  const name = asset.name && asset.name.toUpperCase() !== asset.symbol ? ` - ${asset.name}` : "";
  return `${asset.platform.toUpperCase()}${connectionLabel} / ${asset.symbol}${name} - ${formatCurrency(asset.value)}`;
}

function autoPortfolioLine(data: PortfolioData, holding: Holding): HoldingSnapshot | null {
  const asset = autoPortfolioAssetForHolding(data, holding);
  if (!asset) return null;
  const amount = Number(asset.quantity) || 0;
  const price = Number(asset.currentPrice) || (amount > 0 ? Number(asset.value) / amount : 0);
  return {
    holdingId: holding.id,
    amount,
    price,
    value: amount * price,
    useCalculated: true,
  };
}

export function defaultSnapshotLine(data: PortfolioData, holding: Holding, fallbackLine?: HoldingSnapshot): HoldingSnapshot {
  const autoLine = autoPortfolioLine(data, holding);
  if (autoLine) return autoLine;
  if (fallbackLine) {
    const amount = Number(fallbackLine.amount) || 0;
    const price = Number(fallbackLine.price) || 0;
    return {
      ...fallbackLine,
      value: fallbackLine.useCalculated ? amount * price : Number(fallbackLine.value) || 0,
    };
  }
  return {
    holdingId: holding.id,
    amount: 0,
    price: 0,
    value: 0,
    useCalculated: true,
  };
}

export function resolveCurrentHoldingLine(
  data: PortfolioData,
  holding: Holding,
  options: { snapshot?: Snapshot; livePrice?: number } = {},
): HoldingSnapshot {
  const snapshot = options.snapshot ?? latestSnapshot(data);
  const snapshotLine = snapshot?.lines.find((line) => line.holdingId === holding.id);
  const asset = autoPortfolioAssetForHolding(data, holding);
  const snapshotDate = snapshot?.date ?? "";
  const syncedDate = asset?.syncedAt ? asset.syncedAt.slice(0, 10) : "";
  const useAutoQuantity = Boolean(asset && syncedDate && (!snapshotDate || syncedDate > snapshotDate));
  const autoQuantity = Number(asset?.quantity ?? 0);
  const snapshotQuantity = Number(snapshotLine?.amount ?? 0);
  const amount = useAutoQuantity ? autoQuantity : snapshotQuantity;
  const autoPrice = Number(asset?.currentPrice ?? 0) || (autoQuantity > 0 ? Number(asset?.value ?? 0) / autoQuantity : 0);
  const snapshotPrice = Number(snapshotLine?.price ?? 0);
  const livePrice = Number(options.livePrice);
  const price = Number.isFinite(livePrice) && livePrice > 0
    ? livePrice
    : snapshotPrice > 0
      ? snapshotPrice
      : autoPrice;

  return {
    holdingId: holding.id,
    amount,
    price: Number.isFinite(price) ? price : 0,
    value: amount * (Number.isFinite(price) ? price : 0),
    useCalculated: true,
  };
}

export function buildSnapshotFromHoldings(
  data: PortfolioData,
  date: string,
  notes: string,
  baseSnapshot?: Snapshot,
  pricesBySymbol: Record<string, number> = {},
): Snapshot | null {
  const lines = data.holdings
    .filter((holding) => holding.active)
    .map((holding) => {
      const baseLine = baseSnapshot?.lines.find((line) => line.holdingId === holding.id);
      const amount = resolveSnapshotAmount(data, holding, date, baseSnapshot?.date, baseLine);
      const symbol = (holding.assetSymbol || holding.asset).trim().toUpperCase();
      const historicalPrice = Number(pricesBySymbol[symbol]);
      const price = Number.isFinite(historicalPrice) && historicalPrice > 0
        ? historicalPrice
        : Number(baseLine?.price ?? 0);
      return {
        holdingId: holding.id,
        amount,
        price,
        useCalculated: true,
        value: amount * price,
      };
    })
    .filter((line) => line.amount !== 0 || line.price !== 0 || line.value !== 0);

  if (lines.length === 0) return null;

  return {
    id: buildStableSnapshotId(date),
    date,
    notes,
    lines,
    totalValue: lines.reduce((sum, line) => sum + line.value, 0),
  };
}

function resolveSnapshotAmount(
  data: PortfolioData,
  holding: Holding,
  targetDate: string,
  baseDate?: string,
  baseLine?: HoldingSnapshot,
) {
  const asset = autoPortfolioAssetForHolding(data, holding);
  const syncedDate = asset?.syncedAt ? asset.syncedAt.slice(0, 10) : "";

  if (asset && syncedDate && (!baseDate || syncedDate > baseDate) && syncedDate <= targetDate) {
    return Number(asset.quantity) || 0;
  }

  return Number(baseLine?.amount ?? 0);
}

function buildStableSnapshotId(date: string) {
  return `snapshot-${date}-auto`;
}

function addDaysIso(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function addMonthsClampedIso(anchorIso: string, months: number) {
  const [yearStr, monthStr, dayStr] = anchorIso.split("-");
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  const day = Number(dayStr);
  const totalMonths = monthIndex + months;
  const targetYear = year + Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const targetDay = Math.min(day, lastDayOfTargetMonth);
  return new Date(Date.UTC(targetYear, targetMonth, targetDay)).toISOString().slice(0, 10);
}

export function stepAutoSnapshotDate(
  anchorIso: string,
  stepIndex: number,
  frequency: Exclude<AutoSnapshotFrequency, "disabled">,
) {
  if (frequency === "weekly") return addDaysIso(anchorIso, 7 * stepIndex);
  if (frequency === "biweekly") return addDaysIso(anchorIso, 14 * stepIndex);
  return addMonthsClampedIso(anchorIso, stepIndex);
}

export function autoSnapshotNoteForFrequency(frequency: Exclude<AutoSnapshotFrequency, "disabled">) {
  if (frequency === "weekly") return "auto weekly snapshot";
  if (frequency === "biweekly") return "auto 2-weekly snapshot";
  return "auto monthly snapshot";
}

export function getMissingAutoSnapshotDates(
  data: PortfolioData,
  frequency: AutoSnapshotFrequency = data.settings.autoSnapshotFrequency,
  today = new Date().toISOString().slice(0, 10),
): string[] {
  if (frequency === "disabled") return [];
  const sortedSnapshots = [...data.snapshots].sort((a, b) => a.date.localeCompare(b.date));
  const latestWithLines = [...sortedSnapshots].reverse().find((snapshot) => snapshot.lines.length > 0);
  if (!latestWithLines) return [];

  const existingDates = new Set(sortedSnapshots.map((snapshot) => snapshot.date));
  const dates: string[] = [];
  let stepIndex = 1;
  let nextDate = stepAutoSnapshotDate(latestWithLines.date, stepIndex, frequency);

  while (nextDate <= today && stepIndex <= 104) {
    if (!existingDates.has(nextDate)) dates.push(nextDate);
    stepIndex += 1;
    nextDate = stepAutoSnapshotDate(latestWithLines.date, stepIndex, frequency);
  }

  return dates;
}

export function ensureWeeklySnapshots(data: PortfolioData, today = new Date().toISOString().slice(0, 10)): PortfolioData {
  const frequency = normalizeAutoSnapshotFrequency(data.settings.autoSnapshotFrequency);
  if (frequency === "disabled") return data;

  const sortedSnapshots = [...data.snapshots].sort((a, b) => a.date.localeCompare(b.date));
  const latestWithLines = [...sortedSnapshots].reverse().find((snapshot) => snapshot.lines.length > 0);
  if (!latestWithLines) return data;

  const existingDates = new Set(sortedSnapshots.map((snapshot) => snapshot.date));
  const generated: Snapshot[] = [];
  let baseSnapshot = latestWithLines;
  let stepIndex = 1;
  let nextDate = stepAutoSnapshotDate(latestWithLines.date, stepIndex, frequency);

  while (nextDate <= today && stepIndex <= 104) {
    const existing = sortedSnapshots.find((snapshot) => snapshot.date === nextDate) ?? generated.find((snapshot) => snapshot.date === nextDate);
    if (existing) {
      baseSnapshot = existing;
    } else if (!existingDates.has(nextDate)) {
      const snapshot = buildSnapshotFromHoldings(data, nextDate, autoSnapshotNoteForFrequency(frequency), baseSnapshot);
      if (snapshot) {
        generated.push(snapshot);
        existingDates.add(nextDate);
        baseSnapshot = snapshot;
      }
    }

    stepIndex += 1;
    nextDate = stepAutoSnapshotDate(latestWithLines.date, stepIndex, frequency);
  }

  if (generated.length === 0) return data;
  return {
    ...data,
    snapshots: [...data.snapshots, ...generated].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

function missingHolding(holdingId: string): Holding {
  return {
    id: holdingId,
    active: false,
    label: "",
    asset: "Missing holding",
    assetSymbol: holdingId,
    assetType: "",
    liquidity: "",
    riskFactor: "",
    accountCategory: "Missing holding",
    assetMedium: "Missing holding",
    platform: "Missing holding",
    investmentType: "Missing holding",
    notes: "This holding is no longer available in master holdings.",
    source: "manual",
  };
}

export function lineRows(data: PortfolioData, snapshot?: Snapshot) {
  if (!snapshot) return [];
  return snapshot.lines
    .map((line) => {
      const holding = data.holdings.find((item) => item.id === line.holdingId) ?? missingHolding(line.holdingId);
      return { ...line, holding };
    })
    .sort((a, b) => b.value - a.value);
}

export function breakdown(
  rows: Array<HoldingSnapshot & { holding: Holding }>,
  key: string,
) {
  const totals = new Map<string, number>();
  rows.forEach((row) => {
    const label = String((row.holding as any)[key] || "Unassigned");
    totals.set(label, (totals.get(label) ?? 0) + row.value);
  });
  return Array.from(totals.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
}

function monthStartIso(year: number, month: number) {
  return `${year.toString().padStart(4, "0")}-${String(month).padStart(2, "0")}-01`;
}

function addMonths(iso: string, amount: number) {
  const [year, month] = iso.split("-").map(Number);
  const zeroBasedMonth = (year * 12) + (month - 1) + amount;
  const nextYear = Math.floor(zeroBasedMonth / 12);
  const nextMonth = (zeroBasedMonth % 12) + 1;
  return monthStartIso(nextYear, nextMonth);
}

export function portfolioCashflowPoints(data: PortfolioData): PortfolioCashflowPoint[] {
  const portfolioCategoryIds = new Set(
    data.cashflow.expenseCategories
      .filter((category) => category.isPortfolioCashflow)
      .map((category) => category.id),
  );
  if (portfolioCategoryIds.size === 0) return [];

  const totalsByMonth = new Map<string, number>();

  data.cashflow.records.forEach((record) => {
    const time = monthStartIso(record.year, record.month);
    const value = record.allocations
        .filter((line) => line.categoryId && portfolioCategoryIds.has(line.categoryId))
        .reduce((sum, line) => sum + line.amount, 0);
    if (value !== 0) {
      totalsByMonth.set(time, (totalsByMonth.get(time) ?? 0) + value);
    }
  });

  if (totalsByMonth.size === 0) return [];

  const cashflowMonths = Array.from(totalsByMonth.keys()).sort();
  const snapshotMonths = data.snapshots.map((snapshot) => snapshot.date.slice(0, 7) + "-01").sort();
  const firstMonth = cashflowMonths[0];
  const lastCashflowMonth = cashflowMonths[cashflowMonths.length - 1];
  const lastSnapshotMonth = snapshotMonths[snapshotMonths.length - 1];
  const lastMonth = lastSnapshotMonth && lastSnapshotMonth > lastCashflowMonth ? lastSnapshotMonth : lastCashflowMonth;
  const points: PortfolioCashflowPoint[] = [
    { time: addMonths(firstMonth, -1), value: 0, monthlyValue: 0 },
  ];
  let cumulativeValue = 0;

  for (let month = firstMonth; month <= lastMonth; month = addMonths(month, 1)) {
    const monthlyValue = totalsByMonth.get(month) ?? 0;
    cumulativeValue += monthlyValue;
    points.push({ time: month, value: cumulativeValue, monthlyValue });
  }

  return points;
}
