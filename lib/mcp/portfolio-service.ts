import type { Firestore } from "firebase-admin/firestore";
import { getAdminFirestore } from "./firebase-admin";
import {
  emptyPortfolio,
  getHoldingLabels,
  holdingFieldByMasterKey,
  normalizePortfolioData,
  type PortfolioData,
  type Holding,
  type HoldingSnapshot,
  type MasterItem,
} from "@/lib/portfolio";
import { loadPortfolioFromFirestore } from "@/lib/firestore-portfolio";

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

function masterCollectionName(key: string) {
  return masterCollections[key] || `aegis_custom_${key}`;
}

export function normalizeSnapshotDate(raw: string): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(trimmed)) {
    const [d, m, y] = trimmed.split("/");
    return `${y.padStart(4, "0")}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  if (/^\d{1,2}-\d{1,2}-\d{4}$/.test(trimmed)) {
    const [d, m, y] = trimmed.split("-");
    return `${y.padStart(4, "0")}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  return trimmed;
}

export async function resolveEffectiveUserId(adminDb: Firestore, userId: string): Promise<string> {
  const initialUserDoc = adminDb.collection(USER_COLLECTION).doc(userId);
  const initialProfileSnap = await initialUserDoc.collection(PROFILE_COLLECTION).doc(PROFILE_DOC).get();

  const candidateIds = new Set<string>([userId]);
  if (initialProfileSnap.exists) {
    const email = initialProfileSnap.data()?.email;
    if (email) candidateIds.add(String(email));
  }

  try {
    const allUsersSnap = await adminDb.collection(USER_COLLECTION).limit(10).get();
    allUsersSnap.docs.forEach((doc) => candidateIds.add(doc.id));
  } catch {
    // Ignore listing error
  }

  let bestUserId = userId;
  let bestLatestDate = "";

  for (const cId of candidateIds) {
    try {
      const sSnap = await adminDb.collection(USER_COLLECTION).doc(cId).collection(SNAPSHOTS_COLLECTION).get();
      if (!sSnap.empty) {
        for (const sDoc of sSnap.docs) {
          const rawDate = String(sDoc.data()?.date ?? "");
          const normDate = normalizeSnapshotDate(rawDate);
          if (normDate > bestLatestDate) {
            bestLatestDate = normDate;
            bestUserId = cId;
          }
        }
      }
    } catch {
      // Ignore individual candidate error
    }
  }

  return bestUserId;
}

function requireAdminDb(): Firestore {
  const adminDb = getAdminFirestore();
  if (!adminDb) {
    throw new Error(
      "Firebase Admin SDK is required for write operations. Please configure FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY (or FIREBASE_SERVICE_ACCOUNT) in environment variables.",
    );
  }
  return adminDb;
}

export async function getPortfolioForUser(userId: string): Promise<PortfolioData> {
  const adminDb = getAdminFirestore();

  if (!adminDb) {
    try {
      const res = await loadPortfolioFromFirestore(userId);
      return res.data;
    } catch (err) {
      console.error("[Aegis MCP] Fallback loadPortfolioFromFirestore error:", err);
      throw new Error(
        "Firebase Admin credentials are not configured and client fallback failed. Please configure FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in environment variables.",
      );
    }
  }

  const targetUserId = await resolveEffectiveUserId(adminDb, userId);
  const userRef = adminDb.collection(USER_COLLECTION).doc(targetUserId);
  const profileSnap = await userRef.collection(PROFILE_COLLECTION).doc(PROFILE_DOC).get();

  const data = emptyPortfolio();

  if (profileSnap.exists) {
    const profile = profileSnap.data() || {};
    data.profile = {
      displayName: String(profile.displayName ?? data.profile.displayName),
      email: String(profile.email ?? data.profile.email),
      currency: "IDR",
    };

    if (profile.settings) {
      data.settings = {
        ...data.settings,
        ...profile.settings,
      };
    }
  }

  const holdingLabels = getHoldingLabels(data.settings);
  const activeMasterKeys = Array.from(new Set(["assets", "platforms", ...Object.keys(masterCollections), ...holdingLabels.map((l) => l.id)]));

  await Promise.all(
    activeMasterKeys.map(async (key) => {
      const colName = masterCollectionName(key);
      const snap = await userRef.collection(colName).orderBy("name").get();
      if (!snap.empty) {
        const items: MasterItem[] = snap.docs.map((doc) => {
          const d = doc.data();
          return {
            id: doc.id,
            name: String(d.name ?? ""),
            symbol: d.symbol ? String(d.symbol) : undefined,
            type: d.type ? String(d.type) : undefined,
            priceSource: d.priceSource,
            priceTicker: d.priceTicker,
            priceUnit: d.priceUnit,
          };
        });
        (data.masters as Record<string, MasterItem[]>)[key] = items;
      }
    }),
  );

  const holdingsSnap = await userRef.collection(HOLDINGS_COLLECTION).orderBy("asset").get();
  data.holdings = holdingsSnap.docs.map((doc) => {
    const d = doc.data();
    const base: Record<string, unknown> = { ...d };
    return {
      ...base,
      id: doc.id,
      active: Boolean(d.active ?? true),
      label: String(d.label ?? ""),
      asset: String(d.asset ?? ""),
      assetSymbol: String(d.assetSymbol ?? ""),
      assetType: String(d.assetType ?? ""),
      liquidity: String(d.liquidity ?? ""),
      riskFactor: String(d.riskFactor ?? ""),
      accountCategory: String(d.accountCategory ?? ""),
      assetMedium: String(d.assetMedium ?? ""),
      platform: String(d.platform ?? ""),
      investmentType: String(d.investmentType ?? ""),
      notes: String(d.notes ?? ""),
      source: d.source ?? "manual",
      externalId: d.externalId,
      autoPortfolioAssetId: d.autoPortfolioAssetId,
    } as Holding;
  });

  const snapshotsSnap = await userRef.collection(SNAPSHOTS_COLLECTION).get();
  const loadedSnapshots = await Promise.all(
    snapshotsSnap.docs.map(async (snapDoc) => {
      const sData = snapDoc.data();
      const linesSnap = await snapDoc.ref.collection(HOLDING_SNAPSHOTS_COLLECTION).get();
      const lines: HoldingSnapshot[] = linesSnap.docs.map((lDoc) => {
        const lData = lDoc.data();
        return {
          holdingId: String(lData.holdingId ?? lDoc.id),
          amount: Number(lData.amount ?? 0),
          price: Number(lData.price ?? 0),
          value: Number(lData.value ?? 0),
          useCalculated: Boolean(lData.useCalculated ?? true),
        };
      });

      const rawDate = String(sData.date ?? "");
      const normalizedDate = normalizeSnapshotDate(rawDate);

      return {
        id: snapDoc.id,
        date: normalizedDate || rawDate,
        notes: String(sData.notes ?? ""),
        totalValue: Number(sData.totalValue ?? lines.reduce((acc, curr) => acc + curr.value, 0)),
        lines,
      };
    }),
  );

  loadedSnapshots.sort((a, b) => b.date.localeCompare(a.date));
  data.snapshots = loadedSnapshots;

  const cashflowSnap = await userRef.collection(CASHFLOW_RECORDS_COLLECTION).get();
  data.cashflow.records = cashflowSnap.docs.map((doc) => {
    const d = doc.data();
    return {
      id: doc.id,
      year: Number(d.year ?? new Date().getFullYear()),
      month: Number(d.month ?? new Date().getMonth() + 1),
      notes: String(d.notes ?? ""),
      incomes: Array.isArray(d.incomes) ? d.incomes : [],
      allocations: Array.isArray(d.allocations) ? d.allocations : [],
    };
  });

  const incomeSourcesSnap = await userRef.collection(INCOME_SOURCES_COLLECTION).get();
  data.cashflow.incomeSources = incomeSourcesSnap.docs.map((doc) => {
    const d = doc.data();
    return {
      id: doc.id,
      name: String(d.name ?? ""),
      description: String(d.description ?? ""),
      showOnDashboard: Boolean(d.showOnDashboard ?? true),
    };
  });

  const expenseCategoriesSnap = await userRef.collection(EXPENSE_CATEGORIES_COLLECTION).get();
  data.cashflow.expenseCategories = expenseCategoriesSnap.docs.map((doc) => {
    const d = doc.data();
    return {
      id: doc.id,
      name: String(d.name ?? ""),
      description: String(d.description ?? ""),
      isPortfolioCashflow: Boolean(d.isPortfolioCashflow ?? false),
      showOnDashboard: Boolean(d.showOnDashboard ?? true),
    };
  });

  const [connectionsSnap, autoAssetsSnap, shareSnap] = await Promise.all([
    userRef.collection(AUTO_CONNECTIONS_COLLECTION).get(),
    userRef.collection(AUTO_ASSETS_COLLECTION).get(),
    userRef.collection(SHARE_TOKENS_COLLECTION).get(),
  ]);

  data.autoPortfolio.connections = connectionsSnap.docs.map((d) => ({
    ...(d.data() as unknown as PortfolioData["autoPortfolio"]["connections"][number]),
    id: d.id,
  }));
  data.autoPortfolio.assets = autoAssetsSnap.docs.map((d) => ({
    ...(d.data() as unknown as PortfolioData["autoPortfolio"]["assets"][number]),
    id: d.id,
  }));
  data.shareTokens = shareSnap.docs.map((d) => ({
    ...(d.data() as unknown as PortfolioData["shareTokens"][number]),
    token: d.id,
  }));

  return normalizePortfolioData(data);
}

export async function addOrUpdateHolding(
  userId: string,
  holdingInput: Partial<Holding> & { asset?: string; customFields?: Record<string, string> },
): Promise<{ success: boolean; id: string; message: string }> {
  const adminDb = requireAdminDb();
  const effectiveUserId = await resolveEffectiveUserId(adminDb, userId);
  const userRef = adminDb.collection(USER_COLLECTION).doc(effectiveUserId);
  const holdingsCol = userRef.collection(HOLDINGS_COLLECTION);

  let holdingId = holdingInput.id;
  if (!holdingId && holdingInput.asset) {
    const existing = await holdingsCol.where("asset", "==", holdingInput.asset).limit(1).get();
    if (!existing.empty) {
      holdingId = existing.docs[0].id;
    }
  }
  if (!holdingId) {
    holdingId = holdingsCol.doc().id;
  }

  const holdingDoc = holdingsCol.doc(holdingId);
  const currentSnap = await holdingDoc.get();
  const currentData = currentSnap.data() || {};

  const { customFields, ...restInput } = holdingInput;
  const cleanedCustom: Record<string, string> = {};
  if (customFields && typeof customFields === "object") {
    for (const [k, v] of Object.entries(customFields)) {
      if (typeof v === "string") cleanedCustom[k] = v;
    }
  }

  const updatedRecord = {
    ...currentData,
    ...restInput,
    ...cleanedCustom,
    id: holdingId,
    active: holdingInput.active ?? currentData.active ?? true,
    updatedAt: new Date().toISOString(),
  };

  await holdingDoc.set(updatedRecord, { merge: true });

  return {
    success: true,
    id: holdingId,
    message: currentSnap.exists
      ? `Holding '${updatedRecord.asset || holdingId}' updated.`
      : `Holding '${updatedRecord.asset || holdingId}' created.`,
  };
}

export async function batchUpdateHoldingsForUser(
  userId: string,
  updates: Array<{ idOrAsset: string; patch: Partial<Holding> & Record<string, unknown> }>,
): Promise<{ success: boolean; backupId: string; updatedCount: number; skipped: string[] }> {
  const adminDb = requireAdminDb();
  const effectiveUserId = await resolveEffectiveUserId(adminDb, userId);
  const backup = await createMcpBackup(effectiveUserId, "Auto backup before AI batch holding edit", "mcp_batch_update");

  const userRef = adminDb.collection(USER_COLLECTION).doc(effectiveUserId);
  const holdingsSnap = await userRef.collection(HOLDINGS_COLLECTION).get();
  const docs = holdingsSnap.docs;

  let updatedCount = 0;
  const skipped: string[] = [];

  for (const item of updates) {
    const target = item.idOrAsset.trim();
    const match =
      docs.find((d) => d.id === target) ??
      docs.find((d) => String(d.data().asset ?? "").toLowerCase() === target.toLowerCase());
    if (!match) {
      skipped.push(target);
      continue;
    }
    await match.ref.set(
      {
        ...item.patch,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
    updatedCount += 1;
  }

  return {
    success: true,
    backupId: backup.id,
    updatedCount,
    skipped,
  };
}

export async function getMasterDataForUser(userId: string) {
  const portfolio = await getPortfolioForUser(userId);
  return {
    holdingLabels: getHoldingLabels(portfolio.settings),
    masters: portfolio.masters,
  };
}

export async function upsertMasterItemForUser(
  userId: string,
  input: {
    category: string;
    id?: string;
    name: string;
    symbol?: string;
    type?: string;
    priceSource?: MasterItem["priceSource"];
    priceTicker?: string;
    priceUnit?: MasterItem["priceUnit"];
  },
): Promise<{ success: boolean; category: string; item: MasterItem; propagatedHoldingsCount: number }> {
  const adminDb = requireAdminDb();
  const effectiveUserId = await resolveEffectiveUserId(adminDb, userId);
  const userRef = adminDb.collection(USER_COLLECTION).doc(effectiveUserId);
  const colRef = userRef.collection(masterCollectionName(input.category));

  let docRef = input.id ? colRef.doc(input.id) : null;
  if (!docRef) {
    const allSnap = await colRef.get();
    const byName = allSnap.docs.find((d) => String(d.data().name ?? "").toLowerCase() === input.name.trim().toLowerCase());
    const bySymbol =
      !byName && input.symbol
        ? allSnap.docs.find((d) => String(d.data().symbol ?? "").toLowerCase() === input.symbol!.trim().toLowerCase())
        : undefined;
    docRef = (byName ?? bySymbol)?.ref ?? colRef.doc();
  }

  const prevSnap = await docRef.get();
  const prevData = prevSnap.data() || {};
  const previousName = String(prevData.name ?? "");
  const nextName = input.name.trim();

  const item: MasterItem = {
    id: docRef.id,
    name: nextName,
    symbol: input.symbol !== undefined ? input.symbol.trim().toUpperCase() : String(prevData.symbol ?? ""),
    type: input.type !== undefined ? input.type.trim() : String(prevData.type ?? ""),
    priceSource: input.priceSource ?? (prevData.priceSource as MasterItem["priceSource"]) ?? "auto",
    priceTicker: input.priceTicker !== undefined ? input.priceTicker.trim() : String(prevData.priceTicker ?? ""),
    priceUnit: input.priceUnit ?? (prevData.priceUnit as MasterItem["priceUnit"]) ?? "toz",
  };

  await docRef.set(
    {
      ...item,
      updatedAt: new Date().toISOString(),
    },
    { merge: true },
  );

  // Propagate rename to holdings if name changed
  let propagatedHoldingsCount = 0;
  if (previousName && previousName !== nextName) {
    const holdingField = holdingFieldByMasterKey[input.category] || input.category;
    const holdingsSnap = await userRef.collection(HOLDINGS_COLLECTION).where(holdingField, "==", previousName).get();
    if (!holdingsSnap.empty) {
      const batch = adminDb.batch();
      holdingsSnap.docs.forEach((hDoc) => {
        batch.set(hDoc.ref, { [holdingField]: nextName, updatedAt: new Date().toISOString() }, { merge: true });
        propagatedHoldingsCount += 1;
      });
      await batch.commit();
    }
  }

  return {
    success: true,
    category: input.category,
    item,
    propagatedHoldingsCount,
  };
}

export async function deleteMasterItemForUser(
  userId: string,
  input: { category: string; idOrName: string },
): Promise<{ success: boolean; message: string }> {
  const adminDb = requireAdminDb();
  const effectiveUserId = await resolveEffectiveUserId(adminDb, userId);
  const colRef = adminDb.collection(USER_COLLECTION).doc(effectiveUserId).collection(masterCollectionName(input.category));

  const direct = await colRef.doc(input.idOrName).get();
  if (direct.exists) {
    await direct.ref.delete();
    return { success: true, message: `Deleted '${input.idOrName}' from '${input.category}'.` };
  }

  const allSnap = await colRef.get();
  const byName = allSnap.docs.find((d) => String(d.data().name ?? "").toLowerCase() === input.idOrName.trim().toLowerCase());
  if (!byName) {
    return { success: false, message: `Item '${input.idOrName}' not found in '${input.category}'.` };
  }

  await byName.ref.delete();
  return { success: true, message: `Deleted '${byName.data().name}' from '${input.category}'.` };
}

export async function manageHoldingCategoriesForUser(
  userId: string,
  input: { action: "list" | "add" | "rename"; id?: string; name?: string },
) {
  const portfolio = await getPortfolioForUser(userId);
  const currentLabels = getHoldingLabels(portfolio.settings);

  if (input.action === "list") {
    return { success: true, holdingLabels: currentLabels };
  }

  const adminDb = requireAdminDb();
  const effectiveUserId = await resolveEffectiveUserId(adminDb, userId);
  const profileRef = adminDb.collection(USER_COLLECTION).doc(effectiveUserId).collection(PROFILE_COLLECTION).doc(PROFILE_DOC);

  if (input.action === "add") {
    const cleanName = String(input.name ?? "").trim();
    if (!cleanName) throw new Error("Category name is required for 'add'.");
    const slugId = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "custom";
    const uniqueId = `${slugId}-${Math.random().toString(36).substring(2, 7)}`;
    const nextLabels = [...currentLabels, { id: uniqueId, name: cleanName }];
    await profileRef.set({ settings: { holdingLabels: nextLabels }, updatedAt: new Date().toISOString() }, { merge: true });
    return { success: true, added: { id: uniqueId, name: cleanName }, holdingLabels: nextLabels };
  }

  if (input.action === "rename") {
    const targetId = String(input.id ?? "").trim();
    const cleanName = String(input.name ?? "").trim();
    if (!targetId || !cleanName) throw new Error("Both 'id' and 'name' are required for 'rename'.");
    const nextLabels = currentLabels.map((l) => (l.id === targetId ? { ...l, name: cleanName } : l));
    await profileRef.set({ settings: { holdingLabels: nextLabels }, updatedAt: new Date().toISOString() }, { merge: true });
    return { success: true, holdingLabels: nextLabels };
  }

  throw new Error("Unsupported action.");
}

export async function createMcpBackup(userId: string, label: string, reason = "mcp") {
  const adminDb = requireAdminDb();
  const effectiveUserId = await resolveEffectiveUserId(adminDb, userId);
  const portfolio = await getPortfolioForUser(effectiveUserId);

  const sanitized: PortfolioData = {
    ...portfolio,
    settings: {
      ...portfolio.settings,
      priceServices: {
        ...portfolio.settings.priceServices,
        alphaVantageApiKey: "",
        finnhubApiKey: "",
        metalsDevApiKey: "",
        coinGeckoApiKey: "",
        coinMarketCapApiKey: "",
        twelveDataApiKey: "",
      },
      ai: { ...portfolio.settings.ai, apiKey: "" },
      mcp: { enabled: portfolio.settings.mcp?.enabled ?? true, apiKey: "" },
    },
  };

  const createdAt = new Date().toISOString();
  const id = `backup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const summary = {
    holdings: sanitized.holdings.length,
    snapshots: sanitized.snapshots.length,
    cashflowRecords: sanitized.cashflow.records.length,
    masterAssets: (sanitized.masters.assets ?? []).length,
  };

  await adminDb
    .collection(USER_COLLECTION)
    .doc(effectiveUserId)
    .collection(BACKUPS_COLLECTION)
    .doc(id)
    .set({
      id,
      label: label.trim() || "MCP Backup",
      reason,
      createdAt,
      summary,
      payloadJson: JSON.stringify(sanitized),
    });

  return { id, label: label.trim() || "MCP Backup", reason, createdAt, summary };
}

export async function listMcpBackups(userId: string) {
  const adminDb = requireAdminDb();
  const effectiveUserId = await resolveEffectiveUserId(adminDb, userId);
  const snap = await adminDb
    .collection(USER_COLLECTION)
    .doc(effectiveUserId)
    .collection(BACKUPS_COLLECTION)
    .orderBy("createdAt", "desc")
    .limit(15)
    .get();

  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      label: String(data.label ?? "Backup"),
      reason: String(data.reason ?? "manual"),
      createdAt: String(data.createdAt ?? ""),
      summary: data.summary ?? {},
    };
  });
}

export async function restoreMcpBackup(userId: string, backupId: string) {
  const adminDb = requireAdminDb();
  const effectiveUserId = await resolveEffectiveUserId(adminDb, userId);
  const userRef = adminDb.collection(USER_COLLECTION).doc(effectiveUserId);
  const backupDoc = await userRef.collection(BACKUPS_COLLECTION).doc(backupId).get();
  if (!backupDoc.exists) {
    throw new Error(`Backup '${backupId}' not found.`);
  }

  const raw = backupDoc.data()?.payloadJson;
  if (typeof raw !== "string") {
    throw new Error("Invalid backup payload.");
  }

  const parsed = normalizePortfolioData(JSON.parse(raw) as PortfolioData);

  // Save a pre-restore safety backup first
  const safetyBackup = await createMcpBackup(effectiveUserId, `Pre-restore safety (${backupId})`, "pre_restore");

  // Restore masters & holdings & holdingLabels
  const batch = adminDb.batch();
  batch.set(
    userRef.collection(PROFILE_COLLECTION).doc(PROFILE_DOC),
    {
      settings: {
        holdingLabels: parsed.settings.holdingLabels,
        dss: parsed.settings.dss,
      },
      updatedAt: new Date().toISOString(),
    },
    { merge: true },
  );

  for (const [key, items] of Object.entries(parsed.masters)) {
    const colName = masterCollectionName(key);
    items.forEach((item) => {
      batch.set(userRef.collection(colName).doc(item.id), item);
    });
  }

  parsed.holdings.forEach((holding) => {
    batch.set(userRef.collection(HOLDINGS_COLLECTION).doc(holding.id), holding);
  });

  await batch.commit();

  return {
    success: true,
    restoredBackupId: backupId,
    safetyBackupId: safetyBackup.id,
    restoredHoldings: parsed.holdings.length,
    restoredMasterCategories: Object.keys(parsed.masters).length,
  };
}

export async function recordCashflow(
  userId: string,
  entry: {
    year: number;
    month: number;
    type: "income" | "allocation";
    categoryOrSourceName: string;
    amount: number;
    notes?: string;
  },
): Promise<{ success: boolean; message: string }> {
  const adminDb = requireAdminDb();
  const effectiveUserId = await resolveEffectiveUserId(adminDb, userId);
  const userRef = adminDb.collection(USER_COLLECTION).doc(effectiveUserId);
  const docId = `${entry.year}-${String(entry.month).padStart(2, "0")}`;
  const recordDoc = userRef.collection(CASHFLOW_RECORDS_COLLECTION).doc(docId);
  const snap = await recordDoc.get();

  const recordData = snap.exists
    ? snap.data()
    : {
        id: docId,
        year: entry.year,
        month: entry.month,
        notes: entry.notes || "",
        incomes: [],
        allocations: [],
      };

  const id = `item_${Date.now()}`;
  if (entry.type === "income") {
    recordData?.incomes.push({
      id,
      sourceId: entry.categoryOrSourceName,
      name: entry.categoryOrSourceName,
      amount: entry.amount,
      notes: entry.notes || "",
    });
  } else {
    recordData?.allocations.push({
      id,
      categoryId: entry.categoryOrSourceName,
      name: entry.categoryOrSourceName,
      amount: entry.amount,
      notes: entry.notes || "",
    });
  }

  recordData!.updatedAt = new Date().toISOString();
  await recordDoc.set(recordData!, { merge: true });

  return {
    success: true,
    message: `Recorded ${entry.type} of Rp ${entry.amount.toLocaleString("id-ID")} for ${entry.year}/${entry.month}.`,
  };
}
