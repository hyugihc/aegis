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
  type WriteBatch,
} from "firebase/firestore";
import { firebaseDb } from "@/lib/firebase";
import type {
  AutoPortfolioAsset,
  AutoPortfolioConnection,
  CashflowRecord,
  ExpenseCategory,
  Holding,
  HoldingSnapshot,
  IncomeSource,
  MasterItem,
  MasterKey,
  PortfolioData,
} from "@/lib/portfolio";
import { emptyPortfolio, getHoldingLabels, normalizePortfolioData, normalizeSimulatorSettings } from "@/lib/portfolio";
import { getSecureCredentials, saveSecureCredentials } from "@/lib/firebase-functions";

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

function cleanRecordValue(val: any): any {
  if (val === undefined) return null;
  if (Array.isArray(val)) {
    return val.map(cleanRecordValue);
  }
  if (val !== null && typeof val === "object") {
    if (val instanceof FieldValue || val instanceof Timestamp || val instanceof DocumentReference) {
      return val;
    }
    const constructorName = val.constructor?.name;
    if (constructorName === "FieldValue" || constructorName === "Timestamp" || constructorName === "DocumentReference") {
      return val;
    }
    if (val._delegate) {
      return val;
    }
    const cleaned: Record<string, any> = {};
    for (const key of Object.keys(val)) {
      const v = val[key];
      if (v !== undefined) {
        cleaned[key] = cleanRecordValue(v);
      }
    }
    return cleaned;
  }
  return val;
}

function cleanRecord<T extends { id: string }>(record: T) {
  const cleaned = cleanRecordValue(record);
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

async function commitBatches(writeOps: Array<(batch: WriteBatch) => void>) {
  for (let index = 0; index < writeOps.length; index += 450) {
    const batch = writeBatch(firebaseDb);
    writeOps.slice(index, index + 450).forEach((operation) => operation(batch));
    await batch.commit();
  }
}

export async function loadPortfolioFromFirestore(userId: string, fallbackUid?: string): Promise<{ data: PortfolioData; exists: boolean }> {
  const data = emptyPortfolio();
  let profileSnapshot = await getDoc(userDocument(userId, PROFILE_COLLECTION, PROFILE_DOC));
  let finalUserId = userId;

  if (!profileSnapshot.exists() && fallbackUid && fallbackUid !== userId) {
    const fallbackProfileSnapshot = await getDoc(userDocument(fallbackUid, PROFILE_COLLECTION, PROFILE_DOC));
    if (fallbackProfileSnapshot.exists()) {
      profileSnapshot = fallbackProfileSnapshot;
      finalUserId = fallbackUid;
    }
  }

  // New user: no profile in Firestore at all — return emptyPortfolio() with seed defaults
  if (!profileSnapshot.exists()) {
    return { data, exists: false };
  }

  if (profileSnapshot.exists()) {
    const profile = profileSnapshot.data();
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
      theme: settings.theme === "light" || settings.theme === "dark" ? settings.theme : undefined,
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
      ai: {
        ...data.settings.ai,
        enabled: Boolean(ai.enabled ?? data.settings.ai.enabled),
        provider: ["gemini", "claude", "openai", "disabled"].includes(String(ai.provider))
          ? ai.provider
          : data.settings.ai.provider,
        apiKey: String(ai.apiKey ?? data.settings.ai.apiKey),
        model: String(ai.model ?? data.settings.ai.model),
        promptTemplate: String(ai.promptTemplate ?? data.settings.ai.promptTemplate),
      },
      dss: {
        ...data.settings.dss,
        targetAllocations: { ...data.settings.dss.targetAllocations, ...(dss.targetAllocations ?? {}) },
        rebalanceThresholds: { ...data.settings.dss.rebalanceThresholds, ...(dss.rebalanceThresholds ?? {}) },
        riskWarningThreshold: Number(dss.riskWarningThreshold ?? data.settings.dss.riskWarningThreshold),
        rebalanceDimension: dss.rebalanceDimension ? String(dss.rebalanceDimension) : data.settings.dss.rebalanceDimension,
      },
      holdingLabels: Array.isArray(settings.holdingLabels)
        ? settings.holdingLabels.map((l: any) => ({ id: String(l.id), name: String(l.name) }))
        : data.settings.holdingLabels,
      mcp: {
        enabled: Boolean(settings.mcp?.enabled ?? true),
        apiKey: String(settings.mcp?.apiKey ?? ""),
      },
      simulator: normalizeSimulatorSettings(settings.simulator),
      holdingsColumnOrder: Array.isArray(settings.holdingsColumnOrder)
        ? settings.holdingsColumnOrder.map(String).map((id: string) => id.trim()).filter(Boolean)
        : data.settings.holdingsColumnOrder,
    };

    if (
      data.settings.priceServices.alphaVantageApiKey === "[SECURE]" ||
      data.settings.priceServices.finnhubApiKey === "[SECURE]" ||
      data.settings.priceServices.metalsDevApiKey === "[SECURE]" ||
      data.settings.priceServices.coinGeckoApiKey === "[SECURE]" ||
      data.settings.priceServices.coinMarketCapApiKey === "[SECURE]" ||
      data.settings.priceServices.twelveDataApiKey === "[SECURE]" ||
      data.settings.ai.apiKey === "[SECURE]"
    ) {
      try {
        const secure = await getSecureCredentials("price_service", "main");
        if (secure) {
          if (secure.alphaVantageApiKey) data.settings.priceServices.alphaVantageApiKey = secure.alphaVantageApiKey;
          if (secure.finnhubApiKey) data.settings.priceServices.finnhubApiKey = secure.finnhubApiKey;
          if (secure.metalsDevApiKey) data.settings.priceServices.metalsDevApiKey = secure.metalsDevApiKey;
          if (secure.coinGeckoApiKey) data.settings.priceServices.coinGeckoApiKey = secure.coinGeckoApiKey;
          if (secure.coinMarketCapApiKey) data.settings.priceServices.coinMarketCapApiKey = secure.coinMarketCapApiKey;
          if (secure.twelveDataApiKey) data.settings.priceServices.twelveDataApiKey = secure.twelveDataApiKey;
        }
        const aiSecure = await getSecureCredentials("ai_service", "main");
        if (aiSecure?.apiKey) data.settings.ai.apiKey = aiSecure.apiKey;
      } catch (error) {
        console.warn("Secure credentials unavailable:", error instanceof Error ? error.message : error);
      }
    }

    const loadedPriceCreds = priceCredsPayload(data.settings.priceServices);
    if (Object.values(loadedPriceCreds).some((val) => val && val !== "[SECURE]")) {
      lastSavedPriceCreds.set(userId, JSON.stringify(loadedPriceCreds));
    }
    if (data.settings.ai.apiKey && data.settings.ai.apiKey !== "[SECURE]") {
      lastSavedAiCreds.set(userId, data.settings.ai.apiKey);
    }
  }

  const holdingLabels = getHoldingLabels(data.settings);
  const activeMasterKeys = ["assets", "platforms", ...holdingLabels.map((l) => l.id)];

  const masterEntries = await Promise.all(
    activeMasterKeys.map(async (key) => {
      const colName = masterCollections[key] || `aegis_custom_${key}`;
      const snapshot = await getDocs(query(userCollection(finalUserId, colName), orderBy("name")));
      const items = snapshot.docs.map((item) => masterFromDoc(item.id, item.data()));
      // Fallback to seed defaults if Firestore collection is empty
      if (items.length === 0 && (data.masters as any)[key] && (data.masters as any)[key].length > 0) {
        return [key, (data.masters as any)[key]] as const;
      }
      return [key, items] as const;
    }),
  );
  data.masters = {} as any;
  masterEntries.forEach(([key, items]) => {
    data.masters[key] = items;
  });

  const holdingsSnapshot = await getDocs(query(userCollection(finalUserId, HOLDINGS_COLLECTION), orderBy("asset")));
  data.holdings = holdingsSnapshot.docs.map((item) => holdingFromDoc(item.id, item.data()));

  const snapshotsSnapshot = await getDocs(query(userCollection(finalUserId, SNAPSHOTS_COLLECTION), orderBy("date")));
  data.snapshots = await Promise.all(
    snapshotsSnapshot.docs.map(async (snapshotDoc) => {
      const snapshotData = snapshotDoc.data();
      const linesSnapshot = await getDocs(
        collection(userDocument(finalUserId, SNAPSHOTS_COLLECTION, snapshotDoc.id), HOLDING_SNAPSHOTS_COLLECTION),
      );
      const lines = linesSnapshot.docs.map((line) => lineFromDoc(line.id, line.data()));
      return {
        id: snapshotDoc.id,
        date: String(snapshotData.date ?? ""),
        notes: String(snapshotData.notes ?? ""),
        totalValue: Number(snapshotData.totalValue ?? lines.reduce((sum, line) => sum + line.value, 0)),
        lines,
      };
    }),
  );

  const connectionsSnapshot = await getDocs(query(userCollection(finalUserId, AUTO_CONNECTIONS_COLLECTION), orderBy("platform")));
  data.autoPortfolio.connections = connectionsSnapshot.docs.map((item) => connectionFromDoc(item.id, item.data()));

  const autoAssetsSnapshot = await getDocs(query(userCollection(finalUserId, AUTO_ASSETS_COLLECTION), orderBy("symbol")));
  data.autoPortfolio.assets = autoAssetsSnapshot.docs.map((item) => autoAssetFromDoc(item.id, item.data()));

  const incomeSourcesSnapshot = await getDocs(query(userCollection(finalUserId, INCOME_SOURCES_COLLECTION), orderBy("name")));
  data.cashflow.incomeSources = incomeSourcesSnapshot.docs.map((item) => incomeSourceFromDoc(item.id, item.data()));

  const expenseCategoriesSnapshot = await getDocs(query(userCollection(finalUserId, EXPENSE_CATEGORIES_COLLECTION), orderBy("name")));
  data.cashflow.expenseCategories = expenseCategoriesSnapshot.docs.map((item) => expenseCategoryFromDoc(item.id, item.data()));

  const cashflowRecordsSnapshot = await getDocs(userCollection(finalUserId, CASHFLOW_RECORDS_COLLECTION));
  const sortedRecords = cashflowRecordsSnapshot.docs.map((item) => cashflowRecordFromDoc(item.id, item.data()));
  sortedRecords.sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return a.month - b.month;
  });
  data.cashflow.records = sortedRecords;

  const shareTokensSnapshot = await getDocs(query(userCollection(finalUserId, SHARE_TOKENS_COLLECTION), orderBy("createdAt")));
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

  return { data: normalizePortfolioData(data), exists: true };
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
      alphaVantageApiKey: "[SECURE]",
      finnhubApiKey: "[SECURE]",
      metalsDevApiKey: "[SECURE]",
      coinGeckoApiKey: "[SECURE]",
      coinMarketCapApiKey: "[SECURE]",
      twelveDataApiKey: normalizedData.settings.priceServices.twelveDataApiKey ? "[SECURE]" : "",
    },
    ai: {
      ...normalizedData.settings.ai,
      apiKey: normalizedData.settings.ai.apiKey ? "[SECURE]" : "",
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

  const aiApiKey = normalizedData.settings.ai.apiKey;
  if (aiApiKey && aiApiKey !== "[SECURE]" && lastSavedAiCreds.get(userId) !== aiApiKey) {
    lastSavedAiCreds.set(userId, aiApiKey);
    saveSecureCredentials("ai_service", "main", { apiKey: aiApiKey }).catch((err) => {
      lastSavedAiCreds.delete(userId);
      console.warn("Secure AI credentials save skipped:", err instanceof Error ? err.message : err);
    });
  }

  const cleaned = cleanRecordValue({
    ...normalizedData.profile,
    currency: "IDR",
    settings: secureSettings,
  });
  cleaned.updatedAt = serverTimestamp();
  return cleaned;
}

export async function saveProfileAndSettingsToFirestore(userId: string, data: PortfolioData) {
  const normalizedData = normalizePortfolioData(data);
  const payload = prepareProfilePayload(userId, normalizedData);
  await setDoc(userDocument(userId, PROFILE_COLLECTION, PROFILE_DOC), payload, { merge: true });
}

export async function savePortfolioToFirestore(userId: string, data: PortfolioData, previousData?: PortfolioData) {
  const normalizedData = normalizePortfolioData(data);
  const writeOps: Array<(batch: WriteBatch) => void> = [];

  if (previousData) {
    const normalizedPrev = normalizePortfolioData(previousData);

    if (
      JSON.stringify(normalizedPrev.profile) !== JSON.stringify(normalizedData.profile) ||
      JSON.stringify(normalizedPrev.settings) !== JSON.stringify(normalizedData.settings)
    ) {
      const profilePayload = prepareProfilePayload(userId, normalizedData);
      writeOps.push((batch) => {
        batch.set(userDocument(userId, PROFILE_COLLECTION, PROFILE_DOC), profilePayload, { merge: true });
      });
    }

    const prevLabels = getHoldingLabels(normalizedPrev.settings);
    const nextLabels = getHoldingLabels(normalizedData.settings);
    const allMasterKeys = Array.from(
      new Set(["assets", "platforms", ...prevLabels.map((l) => l.id), ...nextLabels.map((l) => l.id)]),
    );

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

    diffFlatCollectionOps(
      userId,
      HOLDINGS_COLLECTION,
      normalizedPrev.holdings,
      normalizedData.holdings,
      (item) => item.id,
      (item) => cleanRecord(item),
      writeOps,
    );

    if (JSON.stringify(normalizedPrev.snapshots) !== JSON.stringify(normalizedData.snapshots)) {
      const prevSnapMap = new Map(normalizedPrev.snapshots.map((s) => [s.id, s]));
      const nextSnapMap = new Map(normalizedData.snapshots.map((s) => [s.id, s]));

      prevSnapMap.forEach((prevSnap, snapId) => {
        if (!nextSnapMap.has(snapId)) {
          prevSnap.lines.forEach((line) => {
            writeOps.push((batch) =>
              batch.delete(doc(userDocument(userId, SNAPSHOTS_COLLECTION, snapId), HOLDING_SNAPSHOTS_COLLECTION, line.holdingId)),
            );
          });
          writeOps.push((batch) => batch.delete(userDocument(userId, SNAPSHOTS_COLLECTION, snapId)));
        }
      });

      nextSnapMap.forEach((nextSnap, snapId) => {
        const prevSnap = prevSnapMap.get(snapId);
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
      });
    }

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

    diffFlatCollectionOps(
      userId,
      SHARE_TOKENS_COLLECTION,
      normalizedPrev.shareTokens,
      normalizedData.shareTokens,
      (item) => item.token,
      (item) => cleanRecord({ id: item.token, ...item }),
      writeOps,
    );

    if (writeOps.length > 0) {
      await commitBatches(writeOps);
    }
    return;
  }

  const profilePayload = prepareProfilePayload(userId, normalizedData);

  writeOps.push((batch) => {
    batch.set(userDocument(userId, PROFILE_COLLECTION, PROFILE_DOC), profilePayload);
  });

  const holdingLabels = getHoldingLabels(normalizedData.settings);
  const activeMasterKeys = ["assets", "platforms", ...holdingLabels.map((l) => l.id)];

  const existingMasterDocs = await Promise.all(
    activeMasterKeys.map(async (key) => {
      const colName = masterCollections[key] || `aegis_custom_${key}`;
      const snapshot = await getDocs(userCollection(userId, colName));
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
  const existingHoldings = await getDocs(userCollection(userId, HOLDINGS_COLLECTION));
  existingHoldings.docs.forEach((item) => {
    if (!nextHoldingIds.has(item.id)) {
      writeOps.push((batch) => batch.delete(userDocument(userId, HOLDINGS_COLLECTION, item.id)));
    }
  });

  const nextSnapshotMap = new Map(normalizedData.snapshots.map((s) => [s.id, s]));
  const existingSnapshots = await getDocs(userCollection(userId, SNAPSHOTS_COLLECTION));
  await Promise.all(
    existingSnapshots.docs.map(async (snapshotDoc) => {
      const nextSnap = nextSnapshotMap.get(snapshotDoc.id);
      const nextLineIds = new Set((nextSnap?.lines ?? []).map((l) => l.holdingId));
      const linesSnapshot = await getDocs(
        collection(userDocument(userId, SNAPSHOTS_COLLECTION, snapshotDoc.id), HOLDING_SNAPSHOTS_COLLECTION),
      );
      linesSnapshot.docs.forEach((line) => {
        if (!nextSnap || !nextLineIds.has(line.id)) {
          writeOps.push((batch) =>
            batch.delete(doc(userDocument(userId, SNAPSHOTS_COLLECTION, snapshotDoc.id), HOLDING_SNAPSHOTS_COLLECTION, line.id)),
          );
        }
      });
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
    const existingDocs = await getDocs(userCollection(userId, collectionName));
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
    writeOps.push((batch) =>
      batch.set(userDocument(userId, SNAPSHOTS_COLLECTION, snapshot.id), {
        id: snapshot.id,
        date: snapshot.date,
        notes: snapshot.notes,
        totalValue: snapshot.totalValue,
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

  await commitBatches(writeOps);
}

export async function deleteAllUserData(userId: string) {
  const writeOps: Array<(batch: WriteBatch) => void> = [];

  // Delete profile
  const profileRef = userDocument(userId, PROFILE_COLLECTION, PROFILE_DOC);
  const profileSnap = await getDoc(profileRef);
  if (profileSnap.exists()) {
    writeOps.push((batch) => batch.delete(profileRef));
  }

  // Delete all master data collections
  const holdingLabels = Object.values(masterCollections);
  for (const colName of holdingLabels) {
    const snapshot = await getDocs(userCollection(userId, colName));
    snapshot.docs.forEach((item) => {
      writeOps.push((batch) => batch.delete(userDocument(userId, colName, item.id)));
    });
  }

  // Delete holdings
  const holdingsSnap = await getDocs(userCollection(userId, HOLDINGS_COLLECTION));
  holdingsSnap.docs.forEach((item) => {
    writeOps.push((batch) => batch.delete(userDocument(userId, HOLDINGS_COLLECTION, item.id)));
  });

  // Delete snapshots + nested holding snapshots
  const snapshotsSnap = await getDocs(userCollection(userId, SNAPSHOTS_COLLECTION));
  await Promise.all(
    snapshotsSnap.docs.map(async (snapshotDoc) => {
      const linesSnap = await getDocs(
        collection(userDocument(userId, SNAPSHOTS_COLLECTION, snapshotDoc.id), HOLDING_SNAPSHOTS_COLLECTION),
      );
      linesSnap.docs.forEach((line) => {
        writeOps.push((batch) =>
          batch.delete(doc(userDocument(userId, SNAPSHOTS_COLLECTION, snapshotDoc.id), HOLDING_SNAPSHOTS_COLLECTION, line.id)),
        );
      });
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
    const snap = await getDocs(userCollection(userId, collectionName));
    snap.docs.forEach((item) => {
      writeOps.push((batch) => batch.delete(userDocument(userId, collectionName, item.id)));
    });
  }

  await commitBatches(writeOps);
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

  await setDoc(userDocument(userId, BACKUPS_COLLECTION, id), {
    id,
    label: label.trim() || "Manual Backup",
    reason,
    createdAt,
    summary,
    payloadJson: JSON.stringify(sanitized),
  });

  // Prune to keep latest 15 backups
  try {
    const existing = await getDocs(
      query(userCollection(userId, BACKUPS_COLLECTION), orderBy("createdAt", "desc"), limit(40)),
    );
    if (existing.docs.length > 15) {
      const toDelete = existing.docs.slice(15);
      await Promise.all(toDelete.map((d) => deleteDoc(d.ref)));
    }
  } catch {
    // Non-critical prune error
  }

  return { id, label: label.trim() || "Manual Backup", reason, createdAt, summary };
}

export async function listCloudBackups(userId: string): Promise<CloudBackupMeta[]> {
  const snap = await getDocs(
    query(userCollection(userId, BACKUPS_COLLECTION), orderBy("createdAt", "desc"), limit(20)),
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
  const snap = await getDoc(userDocument(userId, BACKUPS_COLLECTION, backupId));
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
  await deleteDoc(userDocument(userId, BACKUPS_COLLECTION, backupId));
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
