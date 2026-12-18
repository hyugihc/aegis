import {
  collection,
  deleteDoc,
  doc,
  DocumentReference,
  FieldValue,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  writeBatch,
  type DocumentData,
  type Query,
  type SetOptions,
  type WriteBatch,
} from "firebase/firestore";
import { firebaseDb } from "@/lib/firebase";
import {
  assertFirestoreAllowed,
  evaluateQuotaGuard,
  markQuotaExhaustedFromFirestoreError,
} from "@/lib/firebase-quota-guard";
import { isFirestoreQuotaError, recordFirestoreUsage } from "@/lib/firebase-usage-tracker";
import { isUnlockedTheme } from "@/lib/themes";
import type {
  AutoPortfolioAsset,
  AutoPortfolioConnection,
  CashflowRecord,
  ExpenseCategory,
  Holding,
  HoldingSnapshot,
  IncomeSource,
  MasterItem,
  PortfolioData,
  Snapshot,
} from "@/lib/portfolio";
import {
  emptyPortfolio,
  getHoldingLabels,
  normalizeAutoSnapshotFrequency,
  normalizeDssNewsSettings,
  normalizePortfolioData,
  normalizeQuickNotes,
  normalizeSimulatorSettings,
} from "@/lib/portfolio";
import { getSecureCredentials, saveSecureCredentials } from "@/lib/firebase-functions";

export type PortfolioSyncDomain =
  | "profile"
  | "masters"
  | "holdings"
  | "snapshots"
  | "autoPortfolio"
  | "cashflow"
  | "shareTokens";

export type PortfolioSyncMeta = {
  revision: string;
  domains: Partial<Record<PortfolioSyncDomain, string>>;
};

const ALL_SYNC_DOMAINS: PortfolioSyncDomain[] = [
  "profile",
  "masters",
  "holdings",
  "snapshots",
  "autoPortfolio",
  "cashflow",
  "shareTokens",
];

const EMBEDDED_SNAPSHOT_MAX_BYTES = 700_000;
const LEGACY_SNAPSHOT_READ_CHUNK = 10;
const legacySnapshotIdsByUser = new Map<string, Set<string>>();

function createSyncRevision(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function parseSyncMeta(raw: unknown): PortfolioSyncMeta | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const revision = typeof record.revision === "string" ? record.revision.trim() : "";
  if (!revision) return null;

  const rawDomains = record.domains && typeof record.domains === "object"
    ? (record.domains as Record<string, unknown>)
    : {};
  const domains: Partial<Record<PortfolioSyncDomain, string>> = {};
  for (const domain of ALL_SYNC_DOMAINS) {
    const val = rawDomains[domain];
    if (typeof val === "string" && val.trim()) {
      domains[domain] = val.trim();
    }
  }
  return { revision, domains };
}

function nextSyncMetaForDomains(
  current: PortfolioSyncMeta | null | undefined,
  changedDomains: PortfolioSyncDomain[],
): PortfolioSyncMeta {
  const rev = createSyncRevision();
  const nextDomains: Partial<Record<PortfolioSyncDomain, string>> = {
    ...(current?.domains ?? {}),
  };
  for (const domain of changedDomains) {
    nextDomains[domain] = rev;
  }
  return { revision: rev, domains: nextDomains };
}

function serializeSnapshotLines(lines: HoldingSnapshot[]) {
  return lines.map((line) => ({
    holdingId: String(line.holdingId ?? ""),
    amount: Number(line.amount ?? 0),
    price: Number(line.price ?? 0),
    value: Number(line.value ?? 0),
    useCalculated: Boolean(line.useCalculated ?? false),
  }));
}

function canEmbedSnapshotLines(lines: HoldingSnapshot[]): boolean {
  try {
    return JSON.stringify(serializeSnapshotLines(lines)).length < EMBEDDED_SNAPSHOT_MAX_BYTES;
  } catch {
    return false;
  }
}

function extractEmbeddedSnapshotLines(rawLines: unknown): HoldingSnapshot[] | null {
  if (!Array.isArray(rawLines)) return null;
  return rawLines.map((item) => {
    const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    return {
      holdingId: String(row.holdingId ?? ""),
      amount: Number(row.amount ?? 0),
      price: Number(row.price ?? 0),
      value: Number(row.value ?? 0),
      useCalculated: Boolean(row.useCalculated ?? false),
    };
  });
}

const USER_COLLECTION = "users";
const PROFILE_COLLECTION = "aegis_profile";
const PROFILE_DOC = "main";
const HOLDINGS_COLLECTION = "aegis_holdings";
const SNAPSHOTS_COLLECTION = "aegis_snapshots";
const HOLDING_SNAPSHOTS_COLLECTION = "aegis_holding_snapshots";
const AUTO_CONNECTIONS_COLLECTION = "aegis_platform_connections";
const AUTO_ASSETS_COLLECTION = "aegis_portfolio_assets";
const INCOME_SOURCES_COLLECTION = "aegis_income_sources";
const EXPENSE_CATEGORIES_COLLECTION = "aegis_expense_categories";
const CASHFLOW_RECORDS_COLLECTION = "aegis_cashflow_records";
const SHARE_TOKENS_COLLECTION = "aegis_share_tokens";
const BACKUPS_COLLECTION = "aegis_backups";

const masterCollections: Record<string, string> = {
  assets: "aegis_assets",
  platforms: "aegis_platforms",
  labels: "aegis_labels",
  accountCategories: "aegis_account_categories",
  investmentTypes: "aegis_investment_types",
  assetMediums: "aegis_asset_mediums",
  riskFactors: "aegis_risk_factors",
  liquidities: "aegis_liquidities",
};

const holdingSources = new Set(["manual", "binance", "okx", "mexc", "ibkr", "wallet", "bitcoin", "etoro"]);

function userDoc(userId: string) {
  return doc(firebaseDb, USER_COLLECTION, userId);
}

function userCollection(userId: string, collectionName: string) {
  return collection(userDoc(userId), collectionName);
}

function userDocument(userId: string, collectionName: string, documentId: string) {
  return doc(userCollection(userId, collectionName), documentId);
}

function cleanRecordValue(val: unknown): unknown {
  if (val === undefined) return null;
  if (Array.isArray(val)) {
    return val.map(cleanRecordValue);
  }
  if (val !== null && typeof val === "object") {
    if (val instanceof FieldValue || val instanceof Timestamp || val instanceof DocumentReference) {
      return val;
    }
    const obj = val as Record<string, unknown> & { constructor?: { name?: string }; _delegate?: unknown };
    const constructorName = obj.constructor?.name;
    if (constructorName === "FieldValue" || constructorName === "Timestamp" || constructorName === "DocumentReference") {
      return val;
    }
    if (obj._delegate) {
      return val;
    }
    const cleaned: Record<string, unknown> = {};
    for (const key of Object.keys(obj)) {
      const v = obj[key];
      if (v !== undefined) {
        cleaned[key] = cleanRecordValue(v);
      }
    }
    return cleaned;
  }
  return val;
}

function cleanRecord<T extends { id: string }>(record: T): Record<string, unknown> {
  const cleaned = cleanRecordValue(record) as Record<string, unknown>;
  cleaned.updatedAt = serverTimestamp();
  return cleaned;
}

function masterFromDoc(id: string, data: DocumentData): MasterItem {
  const symbol = data.symbol ? String(data.symbol) : "";
  return {
    id,
    name: String(data.name ?? ""),
    symbol,
    type: data.type ? String(data.type) : "",
    priceSource: (data.priceSource ? String(data.priceSource) : "auto") as MasterItem["priceSource"],
    priceTicker: data.priceTicker ? String(data.priceTicker) : symbol,
    priceUnit: (data.priceUnit ? String(data.priceUnit) : "toz") as MasterItem["priceUnit"],
  };
}

function holdingFromDoc(id: string, data: DocumentData): Holding {
  const source = String(data.source ?? "manual");
  return {
    id,
    active: Boolean(data.active ?? true),
    label: String(data.label ?? ""),
    asset: String(data.asset ?? data.assetName ?? ""),
    assetSymbol: String(data.assetSymbol ?? ""),
    assetType: String(data.assetType ?? ""),
    liquidity: String(data.liquidity ?? ""),
    riskFactor: String(data.riskFactor ?? ""),
    accountCategory: String(data.accountCategory ?? ""),
    assetMedium: String(data.assetMedium ?? ""),
    platform: String(data.platform ?? ""),
    investmentType: String(data.investmentType ?? ""),
    notes: String(data.notes ?? ""),
    source: holdingSources.has(source) ? (source as Holding["source"]) : "manual",
    externalId: data.externalId ? String(data.externalId) : undefined,
    autoPortfolioAssetId: data.autoPortfolioAssetId ? String(data.autoPortfolioAssetId) : undefined,
  };
}

function lineFromDoc(id: string, data: DocumentData): HoldingSnapshot {
  return {
    holdingId: String(data.holdingId ?? id),
    amount: Number(data.amount ?? 0),
    price: Number(data.price ?? 0),
    value: Number(data.value ?? 0),
    useCalculated: Boolean(data.useCalculated ?? false),
  };
}

function connectionFromDoc(id: string, data: DocumentData): AutoPortfolioConnection {
  const platform = String(data.platform ?? "binance");
  const status = String(data.status ?? "pending");
  return {
    id,
    platform: platform === "okx" || platform === "mexc" || platform === "ibkr" || platform === "wallet" || platform === "bitcoin" || platform === "etoro" ? platform : "binance",
    label: String(data.label ?? ""),
    status: status === "active" || status === "error" ? status : "pending",
    isVerified: Boolean(data.isVerified ?? false),
    hasCredentials: Boolean(data.hasCredentials ?? false),
    lastSyncedAt: data.lastSyncedAt ? String(data.lastSyncedAt) : undefined,
    lastError: data.lastError ? String(data.lastError) : undefined,
    createdAt: String(data.createdAt ?? ""),
    publicAddress: data.publicAddress ? String(data.publicAddress) : undefined,
    network: data.network ? String(data.network) : undefined,
    baseUrl: data.baseUrl ? String(data.baseUrl) : undefined,
    flexQueryId: data.flexQueryId ? String(data.flexQueryId).trim() : undefined,
  };
}

function autoAssetFromDoc(id: string, data: DocumentData): AutoPortfolioAsset {
  const platform = String(data.platform ?? "binance");
  return {
    id,
    connectionId: String(data.connectionId ?? ""),
    platform: platform === "okx" || platform === "mexc" || platform === "ibkr" || platform === "wallet" || platform === "bitcoin" || platform === "etoro" ? platform : "binance",
    assetType: String(data.assetType ?? "spot"),
    symbol: String(data.symbol ?? "").toUpperCase(),
    name: String(data.name ?? ""),
    quantity: Number(data.quantity ?? 0),
    currentPrice: Number(data.currentPrice ?? 0),
    value: Number(data.value ?? 0),
    syncedAt: String(data.syncedAt ?? ""),
  };
}

function incomeSourceFromDoc(id: string, data: DocumentData): IncomeSource {
  return {
    id,
    name: String(data.name ?? ""),
    description: String(data.description ?? ""),
    showOnDashboard: Boolean(data.showOnDashboard ?? true),
  };
}

function expenseCategoryFromDoc(id: string, data: DocumentData): ExpenseCategory {
  return {
    id,
    name: String(data.name ?? ""),
    description: String(data.description ?? ""),
    isPortfolioCashflow: Boolean(data.isPortfolioCashflow ?? false),
    showOnDashboard: Boolean(data.showOnDashboard ?? true),
  };
}

function cashflowRecordFromDoc(id: string, data: DocumentData): CashflowRecord {
  return {
    id,
    year: Number(data.year ?? new Date().getFullYear()),
    month: Number(data.month ?? new Date().getMonth() + 1),
    notes: String(data.notes ?? ""),
    incomes: Array.isArray(data.incomes) ? data.incomes : [],
    allocations: Array.isArray(data.allocations) ? data.allocations : [],
  };
}

async function trackedGetDoc<T>(ref: DocumentReference<T>, source: string) {
  assertFirestoreAllowed("read", 1, source);
  try {
    const snap = await getDoc(ref);
    recordFirestoreUsage("read", 1, source);
    return snap;
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      markQuotaExhaustedFromFirestoreError(source, error instanceof Error ? error.message : undefined);
    }
    throw error;
  }
}

async function trackedGetDocs<T>(q: Query<T>, source: string) {
  assertFirestoreAllowed("read", 1, source);
  try {
    const snap = await getDocs(q);
    recordFirestoreUsage("read", Math.max(1, snap.size), source);
    return snap;
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      markQuotaExhaustedFromFirestoreError(source, error instanceof Error ? error.message : undefined);
    }
    throw error;
  }
}

async function trackedSetDoc(
  ref: DocumentReference<DocumentData>,
  data: DocumentData,
  source: string,
  options?: SetOptions,
) {
  assertFirestoreAllowed("write", 1, source);
  try {
    if (options) {
      await setDoc(ref, data, options);
    } else {
      await setDoc(ref, data);
    }
    recordFirestoreUsage("write", 1, source);
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      markQuotaExhaustedFromFirestoreError(source, error instanceof Error ? error.message : undefined);
    }
    throw error;
  }
}

async function trackedDeleteDoc<T>(ref: DocumentReference<T>, source: string) {
  assertFirestoreAllowed("delete", 1, source);
  try {
    await deleteDoc(ref);
    recordFirestoreUsage("delete", 1, source);
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      markQuotaExhaustedFromFirestoreError(source, error instanceof Error ? error.message : undefined);
    }
    throw error;
  }
}

async function commitBatches(writeOps: Array<(batch: WriteBatch) => void>, source = "batchSync") {
  for (let index = 0; index < writeOps.length; index += 450) {
    const batch = writeBatch(firebaseDb);
    let writes = 0;
    let deletes = 0;
    const trackedBatch = new Proxy(batch, {
      get(target, prop, receiver) {
        if (prop === "set" || prop === "update") {
          const fn = Reflect.get(target, prop, target) as (...args: unknown[]) => unknown;
          return (...args: unknown[]) => {
            writes += 1;
            return fn.apply(target, args);
          };
        }
        if (prop === "delete") {
          const fn = target.delete;
          return (...args: unknown[]) => {
            deletes += 1;
            return (fn as (...a: unknown[]) => unknown).apply(target, args);
          };
        }
        const value = Reflect.get(target, prop, receiver);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    writeOps.slice(index, index + 450).forEach((operation) => operation(trackedBatch));
    if (writes > 0) assertFirestoreAllowed("write", writes, source);
    if (deletes > 0) assertFirestoreAllowed("delete", deletes, source);
    try {
      await batch.commit();
      if (writes > 0) recordFirestoreUsage("write", writes, source);
      if (deletes > 0) recordFirestoreUsage("delete", deletes, source);
    } catch (error) {
      if (isFirestoreQuotaError(error)) {
        markQuotaExhaustedFromFirestoreError(source, error instanceof Error ? error.message : undefined);
      }
      throw error;
    }
  }
}

async function resolveProfileCredentials(data: PortfolioData, userId: string) {
  const ps = data.settings.priceServices;
  const hasSecurePriceCreds =
    ps.alphaVantageApiKey === "[SECURE]" ||
    ps.finnhubApiKey === "[SECURE]" ||
    ps.metalsDevApiKey === "[SECURE]" ||
    ps.coinGeckoApiKey === "[SECURE]" ||
    ps.coinMarketCapApiKey === "[SECURE]" ||
    ps.twelveDataApiKey === "[SECURE]";
  const aiCreds = data.settings.ai;
  const hasSecureAiCred =
    aiCreds.apiKey === "[SECURE]" ||
    aiCreds.apiKeys?.gemini === "[SECURE]" ||
    aiCreds.apiKeys?.claude === "[SECURE]" ||
    aiCreds.apiKeys?.openai === "[SECURE]";

  if (hasSecurePriceCreds || hasSecureAiCred) {
    try {
      const [secure, aiSecure] = await Promise.all([
        hasSecurePriceCreds ? getSecureCredentials("price_service", "main") : Promise.resolve(null),
        hasSecureAiCred ? getSecureCredentials("ai_service", "main") : Promise.resolve(null),
      ]);
      if (secure) {
        if (secure.alphaVantageApiKey) ps.alphaVantageApiKey = secure.alphaVantageApiKey;
        if (secure.finnhubApiKey) ps.finnhubApiKey = secure.finnhubApiKey;
        if (secure.metalsDevApiKey) ps.metalsDevApiKey = secure.metalsDevApiKey;
        if (secure.coinGeckoApiKey) ps.coinGeckoApiKey = secure.coinGeckoApiKey;
        if (secure.coinMarketCapApiKey) ps.coinMarketCapApiKey = secure.coinMarketCapApiKey;
        if (secure.twelveDataApiKey) ps.twelveDataApiKey = secure.twelveDataApiKey;
      }
      if (aiSecure) {
        const nextKeys = {
          gemini: aiSecure.geminiApiKey ?? (aiCreds.provider === "gemini" ? aiSecure.apiKey : "") ?? "",
          claude: aiSecure.claudeApiKey ?? (aiCreds.provider === "claude" ? aiSecure.apiKey : "") ?? "",
          openai: aiSecure.openaiApiKey ?? (aiCreds.provider === "openai" ? aiSecure.apiKey : "") ?? "",
        };
        aiCreds.apiKeys = {
          gemini: nextKeys.gemini || (aiCreds.apiKeys?.gemini && aiCreds.apiKeys.gemini !== "[SECURE]" ? aiCreds.apiKeys.gemini : ""),
          claude: nextKeys.claude || (aiCreds.apiKeys?.claude && aiCreds.apiKeys.claude !== "[SECURE]" ? aiCreds.apiKeys.claude : ""),
          openai: nextKeys.openai || (aiCreds.apiKeys?.openai && aiCreds.apiKeys.openai !== "[SECURE]" ? aiCreds.apiKeys.openai : ""),
        };
        if (aiCreds.provider !== "disabled") {
          aiCreds.apiKey = aiCreds.apiKeys[aiCreds.provider] || aiSecure.apiKey || "";
        } else if (aiSecure.apiKey) {
          aiCreds.apiKey = aiSecure.apiKey;
        }
      }
    } catch (error) {
      console.warn("Secure credentials unavailable:", error instanceof Error ? error.message : error);
    }
  }

  const loadedPriceCreds = priceCredsPayload(data.settings.priceServices);
  if (Object.values(loadedPriceCreds).some((val) => val && val !== "[SECURE]")) {
    lastSavedPriceCreds.set(userId, JSON.stringify(loadedPriceCreds));
  }
  const aiPayloadCheck = {
    apiKey: aiCreds.apiKey && aiCreds.apiKey !== "[SECURE]" ? aiCreds.apiKey : "",
    geminiApiKey: aiCreds.apiKeys?.gemini && aiCreds.apiKeys.gemini !== "[SECURE]" ? aiCreds.apiKeys.gemini : "",
    claudeApiKey: aiCreds.apiKeys?.claude && aiCreds.apiKeys.claude !== "[SECURE]" ? aiCreds.apiKeys.claude : "",
    openaiApiKey: aiCreds.apiKeys?.openai && aiCreds.apiKeys.openai !== "[SECURE]" ? aiCreds.apiKeys.openai : "",
  };
  if (Object.values(aiPayloadCheck).some(Boolean)) {
    lastSavedAiCreds.set(userId, JSON.stringify(aiPayloadCheck));
  }
}

function applyProfileSnapshotToData(data: PortfolioData, profile: DocumentData) {
  data.profile = {
    displayName: String(profile.displayName ?? data.profile.displayName),
    email: String(profile.email ?? data.profile.email),
    currency: "IDR",
  };

  const settings = profile.settings ?? {};
  const priceServices = settings.priceServices ?? {};
  const ai = settings.ai ?? {};
  const dss = settings.dss ?? {};

  data.settings = {
    ...data.settings,
    theme: isUnlockedTheme(settings.theme) ? settings.theme : undefined,
    priceServices: {
      ...data.settings.priceServices,
      alphaVantageApiKey: String(priceServices.alphaVantageApiKey ?? data.settings.priceServices.alphaVantageApiKey),
      finnhubApiKey: String(priceServices.finnhubApiKey ?? data.settings.priceServices.finnhubApiKey),
      metalsDevApiKey: String(priceServices.metalsDevApiKey ?? data.settings.priceServices.metalsDevApiKey),
      coinGeckoApiKey: String(priceServices.coinGeckoApiKey ?? data.settings.priceServices.coinGeckoApiKey),
      coinMarketCapApiKey: String(priceServices.coinMarketCapApiKey ?? data.settings.priceServices.coinMarketCapApiKey),
      twelveDataApiKey: String(priceServices.twelveDataApiKey ?? data.settings.priceServices.twelveDataApiKey),
      marketTileSymbols: Array.isArray(priceServices.marketTileSymbols)
        ? priceServices.marketTileSymbols.map(String)
        : data.settings.priceServices.marketTileSymbols,
    },
    weeklyReminderEnabled: Boolean(settings.weeklyReminderEnabled ?? data.settings.weeklyReminderEnabled),
    autoSnapshotFrequency: normalizeAutoSnapshotFrequency(settings.autoSnapshotFrequency ?? data.settings.autoSnapshotFrequency),
    ai: (() => {
      const provider = ["gemini", "claude", "openai", "disabled"].includes(String(ai.provider))
        ? ai.provider
        : data.settings.ai.provider;
      const legacyKey = String(ai.apiKey ?? data.settings.ai.apiKey);
      const legacyModel = String(ai.model ?? data.settings.ai.model);
      const rawKeys = (ai.apiKeys && typeof ai.apiKeys === "object" ? ai.apiKeys : {}) as Record<string, unknown>;
      const rawModels = (ai.models && typeof ai.models === "object" ? ai.models : {}) as Record<string, unknown>;
      const apiKeys = {
        gemini: String(rawKeys.gemini ?? (provider === "gemini" ? legacyKey : data.settings.ai.apiKeys?.gemini ?? "")),
        claude: String(rawKeys.claude ?? (provider === "claude" ? legacyKey : data.settings.ai.apiKeys?.claude ?? "")),
        openai: String(rawKeys.openai ?? (provider === "openai" ? legacyKey : data.settings.ai.apiKeys?.openai ?? "")),
      };
      const models = {
        gemini: String(rawModels.gemini || (provider === "gemini" && legacyModel ? legacyModel : data.settings.ai.models?.gemini || "gemini-3.8-flash")),
        claude: String(rawModels.claude || (provider === "claude" && legacyModel ? legacyModel : data.settings.ai.models?.claude || "claude-sonnet-5-5")),
        openai: String(rawModels.openai || (provider === "openai" && legacyModel ? legacyModel : data.settings.ai.models?.openai || "gpt-5")),
      };
      return {
        ...data.settings.ai,
        enabled: Boolean(ai.enabled ?? data.settings.ai.enabled),
        provider,
        apiKey: provider !== "disabled" ? (apiKeys[provider as "gemini" | "claude" | "openai"] || legacyKey) : legacyKey,
        model: provider !== "disabled" ? (models[provider as "gemini" | "claude" | "openai"] || legacyModel) : legacyModel,
        apiKeys,
        models,
        promptTemplate: String(ai.promptTemplate ?? data.settings.ai.promptTemplate),
      };
    })(),
    dss: {
      ...data.settings.dss,
      targetAllocations: { ...data.settings.dss.targetAllocations, ...(dss.targetAllocations ?? {}) },
      rebalanceThresholds: { ...data.settings.dss.rebalanceThresholds, ...(dss.rebalanceThresholds ?? {}) },
      riskWarningThreshold: Number(dss.riskWarningThreshold ?? data.settings.dss.riskWarningThreshold),
      rebalanceDimension: dss.rebalanceDimension ? String(dss.rebalanceDimension) : data.settings.dss.rebalanceDimension,
      news: normalizeDssNewsSettings(dss.news ?? data.settings.dss.news),
    },
    holdingLabels: Array.isArray(settings.holdingLabels)
      ? settings.holdingLabels.map((l: Record<string, unknown>) => ({ id: String(l.id), name: String(l.name) }))
      : data.settings.holdingLabels,
    mcp: {
      enabled: Boolean(settings.mcp?.enabled ?? true),
      apiKey: String(settings.mcp?.apiKey ?? ""),
    },
    simulator: normalizeSimulatorSettings(settings.simulator),
    holdingsColumnOrder: Array.isArray(settings.holdingsColumnOrder)
      ? settings.holdingsColumnOrder.map(String).map((id: string) => id.trim()).filter(Boolean)
      : data.settings.holdingsColumnOrder,
    quickNotes: Array.isArray(settings.quickNotes)
      ? normalizeQuickNotes(settings.quickNotes)
      : data.settings.quickNotes,
  };
}

async function loadMastersFromFirestore(finalUserId: string, baseData: PortfolioData) {
  const holdingLabels = getHoldingLabels(baseData.settings);
  const activeMasterKeys = ["assets", "platforms", ...holdingLabels.map((l) => l.id)];

  const masterEntries = await Promise.all(
    activeMasterKeys.map(async (key) => {
      const colName = masterCollections[key] || `aegis_custom_${key}`;
      const snapshot = await trackedGetDocs(
        query(userCollection(finalUserId, colName), orderBy("name")),
        `loadPortfolio:master:${key}`,
      );
      const items = snapshot.docs.map((item) => masterFromDoc(item.id, item.data()));
      const seedItems = baseData.masters[key];
      if (items.length === 0 && seedItems && seedItems.length > 0) {
        return [key, seedItems] as const;
      }
      return [key, items] as const;
    }),
  );

  const masters: Record<string, MasterItem[]> = {};
  masterEntries.forEach(([key, items]) => {
    masters[key] = items;
  });
  return masters;
}

async function loadSnapshotsOptimized(finalUserId: string): Promise<Snapshot[]> {
  const snapshotsSnapshot = await trackedGetDocs(
    query(userCollection(finalUserId, SNAPSHOTS_COLLECTION), orderBy("date")),
    "loadPortfolio:snapshots",
  );

  const resultSlots: Array<Snapshot | null> = new Array(snapshotsSnapshot.docs.length).fill(null);
  const legacyDocs: Array<{ index: number; id: string; data: DocumentData }> = [];
  const legacyIds = new Set<string>();

  snapshotsSnapshot.docs.forEach((snapshotDoc, index) => {
    const snapshotData = snapshotDoc.data();
    const embeddedLines = extractEmbeddedSnapshotLines(snapshotData.lines);
    if (embeddedLines !== null) {
      resultSlots[index] = {
        id: snapshotDoc.id,
        date: String(snapshotData.date ?? ""),
        notes: String(snapshotData.notes ?? ""),
        totalValue: Number(snapshotData.totalValue ?? embeddedLines.reduce((sum, line) => sum + line.value, 0)),
        lines: embeddedLines,
      };
    } else {
      legacyIds.add(snapshotDoc.id);
      legacyDocs.push({ index, id: snapshotDoc.id, data: snapshotData });
    }
  });

  if (legacyIds.size > 0) {
    legacySnapshotIdsByUser.set(finalUserId, legacyIds);
  } else {
    legacySnapshotIdsByUser.delete(finalUserId);
  }

  const legacySnapshotsToBackfill: Snapshot[] = [];
  for (let i = 0; i < legacyDocs.length; i += LEGACY_SNAPSHOT_READ_CHUNK) {
    const chunk = legacyDocs.slice(i, i + LEGACY_SNAPSHOT_READ_CHUNK);
    const chunkSnaps = await Promise.all(
      chunk.map(async ({ index, id, data: snapshotData }) => {
        const linesSnapshot = await trackedGetDocs(
          collection(userDocument(finalUserId, SNAPSHOTS_COLLECTION, id), HOLDING_SNAPSHOTS_COLLECTION),
          "loadPortfolio:snapshotLines",
        );
        const lines = linesSnapshot.docs.map((line) => lineFromDoc(line.id, line.data()));
        const snap: Snapshot = {
          id,
          date: String(snapshotData.date ?? ""),
          notes: String(snapshotData.notes ?? ""),
          totalValue: Number(snapshotData.totalValue ?? lines.reduce((sum, line) => sum + line.value, 0)),
          lines,
        };
        resultSlots[index] = snap;
        return snap;
      }),
    );
    legacySnapshotsToBackfill.push(...chunkSnaps);
  }

  if (legacySnapshotsToBackfill.length > 0 && typeof window !== "undefined") {
    const toBackfill = legacySnapshotsToBackfill.filter((snap) => canEmbedSnapshotLines(snap.lines));
    if (toBackfill.length > 0) {
      const guard = evaluateQuotaGuard({ op: "write", count: toBackfill.length });
      if (!guard.isBlocked && guard.exceededMetrics.length === 0) {
        try {
          const backfillOps: Array<(batch: WriteBatch) => void> = toBackfill.map((snap) => (batch) => {
            batch.set(
              userDocument(finalUserId, SNAPSHOTS_COLLECTION, snap.id),
              {
                lines: serializeSnapshotLines(snap.lines),
                holdingsCount: snap.lines.length,
                linesFormat: "embedded",
                updatedAt: serverTimestamp(),
              },
              { merge: true },
            );
          });
          await commitBatches(backfillOps, "migrateSnapshots:embedLines");
          const currentLegacySet = legacySnapshotIdsByUser.get(finalUserId);
          if (currentLegacySet) {
            toBackfill.forEach((snap) => currentLegacySet.delete(snap.id));
            if (currentLegacySet.size === 0) {
              legacySnapshotIdsByUser.delete(finalUserId);
            }
          }
        } catch {
          // Non-fatal: legacy subcollection remains intact for next load
        }
      }
    }
  }

  return resultSlots.filter((snap): snap is Snapshot => snap !== null);
}

export async function loadPortfolioFromFirestore(
  userId: string,
  fallbackUid?: string,
  options?: {
    cachedData?: PortfolioData | null;
    cachedSyncMeta?: PortfolioSyncMeta | null;
    cachedResolvedUserId?: string | null;
    forceFullLoad?: boolean;
  },
): Promise<{
  data: PortfolioData;
  exists: boolean;
  syncMeta: PortfolioSyncMeta | null;
  resolvedUserId: string;
  loadMode: "cache-hit" | "incremental" | "full";
}> {
  const data = emptyPortfolio();
  let profileSnapshot = await trackedGetDoc(userDocument(userId, PROFILE_COLLECTION, PROFILE_DOC), "loadPortfolio:profile");
  let finalUserId = userId;

  if (!profileSnapshot.exists() && fallbackUid && fallbackUid !== userId) {
    const fallbackProfileSnapshot = await trackedGetDoc(
      userDocument(fallbackUid, PROFILE_COLLECTION, PROFILE_DOC),
      "loadPortfolio:fallbackProfile",
    );
    if (fallbackProfileSnapshot.exists()) {
      profileSnapshot = fallbackProfileSnapshot;
      finalUserId = fallbackUid;
    }
  }

  // New user: no profile in Firestore at all — return emptyPortfolio() with seed defaults
  if (!profileSnapshot.exists()) {
    return { data, exists: false, syncMeta: null, resolvedUserId: finalUserId, loadMode: "full" };
  }

  const profileData = profileSnapshot.data();
  const remoteSyncMeta = parseSyncMeta(profileData?.syncMeta);
  const cached = options?.cachedData ? normalizePortfolioData(options.cachedData) : null;
  const cachedMeta = options?.cachedSyncMeta ?? null;
  const sameResolvedUser = !options?.cachedResolvedUserId || options.cachedResolvedUserId === finalUserId;
  const canUseRevisionCache =
    !options?.forceFullLoad &&
    Boolean(cached) &&
    Boolean(cachedMeta?.revision) &&
    Boolean(remoteSyncMeta?.revision) &&
    sameResolvedUser;

  // 1. Cache-Hit Fast Path: revision matches remote — 1 read total!
  if (canUseRevisionCache && remoteSyncMeta!.revision === cachedMeta!.revision) {
    const cachedClone = normalizePortfolioData(cached!);
    await resolveProfileCredentials(cachedClone, userId);
    return {
      data: cachedClone,
      exists: true,
      syncMeta: remoteSyncMeta,
      resolvedUserId: finalUserId,
      loadMode: "cache-hit",
    };
  }

  // 2. Incremental Delta Path: only fetch domains whose revision changed since last sync
  if (canUseRevisionCache && remoteSyncMeta!.revision !== cachedMeta!.revision) {
    const incrementalData = normalizePortfolioData(cached!);
    const domainChanged = (domain: PortfolioSyncDomain) => {
      const remoteDomRev = remoteSyncMeta!.domains[domain];
      const cachedDomRev = cachedMeta!.domains[domain];
      return !remoteDomRev || !cachedDomRev || remoteDomRev !== cachedDomRev;
    };

    if (domainChanged("profile")) {
      applyProfileSnapshotToData(incrementalData, profileData);
    }
    await resolveProfileCredentials(incrementalData, userId);

    const tasks: Array<Promise<void>> = [];

    if (domainChanged("masters")) {
      tasks.push(
        loadMastersFromFirestore(finalUserId, incrementalData).then((masters) => {
          incrementalData.masters = masters;
        }),
      );
    }

    if (domainChanged("holdings")) {
      tasks.push(
        trackedGetDocs(
          query(userCollection(finalUserId, HOLDINGS_COLLECTION), orderBy("asset")),
          "loadPortfolio:holdings",
        ).then((holdingsSnapshot) => {
          incrementalData.holdings = holdingsSnapshot.docs.map((item) => holdingFromDoc(item.id, item.data()));
        }),
      );
    }

    if (domainChanged("snapshots")) {
      tasks.push(
        loadSnapshotsOptimized(finalUserId).then((snapshots) => {
          incrementalData.snapshots = snapshots;
        }),
      );
    }

    if (domainChanged("autoPortfolio")) {
      tasks.push(
        Promise.all([
          trackedGetDocs(
            query(userCollection(finalUserId, AUTO_CONNECTIONS_COLLECTION), orderBy("platform")),
            "loadPortfolio:autoConnections",
          ),
          trackedGetDocs(
            query(userCollection(finalUserId, AUTO_ASSETS_COLLECTION), orderBy("symbol")),
            "loadPortfolio:autoAssets",
          ),
        ]).then(([connectionsSnapshot, autoAssetsSnapshot]) => {
          incrementalData.autoPortfolio.connections = connectionsSnapshot.docs.map((item) =>
            connectionFromDoc(item.id, item.data()),
          );
          incrementalData.autoPortfolio.assets = autoAssetsSnapshot.docs.map((item) =>
            autoAssetFromDoc(item.id, item.data()),
          );
        }),
      );
    }

    if (domainChanged("cashflow")) {
      tasks.push(
        Promise.all([
          trackedGetDocs(
            query(userCollection(finalUserId, INCOME_SOURCES_COLLECTION), orderBy("name")),
            "loadPortfolio:incomeSources",
          ),
          trackedGetDocs(
            query(userCollection(finalUserId, EXPENSE_CATEGORIES_COLLECTION), orderBy("name")),
            "loadPortfolio:expenseCategories",
          ),
          trackedGetDocs(userCollection(finalUserId, CASHFLOW_RECORDS_COLLECTION), "loadPortfolio:cashflowRecords"),
        ]).then(([incomeSourcesSnapshot, expenseCategoriesSnapshot, cashflowRecordsSnapshot]) => {
          incrementalData.cashflow.incomeSources = incomeSourcesSnapshot.docs.map((item) =>
            incomeSourceFromDoc(item.id, item.data()),
          );
          incrementalData.cashflow.expenseCategories = expenseCategoriesSnapshot.docs.map((item) =>
            expenseCategoryFromDoc(item.id, item.data()),
          );
          const sortedRecords = cashflowRecordsSnapshot.docs.map((item) => cashflowRecordFromDoc(item.id, item.data()));
          sortedRecords.sort((a, b) => (a.year !== b.year ? a.year - b.year : a.month - b.month));
          incrementalData.cashflow.records = sortedRecords;
        }),
      );
    }

    if (domainChanged("shareTokens")) {
      tasks.push(
        trackedGetDocs(
          query(userCollection(finalUserId, SHARE_TOKENS_COLLECTION), orderBy("createdAt")),
          "loadPortfolio:shareTokens",
        ).then((shareTokensSnapshot) => {
          incrementalData.shareTokens = shareTokensSnapshot.docs.map((item) => {
            const token = item.data();
            return {
              token: item.id,
              label: String(token.label ?? "Read-only share link"),
              createdAt: String(token.createdAt ?? ""),
              expiresAt: token.expiresAt ? String(token.expiresAt) : undefined,
              active: Boolean(token.active ?? true),
              hideValues: Boolean(token.hideValues ?? false),
              lastPublishedAt: token.lastPublishedAt ? String(token.lastPublishedAt) : undefined,
            };
          });
        }),
      );
    }

    await Promise.all(tasks);

    return {
      data: normalizePortfolioData(incrementalData),
      exists: true,
      syncMeta: remoteSyncMeta,
      resolvedUserId: finalUserId,
      loadMode: "incremental",
    };
  }

  // 3. Full Load Path
  applyProfileSnapshotToData(data, profileData);
  await resolveProfileCredentials(data, userId);

  const [
    masters,
    holdingsSnapshot,
    snapshots,
    connectionsSnapshot,
    autoAssetsSnapshot,
    incomeSourcesSnapshot,
    expenseCategoriesSnapshot,
    cashflowRecordsSnapshot,
    shareTokensSnapshot,
  ] = await Promise.all([
    loadMastersFromFirestore(finalUserId, data),
    trackedGetDocs(
      query(userCollection(finalUserId, HOLDINGS_COLLECTION), orderBy("asset")),
      "loadPortfolio:holdings",
    ),
    loadSnapshotsOptimized(finalUserId),
    trackedGetDocs(
      query(userCollection(finalUserId, AUTO_CONNECTIONS_COLLECTION), orderBy("platform")),
      "loadPortfolio:autoConnections",
    ),
    trackedGetDocs(
      query(userCollection(finalUserId, AUTO_ASSETS_COLLECTION), orderBy("symbol")),
      "loadPortfolio:autoAssets",
    ),
    trackedGetDocs(
      query(userCollection(finalUserId, INCOME_SOURCES_COLLECTION), orderBy("name")),
      "loadPortfolio:incomeSources",
    ),
    trackedGetDocs(
      query(userCollection(finalUserId, EXPENSE_CATEGORIES_COLLECTION), orderBy("name")),
      "loadPortfolio:expenseCategories",
    ),
    trackedGetDocs(userCollection(finalUserId, CASHFLOW_RECORDS_COLLECTION), "loadPortfolio:cashflowRecords"),
    trackedGetDocs(
      query(userCollection(finalUserId, SHARE_TOKENS_COLLECTION), orderBy("createdAt")),
      "loadPortfolio:shareTokens",
    ),
  ]);

  data.masters = masters;
  data.holdings = holdingsSnapshot.docs.map((item) => holdingFromDoc(item.id, item.data()));
  data.snapshots = snapshots;
  data.autoPortfolio.connections = connectionsSnapshot.docs.map((item) => connectionFromDoc(item.id, item.data()));
  data.autoPortfolio.assets = autoAssetsSnapshot.docs.map((item) => autoAssetFromDoc(item.id, item.data()));
  data.cashflow.incomeSources = incomeSourcesSnapshot.docs.map((item) => incomeSourceFromDoc(item.id, item.data()));
  data.cashflow.expenseCategories = expenseCategoriesSnapshot.docs.map((item) =>
    expenseCategoryFromDoc(item.id, item.data()),
  );

  const sortedRecords = cashflowRecordsSnapshot.docs.map((item) => cashflowRecordFromDoc(item.id, item.data()));
  sortedRecords.sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return a.month - b.month;
  });
  data.cashflow.records = sortedRecords;

  data.shareTokens = shareTokensSnapshot.docs.map((item) => {
    const token = item.data();
    return {
      token: item.id,
      label: String(token.label ?? "Read-only share link"),
      createdAt: String(token.createdAt ?? ""),
      expiresAt: token.expiresAt ? String(token.expiresAt) : undefined,
      active: Boolean(token.active ?? true),
      hideValues: Boolean(token.hideValues ?? false),
      lastPublishedAt: token.lastPublishedAt ? String(token.lastPublishedAt) : undefined,
    };
  });

  let resolvedSyncMeta = remoteSyncMeta;
  if (!resolvedSyncMeta && typeof window !== "undefined") {
    const guard = evaluateQuotaGuard({ op: "write", count: 1 });
    if (!guard.isBlocked && guard.exceededMetrics.length === 0) {
      const initialSyncMeta = nextSyncMetaForDomains(null, ALL_SYNC_DOMAINS);
      try {
        await trackedSetDoc(
          userDocument(finalUserId, PROFILE_COLLECTION, PROFILE_DOC),
          { syncMeta: initialSyncMeta },
          "loadPortfolio:initSyncMeta",
          { merge: true },
        );
        resolvedSyncMeta = initialSyncMeta;
      } catch {
        // Non-fatal: next save will initialize syncMeta
      }
    }
  }

  return {
    data: normalizePortfolioData(data),
    exists: true,
    syncMeta: resolvedSyncMeta,
    resolvedUserId: finalUserId,
    loadMode: "full",
  };
}

const lastSavedPriceCreds = new Map<string, string>();
const lastSavedAiCreds = new Map<string, string>();

function priceCredsPayload(settings: PortfolioData["settings"]["priceServices"]) {
  return {
    alphaVantageApiKey: settings.alphaVantageApiKey,
    finnhubApiKey: settings.finnhubApiKey,
    metalsDevApiKey: settings.metalsDevApiKey,
    coinGeckoApiKey: settings.coinGeckoApiKey,
    coinMarketCapApiKey: settings.coinMarketCapApiKey,
    twelveDataApiKey: settings.twelveDataApiKey,
  };
}

function diffFlatCollectionOps<T>(
  userId: string,
  collectionName: string,
  prevItems: T[],
  nextItems: T[],
  getId: (item: T) => string,
  toDoc: (item: T) => Record<string, unknown>,
  writeOps: Array<(batch: WriteBatch) => void>,
) {
  if (JSON.stringify(prevItems) === JSON.stringify(nextItems)) return;

  const prevMap = new Map<string, T>();
  prevItems.forEach((item) => prevMap.set(getId(item), item));

  const nextMap = new Map<string, T>();
  nextItems.forEach((item) => nextMap.set(getId(item), item));

  prevMap.forEach((_item, id) => {
    if (!nextMap.has(id)) {
      writeOps.push((batch) => batch.delete(userDocument(userId, collectionName, id)));
    }
  });

  nextMap.forEach((item, id) => {
    const prevItem = prevMap.get(id);
    if (!prevItem || JSON.stringify(prevItem) !== JSON.stringify(item)) {
      writeOps.push((batch) => batch.set(userDocument(userId, collectionName, id), toDoc(item)));
    }
  });
}

function prepareProfilePayload(userId: string, normalizedData: PortfolioData) {
  const secureSettings = {
    ...normalizedData.settings,
    priceServices: {
      ...normalizedData.settings.priceServices,
      alphaVantageApiKey: normalizedData.settings.priceServices.alphaVantageApiKey ? "[SECURE]" : "",
      finnhubApiKey: normalizedData.settings.priceServices.finnhubApiKey ? "[SECURE]" : "",
      metalsDevApiKey: normalizedData.settings.priceServices.metalsDevApiKey ? "[SECURE]" : "",
      coinGeckoApiKey: normalizedData.settings.priceServices.coinGeckoApiKey ? "[SECURE]" : "",
      coinMarketCapApiKey: normalizedData.settings.priceServices.coinMarketCapApiKey ? "[SECURE]" : "",
      twelveDataApiKey: normalizedData.settings.priceServices.twelveDataApiKey ? "[SECURE]" : "",
    },
    ai: {
      ...normalizedData.settings.ai,
      apiKey: normalizedData.settings.ai.apiKey ? "[SECURE]" : "",
      apiKeys: {
        gemini: normalizedData.settings.ai.apiKeys?.gemini ? "[SECURE]" : "",
        claude: normalizedData.settings.ai.apiKeys?.claude ? "[SECURE]" : "",
        openai: normalizedData.settings.ai.apiKeys?.openai ? "[SECURE]" : "",
      },
    },
  };

  const priceCreds = priceCredsPayload(normalizedData.settings.priceServices);
  const hasRealPriceCreds = Object.values(priceCreds).some((val) => val && val !== "[SECURE]");
  const serializedPriceCreds = JSON.stringify(priceCreds);
  if (hasRealPriceCreds && lastSavedPriceCreds.get(userId) !== serializedPriceCreds) {
    lastSavedPriceCreds.set(userId, serializedPriceCreds);
    saveSecureCredentials("price_service", "main", priceCreds).catch((err) => {
      lastSavedPriceCreds.delete(userId);
      console.warn("Secure price credentials save skipped:", err instanceof Error ? err.message : err);
    });
  }

  const aiCredPayload: Record<string, string> = {
    apiKey: normalizedData.settings.ai.apiKey && normalizedData.settings.ai.apiKey !== "[SECURE]"
      ? normalizedData.settings.ai.apiKey
      : "",
    geminiApiKey: normalizedData.settings.ai.apiKeys?.gemini && normalizedData.settings.ai.apiKeys.gemini !== "[SECURE]"
      ? normalizedData.settings.ai.apiKeys.gemini
      : "",
    claudeApiKey: normalizedData.settings.ai.apiKeys?.claude && normalizedData.settings.ai.apiKeys.claude !== "[SECURE]"
      ? normalizedData.settings.ai.apiKeys.claude
      : "",
    openaiApiKey: normalizedData.settings.ai.apiKeys?.openai && normalizedData.settings.ai.apiKeys.openai !== "[SECURE]"
      ? normalizedData.settings.ai.apiKeys.openai
      : "",
  };
  const hasRealAiCreds = Object.values(aiCredPayload).some(Boolean);
  const serializedAiCreds = JSON.stringify(aiCredPayload);
  if (hasRealAiCreds && lastSavedAiCreds.get(userId) !== serializedAiCreds) {
    lastSavedAiCreds.set(userId, serializedAiCreds);
    saveSecureCredentials("ai_service", "main", aiCredPayload).catch((err) => {
      lastSavedAiCreds.delete(userId);
      console.warn("Secure AI credentials save skipped:", err instanceof Error ? err.message : err);
    });
  }

  const cleaned = cleanRecordValue({
    ...normalizedData.profile,
    currency: "IDR",
    settings: secureSettings,
  }) as Record<string, unknown>;
  cleaned.updatedAt = serverTimestamp();
  return cleaned;
}

export async function saveProfileAndSettingsToFirestore(
  userId: string,
  data: PortfolioData,
  currentSyncMeta?: PortfolioSyncMeta | null,
): Promise<PortfolioSyncMeta> {
  assertFirestoreAllowed("write", 1, "saveProfile");
  const normalizedData = normalizePortfolioData(data);
  const nextSyncMeta = nextSyncMetaForDomains(currentSyncMeta, ["profile"]);
  const payload = prepareProfilePayload(userId, normalizedData);
  payload.syncMeta = nextSyncMeta;
  await trackedSetDoc(userDocument(userId, PROFILE_COLLECTION, PROFILE_DOC), payload, "saveProfile", { merge: true });
  return nextSyncMeta;
}

export async function savePortfolioToFirestore(
  userId: string,
  data: PortfolioData,
  previousData?: PortfolioData,
  currentSyncMeta?: PortfolioSyncMeta | null,
): Promise<PortfolioSyncMeta | null> {
  const normalizedData = normalizePortfolioData(data);
  const writeOps: Array<(batch: WriteBatch) => void> = [];

  if (previousData) {
    const normalizedPrev = normalizePortfolioData(previousData);
    const changedDomains = new Set<PortfolioSyncDomain>();
    let profilePayload: Record<string, unknown> | null = null;

    if (
      JSON.stringify(normalizedPrev.profile) !== JSON.stringify(normalizedData.profile) ||
      JSON.stringify(normalizedPrev.settings) !== JSON.stringify(normalizedData.settings)
    ) {
      assertFirestoreAllowed("write", 1, "savePortfolio:profile");
      changedDomains.add("profile");
      profilePayload = prepareProfilePayload(userId, normalizedData);
    }

    const prevLabels = getHoldingLabels(normalizedPrev.settings);
    const nextLabels = getHoldingLabels(normalizedData.settings);
    const allMasterKeys = Array.from(
      new Set(["assets", "platforms", ...prevLabels.map((l) => l.id), ...nextLabels.map((l) => l.id)]),
    );

    const beforeMastersLen = writeOps.length;
    allMasterKeys.forEach((key) => {
      const colName = masterCollections[key] || `aegis_custom_${key}`;
      diffFlatCollectionOps(
        userId,
        colName,
        normalizedPrev.masters[key] || [],
        normalizedData.masters[key] || [],
        (item) => item.id,
        (item) => cleanRecord(item),
        writeOps,
      );
    });
    if (writeOps.length > beforeMastersLen) {
      changedDomains.add("masters");
    }

    const beforeHoldingsLen = writeOps.length;
    diffFlatCollectionOps(
      userId,
      HOLDINGS_COLLECTION,
      normalizedPrev.holdings,
      normalizedData.holdings,
      (item) => item.id,
      (item) => cleanRecord(item),
      writeOps,
    );
    if (writeOps.length > beforeHoldingsLen) {
      changedDomains.add("holdings");
    }

    if (JSON.stringify(normalizedPrev.snapshots) !== JSON.stringify(normalizedData.snapshots)) {
      const beforeSnapshotsLen = writeOps.length;
      const prevSnapMap = new Map(normalizedPrev.snapshots.map((s) => [s.id, s]));
      const nextSnapMap = new Map(normalizedData.snapshots.map((s) => [s.id, s]));
      const userLegacyIds = legacySnapshotIdsByUser.get(userId);

      prevSnapMap.forEach((prevSnap, snapId) => {
        if (!nextSnapMap.has(snapId)) {
          if (userLegacyIds?.has(snapId)) {
            prevSnap.lines.forEach((line) => {
              writeOps.push((batch) =>
                batch.delete(doc(userDocument(userId, SNAPSHOTS_COLLECTION, snapId), HOLDING_SNAPSHOTS_COLLECTION, line.holdingId)),
              );
            });
            userLegacyIds.delete(snapId);
          }
          writeOps.push((batch) => batch.delete(userDocument(userId, SNAPSHOTS_COLLECTION, snapId)));
        }
      });

      nextSnapMap.forEach((nextSnap, snapId) => {
        const prevSnap = prevSnapMap.get(snapId);
        const snapChanged = !prevSnap || JSON.stringify(prevSnap) !== JSON.stringify(nextSnap);
        if (!snapChanged) return;

        if (canEmbedSnapshotLines(nextSnap.lines)) {
          writeOps.push((batch) =>
            batch.set(userDocument(userId, SNAPSHOTS_COLLECTION, snapId), {
              id: nextSnap.id,
              date: nextSnap.date,
              notes: nextSnap.notes,
              totalValue: nextSnap.totalValue,
              holdingsCount: nextSnap.lines.length,
              linesFormat: "embedded",
              lines: serializeSnapshotLines(nextSnap.lines),
              updatedAt: serverTimestamp(),
            }),
          );
          userLegacyIds?.delete(snapId);
        } else {
          if (
            !prevSnap ||
            prevSnap.date !== nextSnap.date ||
            prevSnap.notes !== nextSnap.notes ||
            prevSnap.totalValue !== nextSnap.totalValue
          ) {
            writeOps.push((batch) =>
              batch.set(userDocument(userId, SNAPSHOTS_COLLECTION, snapId), {
                id: nextSnap.id,
                date: nextSnap.date,
                notes: nextSnap.notes,
                totalValue: nextSnap.totalValue,
                holdingsCount: nextSnap.lines.length,
                linesFormat: "subcollection",
                updatedAt: serverTimestamp(),
              }),
            );
          }

          const prevLinesMap = new Map((prevSnap?.lines ?? []).map((l) => [l.holdingId, l]));
          const nextLinesMap = new Map(nextSnap.lines.map((l) => [l.holdingId, l]));

          prevLinesMap.forEach((_line, holdingId) => {
            if (!nextLinesMap.has(holdingId)) {
              writeOps.push((batch) =>
                batch.delete(doc(userDocument(userId, SNAPSHOTS_COLLECTION, snapId), HOLDING_SNAPSHOTS_COLLECTION, holdingId)),
              );
            }
          });

          nextLinesMap.forEach((line, holdingId) => {
            const prevLine = prevLinesMap.get(holdingId);
            if (!prevLine || JSON.stringify(prevLine) !== JSON.stringify(line)) {
              writeOps.push((batch) =>
                batch.set(
                  doc(userDocument(userId, SNAPSHOTS_COLLECTION, snapId), HOLDING_SNAPSHOTS_COLLECTION, holdingId),
                  {
                    ...line,
                    updatedAt: serverTimestamp(),
                  },
                ),
              );
            }
          });
        }
      });

      if (writeOps.length > beforeSnapshotsLen) {
        changedDomains.add("snapshots");
      }
    }

    const beforeAutoLen = writeOps.length;
    diffFlatCollectionOps(
      userId,
      AUTO_CONNECTIONS_COLLECTION,
      normalizedPrev.autoPortfolio.connections,
      normalizedData.autoPortfolio.connections,
      (item) => item.id,
      (item) => cleanRecord(item),
      writeOps,
    );

    diffFlatCollectionOps(
      userId,
      AUTO_ASSETS_COLLECTION,
      normalizedPrev.autoPortfolio.assets,
      normalizedData.autoPortfolio.assets,
      (item) => item.id,
      (item) => cleanRecord(item),
      writeOps,
    );
    if (writeOps.length > beforeAutoLen) {
      changedDomains.add("autoPortfolio");
    }

    const beforeCashflowLen = writeOps.length;
    diffFlatCollectionOps(
      userId,
      INCOME_SOURCES_COLLECTION,
      normalizedPrev.cashflow.incomeSources,
      normalizedData.cashflow.incomeSources,
      (item) => item.id,
      (item) => cleanRecord(item),
      writeOps,
    );

    diffFlatCollectionOps(
      userId,
      EXPENSE_CATEGORIES_COLLECTION,
      normalizedPrev.cashflow.expenseCategories,
      normalizedData.cashflow.expenseCategories,
      (item) => item.id,
      (item) => cleanRecord(item),
      writeOps,
    );

    diffFlatCollectionOps(
      userId,
      CASHFLOW_RECORDS_COLLECTION,
      normalizedPrev.cashflow.records,
      normalizedData.cashflow.records,
      (item) => item.id,
      (item) => cleanRecord(item),
      writeOps,
    );
    if (writeOps.length > beforeCashflowLen) {
      changedDomains.add("cashflow");
    }

    const beforeShareLen = writeOps.length;
    diffFlatCollectionOps(
      userId,
      SHARE_TOKENS_COLLECTION,
      normalizedPrev.shareTokens,
      normalizedData.shareTokens,
      (item) => item.token,
      (item) => cleanRecord({ id: item.token, ...item }),
      writeOps,
    );
    if (writeOps.length > beforeShareLen) {
      changedDomains.add("shareTokens");
    }

    if (writeOps.length === 0 && !profilePayload) {
      return currentSyncMeta ?? null;
    }

    const nextSyncMeta = nextSyncMetaForDomains(currentSyncMeta, Array.from(changedDomains));
    if (profilePayload) {
      profilePayload.syncMeta = nextSyncMeta;
      const finalProfilePayload = profilePayload;
      writeOps.push((batch) => {
        batch.set(userDocument(userId, PROFILE_COLLECTION, PROFILE_DOC), finalProfilePayload, { merge: true });
      });
    } else {
      writeOps.push((batch) => {
        batch.set(userDocument(userId, PROFILE_COLLECTION, PROFILE_DOC), { syncMeta: nextSyncMeta }, { merge: true });
      });
    }

    await commitBatches(writeOps, "savePortfolioDiff");
    return nextSyncMeta;
  }

  assertFirestoreAllowed("write", 1, "overwritePortfolio:profile");
  const nextSyncMeta = nextSyncMetaForDomains(currentSyncMeta, ALL_SYNC_DOMAINS);
  const profilePayload = prepareProfilePayload(userId, normalizedData);
  profilePayload.syncMeta = nextSyncMeta;

  writeOps.push((batch) => {
    batch.set(userDocument(userId, PROFILE_COLLECTION, PROFILE_DOC), profilePayload, { merge: true });
  });

  const holdingLabels = getHoldingLabels(normalizedData.settings);
  const activeMasterKeys = ["assets", "platforms", ...holdingLabels.map((l) => l.id)];

  const existingMasterDocs = await Promise.all(
    activeMasterKeys.map(async (key) => {
      const colName = masterCollections[key] || `aegis_custom_${key}`;
      const snapshot = await trackedGetDocs(userCollection(userId, colName), `overwritePortfolio:scanMaster:${key}`);
      return [key, snapshot.docs] as const;
    }),
  );
  existingMasterDocs.forEach(([key, docs]) => {
    const colName = masterCollections[key] || `aegis_custom_${key}`;
    const nextIds = new Set((normalizedData.masters[key] || []).map((item) => item.id));
    docs.forEach((item) => {
      if (!nextIds.has(item.id)) {
        writeOps.push((batch) => batch.delete(userDocument(userId, colName, item.id)));
      }
    });
  });

  const nextHoldingIds = new Set(normalizedData.holdings.map((h) => h.id));
  const existingHoldings = await trackedGetDocs(userCollection(userId, HOLDINGS_COLLECTION), "overwritePortfolio:scanHoldings");
  existingHoldings.docs.forEach((item) => {
    if (!nextHoldingIds.has(item.id)) {
      writeOps.push((batch) => batch.delete(userDocument(userId, HOLDINGS_COLLECTION, item.id)));
    }
  });

  const nextSnapshotMap = new Map(normalizedData.snapshots.map((s) => [s.id, s]));
  const existingSnapshots = await trackedGetDocs(userCollection(userId, SNAPSHOTS_COLLECTION), "overwritePortfolio:scanSnapshots");
  await Promise.all(
    existingSnapshots.docs.map(async (snapshotDoc) => {
      const snapData = snapshotDoc.data();
      const nextSnap = nextSnapshotMap.get(snapshotDoc.id);
      const isEmbedded = extractEmbeddedSnapshotLines(snapData.lines) !== null;
      if (!isEmbedded) {
        const nextLineIds = new Set((nextSnap?.lines ?? []).map((l) => l.holdingId));
        const linesSnapshot = await trackedGetDocs(
          collection(userDocument(userId, SNAPSHOTS_COLLECTION, snapshotDoc.id), HOLDING_SNAPSHOTS_COLLECTION),
          "overwritePortfolio:scanSnapshotLines",
        );
        linesSnapshot.docs.forEach((line) => {
          if (!nextSnap || !nextLineIds.has(line.id) || canEmbedSnapshotLines(nextSnap.lines)) {
            writeOps.push((batch) =>
              batch.delete(doc(userDocument(userId, SNAPSHOTS_COLLECTION, snapshotDoc.id), HOLDING_SNAPSHOTS_COLLECTION, line.id)),
            );
          }
        });
      }
      if (!nextSnap) {
        writeOps.push((batch) => batch.delete(userDocument(userId, SNAPSHOTS_COLLECTION, snapshotDoc.id)));
      }
    }),
  );

  const collectionNextIds: Array<[string, Set<string>]> = [
    [AUTO_CONNECTIONS_COLLECTION, new Set(normalizedData.autoPortfolio.connections.map((c) => c.id))],
    [AUTO_ASSETS_COLLECTION, new Set(normalizedData.autoPortfolio.assets.map((a) => a.id))],
    [INCOME_SOURCES_COLLECTION, new Set(normalizedData.cashflow.incomeSources.map((s) => s.id))],
    [EXPENSE_CATEGORIES_COLLECTION, new Set(normalizedData.cashflow.expenseCategories.map((c) => c.id))],
    [CASHFLOW_RECORDS_COLLECTION, new Set(normalizedData.cashflow.records.map((r) => r.id))],
    [SHARE_TOKENS_COLLECTION, new Set(normalizedData.shareTokens.map((t) => t.token))],
  ];

  for (const [collectionName, nextIds] of collectionNextIds) {
    const existingDocs = await trackedGetDocs(userCollection(userId, collectionName), `overwritePortfolio:scan:${collectionName}`);
    existingDocs.docs.forEach((item) => {
      if (!nextIds.has(item.id)) {
        writeOps.push((batch) => batch.delete(userDocument(userId, collectionName, item.id)));
      }
    });
  }

  activeMasterKeys.forEach((key) => {
    const colName = masterCollections[key] || `aegis_custom_${key}`;
    const items = normalizedData.masters[key] || [];
    items.forEach((item) => {
      writeOps.push((batch) => batch.set(userDocument(userId, colName, item.id), cleanRecord(item)));
    });
  });

  normalizedData.holdings.forEach((holding) => {
    writeOps.push((batch) => batch.set(userDocument(userId, HOLDINGS_COLLECTION, holding.id), cleanRecord(holding)));
  });

  normalizedData.snapshots.forEach((snapshot) => {
    if (canEmbedSnapshotLines(snapshot.lines)) {
      writeOps.push((batch) =>
        batch.set(userDocument(userId, SNAPSHOTS_COLLECTION, snapshot.id), {
          id: snapshot.id,
          date: snapshot.date,
          notes: snapshot.notes,
          totalValue: snapshot.totalValue,
          holdingsCount: snapshot.lines.length,
          linesFormat: "embedded",
          lines: serializeSnapshotLines(snapshot.lines),
          updatedAt: serverTimestamp(),
        }),
      );
    } else {
      writeOps.push((batch) =>
        batch.set(userDocument(userId, SNAPSHOTS_COLLECTION, snapshot.id), {
          id: snapshot.id,
          date: snapshot.date,
          notes: snapshot.notes,
          totalValue: snapshot.totalValue,
          holdingsCount: snapshot.lines.length,
          linesFormat: "subcollection",
          updatedAt: serverTimestamp(),
        }),
      );
      snapshot.lines.forEach((line) => {
        writeOps.push((batch) =>
          batch.set(
            doc(userDocument(userId, SNAPSHOTS_COLLECTION, snapshot.id), HOLDING_SNAPSHOTS_COLLECTION, line.holdingId),
            {
              ...line,
              updatedAt: serverTimestamp(),
            },
          ),
        );
      });
    }
  });

  normalizedData.autoPortfolio.connections.forEach((connection) => {
    writeOps.push((batch) => batch.set(userDocument(userId, AUTO_CONNECTIONS_COLLECTION, connection.id), cleanRecord(connection)));
  });

  normalizedData.autoPortfolio.assets.forEach((asset) => {
    writeOps.push((batch) => batch.set(userDocument(userId, AUTO_ASSETS_COLLECTION, asset.id), cleanRecord(asset)));
  });

  normalizedData.cashflow.incomeSources.forEach((source) => {
    writeOps.push((batch) => batch.set(userDocument(userId, INCOME_SOURCES_COLLECTION, source.id), cleanRecord(source)));
  });

  normalizedData.cashflow.expenseCategories.forEach((category) => {
    writeOps.push((batch) => batch.set(userDocument(userId, EXPENSE_CATEGORIES_COLLECTION, category.id), cleanRecord(category)));
  });

  normalizedData.cashflow.records.forEach((record) => {
    writeOps.push((batch) => batch.set(userDocument(userId, CASHFLOW_RECORDS_COLLECTION, record.id), cleanRecord(record)));
  });

  normalizedData.shareTokens.forEach((token) => {
    writeOps.push((batch) => batch.set(userDocument(userId, SHARE_TOKENS_COLLECTION, token.token), cleanRecord({ id: token.token, ...token })));
  });

  await commitBatches(writeOps, "overwritePortfolio");
  return nextSyncMeta;
}

export async function deleteAllUserData(userId: string) {
  const writeOps: Array<(batch: WriteBatch) => void> = [];

  // Delete profile
  const profileRef = userDocument(userId, PROFILE_COLLECTION, PROFILE_DOC);
  const profileSnap = await trackedGetDoc(profileRef, "deleteAllUserData:profile");
  if (profileSnap.exists()) {
    writeOps.push((batch) => batch.delete(profileRef));
  }

  // Delete all master data collections
  const holdingLabels = Object.values(masterCollections);
  for (const colName of holdingLabels) {
    const snapshot = await trackedGetDocs(userCollection(userId, colName), `deleteAllUserData:${colName}`);
    snapshot.docs.forEach((item) => {
      writeOps.push((batch) => batch.delete(userDocument(userId, colName, item.id)));
    });
  }

  // Delete holdings
  const holdingsSnap = await trackedGetDocs(userCollection(userId, HOLDINGS_COLLECTION), "deleteAllUserData:holdings");
  holdingsSnap.docs.forEach((item) => {
    writeOps.push((batch) => batch.delete(userDocument(userId, HOLDINGS_COLLECTION, item.id)));
  });

  // Delete snapshots + nested holding snapshots (only read subcollection if legacy)
  const snapshotsSnap = await trackedGetDocs(userCollection(userId, SNAPSHOTS_COLLECTION), "deleteAllUserData:snapshots");
  await Promise.all(
    snapshotsSnap.docs.map(async (snapshotDoc) => {
      const snapData = snapshotDoc.data();
      if (snapData.linesFormat !== "embedded" && !Array.isArray(snapData.lines)) {
        const linesSnap = await trackedGetDocs(
          collection(userDocument(userId, SNAPSHOTS_COLLECTION, snapshotDoc.id), HOLDING_SNAPSHOTS_COLLECTION),
          "deleteAllUserData:snapshotLines",
        );
        linesSnap.docs.forEach((line) => {
          writeOps.push((batch) =>
            batch.delete(doc(userDocument(userId, SNAPSHOTS_COLLECTION, snapshotDoc.id), HOLDING_SNAPSHOTS_COLLECTION, line.id)),
          );
        });
      }
      writeOps.push((batch) => batch.delete(userDocument(userId, SNAPSHOTS_COLLECTION, snapshotDoc.id)));
    }),
  );

  // Delete auto portfolio, cashflow, share tokens, backups
  for (const collectionName of [
    AUTO_CONNECTIONS_COLLECTION,
    AUTO_ASSETS_COLLECTION,
    INCOME_SOURCES_COLLECTION,
    EXPENSE_CATEGORIES_COLLECTION,
    CASHFLOW_RECORDS_COLLECTION,
    SHARE_TOKENS_COLLECTION,
    BACKUPS_COLLECTION,
  ]) {
    const snap = await trackedGetDocs(userCollection(userId, collectionName), `deleteAllUserData:${collectionName}`);
    snap.docs.forEach((item) => {
      writeOps.push((batch) => batch.delete(userDocument(userId, collectionName, item.id)));
    });
  }

  await commitBatches(writeOps, "deleteAllUserData");
}

export type CloudBackupMeta = {
  id: string;
  label: string;
  reason: string;
  createdAt: string;
  summary: {
    holdings: number;
    snapshots: number;
    cashflowRecords: number;
    masterAssets: number;
  };
};

function sanitizePortfolioForCloudBackup(data: PortfolioData): PortfolioData {
  const normalized = normalizePortfolioData(data);
  return {
    ...normalized,
    settings: {
      ...normalized.settings,
      priceServices: {
        ...normalized.settings.priceServices,
        alphaVantageApiKey: "",
        finnhubApiKey: "",
        metalsDevApiKey: "",
        coinGeckoApiKey: "",
        coinMarketCapApiKey: "",
        twelveDataApiKey: "",
      },
      ai: {
        ...normalized.settings.ai,
        apiKey: "",
        apiKeys: { gemini: "", claude: "", openai: "" },
      },
      mcp: {
        enabled: normalized.settings.mcp?.enabled ?? true,
        apiKey: "",
      },
    },
  };
}

export async function createCloudBackup(
  userId: string,
  data: PortfolioData,
  label: string,
  reason = "manual",
): Promise<CloudBackupMeta> {
  const sanitized = sanitizePortfolioForCloudBackup(data);
  const createdAt = new Date().toISOString();
  const id = `backup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const summary = {
    holdings: sanitized.holdings.length,
    snapshots: sanitized.snapshots.length,
    cashflowRecords: sanitized.cashflow.records.length,
    masterAssets: (sanitized.masters.assets ?? []).length,
  };

  await trackedSetDoc(
    userDocument(userId, BACKUPS_COLLECTION, id),
    {
      id,
      label: label.trim() || "Manual Backup",
      reason,
      createdAt,
      summary,
      payloadJson: JSON.stringify(sanitized),
    },
    "cloudBackup:create",
  );

  // Prune to keep latest 15 backups
  try {
    const existing = await trackedGetDocs(
      query(userCollection(userId, BACKUPS_COLLECTION), orderBy("createdAt", "desc"), limit(20)),
      "cloudBackup:pruneList",
    );
    if (existing.docs.length > 15) {
      const toDelete = existing.docs.slice(15);
      await Promise.all(toDelete.map((d) => trackedDeleteDoc(d.ref, "cloudBackup:pruneDelete")));
    }
  } catch {
    // Non-critical prune error
  }

  return { id, label: label.trim() || "Manual Backup", reason, createdAt, summary };
}

export async function listCloudBackups(userId: string): Promise<CloudBackupMeta[]> {
  const snap = await trackedGetDocs(
    query(userCollection(userId, BACKUPS_COLLECTION), orderBy("createdAt", "desc"), limit(20)),
    "cloudBackup:list",
  );
  return snap.docs.map((docSnap) => {
    const d = docSnap.data();
    return {
      id: docSnap.id,
      label: String(d.label ?? "Backup"),
      reason: String(d.reason ?? "manual"),
      createdAt: String(d.createdAt ?? ""),
      summary: {
        holdings: Number(d.summary?.holdings ?? 0),
        snapshots: Number(d.summary?.snapshots ?? 0),
        cashflowRecords: Number(d.summary?.cashflowRecords ?? 0),
        masterAssets: Number(d.summary?.masterAssets ?? 0),
      },
    };
  });
}

export async function loadCloudBackup(userId: string, backupId: string): Promise<PortfolioData | null> {
  const snap = await trackedGetDoc(userDocument(userId, BACKUPS_COLLECTION, backupId), "cloudBackup:load");
  if (!snap.exists()) return null;
  const d = snap.data();
  if (typeof d.payloadJson === "string") {
    return normalizePortfolioData(JSON.parse(d.payloadJson) as PortfolioData);
  }
  if (d.payload && typeof d.payload === "object") {
    return normalizePortfolioData(d.payload as PortfolioData);
  }
  return null;
}

export async function deleteCloudBackup(userId: string, backupId: string): Promise<void> {
  await trackedDeleteDoc(userDocument(userId, BACKUPS_COLLECTION, backupId), "cloudBackup:delete");
}

export function clearLocalStorageForUser(userId: string) {
  const keysToRemove: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key && key.includes(userId)) {
      keysToRemove.push(key);
    }
  }
  // Also clear the generic aegis storage key for this user
  keysToRemove.push(`aegis:phase-1:portfolio:${userId}`);
  keysToRemove.forEach((key) => window.localStorage.removeItem(key));
}
