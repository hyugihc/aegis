import type { DocumentData, Firestore, WriteBatch } from "firebase-admin/firestore";
import {
  ServerQuotaGuardError,
  assertServerFirestoreAllowed,
  checkServerFirestoreAllowed,
  recordServerFirestoreOp,
} from "@/lib/firebase-quota-guard-server";
import { getAdminFirestore } from "./firebase-admin";
import {
  MCP_CACHE_TTL,
  invalidateUserDataCache,
  invalidateUserSlice,
  mcpCacheFindByPrefix,
  mcpCacheGet,
  mcpCacheGetOrFetch,
  mcpCacheGetStale,
  mcpCacheSet,
} from "./cache";
import {
  emptyPortfolio,
  getHoldingLabels,
  holdingFieldByMasterKey,
  normalizePortfolioData,
  type CashflowRecord,
  type Holding,
  type HoldingSnapshot,
  type MasterItem,
  type PortfolioData,
  type Snapshot,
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

const BATCH_CHUNK_SIZE = 450;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}/;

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

async function cachedAdminRead<T>(
  key: string,
  ttlMs: number,
  source: string,
  fetcher: () => Promise<{ value: T; readsCount: number }>,
): Promise<T> {
  const fresh = mcpCacheGet<T>(key);
  if (fresh !== undefined) {
    return fresh;
  }

  const guard = checkServerFirestoreAllowed("read", 1, source);
  if (!guard.allowed) {
    const stale = mcpCacheGetStale<T>(key);
    if (stale !== undefined) {
      return stale;
    }
    throw new ServerQuotaGuardError(
      guard.reason || `Operasi baca Firebase (${source}) diblokir oleh Quota Guard.`,
      guard.mode === "cache_only" ? "cache_only" : "decision_required",
    );
  }

  return mcpCacheGetOrFetch(key, ttlMs, async () => {
    const res = await fetcher();
    if (res.readsCount > 0) {
      recordServerFirestoreOp("read", res.readsCount);
    }
    return res.value;
  });
}

async function commitAdminBatches(
  adminDb: Firestore,
  ops: Array<(batch: WriteBatch) => void>,
  source = "mcp:batch",
): Promise<void> {
  for (let i = 0; i < ops.length; i += BATCH_CHUNK_SIZE) {
    const batch = adminDb.batch();
    let writes = 0;
    let deletes = 0;
    const trackedBatch = new Proxy(batch, {
      get(target, prop, receiver) {
        if (prop === "set" || prop === "update" || prop === "create") {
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
    const chunk = ops.slice(i, i + BATCH_CHUNK_SIZE);
    for (const op of chunk) {
      op(trackedBatch);
    }
    if (writes > 0) assertServerFirestoreAllowed("write", writes, source);
    if (deletes > 0) assertServerFirestoreAllowed("delete", deletes, source);
    await batch.commit();
    if (writes > 0) recordServerFirestoreOp("write", writes);
    if (deletes > 0) recordServerFirestoreOp("delete", deletes);
  }
}

export interface CachedProfileData {
  effectiveUserId: string;
  exists: boolean;
  rawData: Record<string, unknown> | null;
  profile: PortfolioData["profile"];
  settings: PortfolioData["settings"];
}

interface CachedMasterCategoryEntry {
  items: MasterItem[];
  fromFirestore: boolean;
}

export interface SnapshotSummaryItem {
  id: string;
  date: string;
  totalValue: number;
  notes: string;
  holdingsCount: number;
}

export interface BackupSummaryItem {
  id: string;
  label: string;
  reason: string;
  createdAt: string;
  summary: Record<string, unknown>;
}

function buildProfileData(
  effectiveUserId: string,
  exists: boolean,
  rawData: Record<string, unknown> | null,
): CachedProfileData {
  const base = emptyPortfolio();
  if (exists && rawData) {
    base.profile = {
      displayName: String(rawData.displayName ?? base.profile.displayName),
      email: String(rawData.email ?? base.profile.email),
      currency: "IDR",
    };
    if (rawData.settings && typeof rawData.settings === "object") {
      base.settings = {
        ...base.settings,
        ...(rawData.settings as Partial<PortfolioData["settings"]>),
      };
    }
  }
  const normalized = normalizePortfolioData(base);
  return {
    effectiveUserId,
    exists,
    rawData,
    profile: normalized.profile,
    settings: normalized.settings,
  };
}

function mapHoldingDoc(id: string, d: DocumentData): Holding {
  const base: Record<string, unknown> = { ...d };
  return {
    ...base,
    id,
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
}

function mapMasterDoc(id: string, d: DocumentData): MasterItem {
  return {
    id,
    name: String(d.name ?? ""),
    symbol: d.symbol ? String(d.symbol) : undefined,
    type: d.type ? String(d.type) : undefined,
    priceSource: d.priceSource,
    priceTicker: d.priceTicker,
    priceUnit: d.priceUnit,
  };
}

function mapCashflowDoc(id: string, d: DocumentData): CashflowRecord {
  return {
    id,
    year: Number(d.year ?? new Date().getFullYear()),
    month: Number(d.month ?? new Date().getMonth() + 1),
    notes: String(d.notes ?? ""),
    incomes: Array.isArray(d.incomes) ? d.incomes : [],
    allocations: Array.isArray(d.allocations) ? d.allocations : [],
  };
}

function mapEmbeddedSnapshotDoc(snapId: string, sData: DocumentData): Snapshot | null {
  if (!Array.isArray(sData.lines)) return null;
  const lines: HoldingSnapshot[] = sData.lines.map((rawItem: unknown) => {
    const lData = (rawItem && typeof rawItem === "object" ? rawItem : {}) as Record<string, unknown>;
    return {
      holdingId: String(lData.holdingId ?? ""),
      amount: Number(lData.amount ?? 0),
      price: Number(lData.price ?? 0),
      value: Number(lData.value ?? 0),
      useCalculated: Boolean(lData.useCalculated ?? true),
    };
  });
  const rawDate = String(sData.date ?? "");
  const normalizedDate = normalizeSnapshotDate(rawDate);
  return {
    id: snapId,
    date: normalizedDate || rawDate,
    notes: String(sData.notes ?? ""),
    totalValue: Number(sData.totalValue ?? lines.reduce((acc, curr) => acc + curr.value, 0)),
    lines,
  };
}

function createMcpSyncRevision(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildSyncMetaPatch(domains: string[]) {
  const rev = createMcpSyncRevision();
  return {
    syncMeta: {
      revision: rev,
      domains: Object.fromEntries(domains.map((d) => [d, rev])),
    },
  };
}

async function bumpMcpSyncMeta(adminDb: Firestore, effectiveUserId: string, domains: string[]): Promise<void> {
  try {
    const check = checkServerFirestoreAllowed("write", 1, "mcp:bumpSyncMeta");
    if (!check.allowed) return;
    await adminDb
      .collection(USER_COLLECTION)
      .doc(effectiveUserId)
      .collection(PROFILE_COLLECTION)
      .doc(PROFILE_DOC)
      .set(buildSyncMetaPatch(domains), { merge: true });
    recordServerFirestoreOp("write", 1);
    invalidateUserSlice(effectiveUserId, "profile");
  } catch {
    // Non-fatal: MCP mutation already succeeded
  }
}

function mapSnapshotFromDocs(
  snapId: string,
  sData: DocumentData,
  lineDocs: Array<{ id: string; data: () => DocumentData }>,
): Snapshot {
  const lines: HoldingSnapshot[] = lineDocs.map((lDoc) => {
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
    id: snapId,
    date: normalizedDate || rawDate,
    notes: String(sData.notes ?? ""),
    totalValue: Number(sData.totalValue ?? lines.reduce((acc, curr) => acc + curr.value, 0)),
    lines,
  };
}

function isPlainValueEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  if (typeof a === "object" && typeof b === "object") {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

export function primeProfileCache(
  effectiveUserId: string,
  exists: boolean,
  rawData: Record<string, unknown> | null,
): CachedProfileData {
  const built = buildProfileData(effectiveUserId, exists, rawData);
  mcpCacheSet(`u:${effectiveUserId}:profile`, built, MCP_CACHE_TTL.PROFILE);
  return built;
}

export async function getRawProfileDocCached(
  adminDb: Firestore,
  effectiveUserId: string,
): Promise<CachedProfileData> {
  return cachedAdminRead(`u:${effectiveUserId}:profile`, MCP_CACHE_TTL.PROFILE, "mcp:profile", async () => {
    const snap = await adminDb
      .collection(USER_COLLECTION)
      .doc(effectiveUserId)
      .collection(PROFILE_COLLECTION)
      .doc(PROFILE_DOC)
      .get();
    return {
      value: buildProfileData(
        effectiveUserId,
        snap.exists,
        snap.exists ? ((snap.data() as Record<string, unknown>) ?? {}) : null,
      ),
      readsCount: 1,
    };
  });
}

async function getLatestSnapshotDateForCandidate(
  adminDb: Firestore,
  candidateId: string,
): Promise<string> {
  try {
    const colRef = adminDb
      .collection(USER_COLLECTION)
      .doc(candidateId)
      .collection(SNAPSHOTS_COLLECTION);
    const topSnap = await colRef.orderBy("date", "desc").limit(1).select("date").get();
    recordServerFirestoreOp("read", Math.max(1, topSnap.size));
    if (topSnap.empty) return "";

    const rawTopDate = String(topSnap.docs[0].data()?.date ?? "");
    if (ISO_DATE_RE.test(rawTopDate.trim())) {
      return normalizeSnapshotDate(rawTopDate);
    }

    // Legacy non-ISO date format fallback (e.g. DD/MM/YYYY)
    const allDatesSnap = await colRef.select("date").get();
    recordServerFirestoreOp("read", Math.max(1, allDatesSnap.size));
    let best = "";
    for (const doc of allDatesSnap.docs) {
      const norm = normalizeSnapshotDate(String(doc.data()?.date ?? ""));
      if (norm > best) best = norm;
    }
    return best;
  } catch {
    return "";
  }
}

export async function resolveEffectiveUserId(adminDb: Firestore, userId: string): Promise<string> {
  return cachedAdminRead(`uid:${userId}`, MCP_CACHE_TTL.EFFECTIVE_USER_ID, "mcp:resolveUser", async () => {
    const initialUserDoc = adminDb.collection(USER_COLLECTION).doc(userId);
    const initialProfileSnap = await initialUserDoc
      .collection(PROFILE_COLLECTION)
      .doc(PROFILE_DOC)
      .get();
    let readsCount = 1;

    const directCandidates = new Set<string>([userId]);
    if (initialProfileSnap.exists) {
      if (mcpCacheGet(`u:${userId}:profile`) === undefined) {
        primeProfileCache(
          userId,
          true,
          (initialProfileSnap.data() as Record<string, unknown>) ?? {},
        );
      }
      const email = initialProfileSnap.data()?.email;
      if (email) directCandidates.add(String(email));
    }

    const directList = Array.from(directCandidates);
    const directDates = await Promise.all(
      directList.map((cId) => getLatestSnapshotDateForCandidate(adminDb, cId)),
    );

    let bestUserId = userId;
    let bestLatestDate = "";
    directList.forEach((cId, index) => {
      const normDate = directDates[index];
      if (normDate > bestLatestDate) {
        bestLatestDate = normDate;
        bestUserId = cId;
      }
    });

    // Fast exit: direct profile/email candidate already owns snapshot data — skip full users scan
    if (initialProfileSnap.exists && bestLatestDate !== "") {
      mcpCacheSet(`uid:${bestUserId}`, bestUserId, MCP_CACHE_TTL.EFFECTIVE_USER_ID);
      return { value: bestUserId, readsCount };
    }

    // Fallback scan only when profile didn't exist or had no snapshots
    const fallbackCandidates: string[] = [];
    try {
      const allUsersSnap = await adminDb.collection(USER_COLLECTION).select().limit(10).get();
      readsCount += Math.max(1, allUsersSnap.size);
      allUsersSnap.docs.forEach((doc) => {
        if (!directCandidates.has(doc.id)) {
          fallbackCandidates.push(doc.id);
        }
      });
    } catch {
      // Ignore listing error
    }

    if (fallbackCandidates.length > 0) {
      const fallbackDates = await Promise.all(
        fallbackCandidates.map((cId) => getLatestSnapshotDateForCandidate(adminDb, cId)),
      );
      fallbackCandidates.forEach((cId, index) => {
        const normDate = fallbackDates[index];
        if (normDate > bestLatestDate) {
          bestLatestDate = normDate;
          bestUserId = cId;
        }
      });
    }

    mcpCacheSet(`uid:${bestUserId}`, bestUserId, MCP_CACHE_TTL.EFFECTIVE_USER_ID);
    return { value: bestUserId, readsCount };
  });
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

async function resolveContext(userId: string): Promise<{ adminDb: Firestore | null; effectiveUserId: string }> {
  const adminDb = getAdminFirestore();
  if (!adminDb) {
    return { adminDb: null, effectiveUserId: userId };
  }
  const effectiveUserId = await resolveEffectiveUserId(adminDb, userId);
  return { adminDb, effectiveUserId };
}

async function getPortfolioFallback(userId: string): Promise<PortfolioData> {
  assertServerFirestoreAllowed("read", 1, "mcp:fallbackLoad");
  try {
    const res = await loadPortfolioFromFirestore(userId);
    recordServerFirestoreOp("read", 1);
    return res.data;
  } catch (err) {
    console.error("[Aegis MCP] Fallback loadPortfolioFromFirestore error:", err);
    throw new Error(
      "Firebase Admin credentials are not configured and client fallback failed. Please configure FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in environment variables.",
    );
  }
}

export async function getProfileAndSettingsForUser(userId: string): Promise<CachedProfileData> {
  const { adminDb, effectiveUserId } = await resolveContext(userId);
  if (!adminDb) {
    const portfolio = await getPortfolioFallback(userId);
    return {
      effectiveUserId,
      exists: true,
      rawData: null,
      profile: portfolio.profile,
      settings: portfolio.settings,
    };
  }
  return getRawProfileDocCached(adminDb, effectiveUserId);
}

export async function getHoldingsForUser(userId: string): Promise<Holding[]> {
  const { adminDb, effectiveUserId } = await resolveContext(userId);
  if (!adminDb) {
    const portfolio = await getPortfolioFallback(userId);
    return portfolio.holdings;
  }
  return cachedAdminRead(`u:${effectiveUserId}:holdings`, MCP_CACHE_TTL.HOLDINGS, "mcp:holdings", async () => {
    const holdingsSnap = await adminDb
      .collection(USER_COLLECTION)
      .doc(effectiveUserId)
      .collection(HOLDINGS_COLLECTION)
      .orderBy("asset")
      .get();
    return {
      value: holdingsSnap.docs.map((doc) => mapHoldingDoc(doc.id, doc.data())),
      readsCount: Math.max(1, holdingsSnap.size),
    };
  });
}

async function getLatestSnapshotAdmin(adminDb: Firestore, effectiveUserId: string): Promise<Snapshot | null> {
  return cachedAdminRead(`u:${effectiveUserId}:latestSnapshot`, MCP_CACHE_TTL.SNAPSHOT, "mcp:latestSnapshot", async () => {
    const colRef = adminDb
      .collection(USER_COLLECTION)
      .doc(effectiveUserId)
      .collection(SNAPSHOTS_COLLECTION);
    const topSnap = await colRef.orderBy("date", "desc").limit(1).get();
    let readsCount = Math.max(1, topSnap.size);
    if (topSnap.empty) return { value: null, readsCount };

    let targetDoc = topSnap.docs[0];
    const rawTopDate = String(targetDoc.data()?.date ?? "");

    if (!ISO_DATE_RE.test(rawTopDate.trim())) {
      const allDocs = await colRef.get();
      readsCount += Math.max(1, allDocs.size);
      let bestDate = "";
      for (const doc of allDocs.docs) {
        const norm = normalizeSnapshotDate(String(doc.data()?.date ?? ""));
        if (norm >= bestDate) {
          bestDate = norm;
          targetDoc = doc;
        }
      }
    }

    const embedded = mapEmbeddedSnapshotDoc(targetDoc.id, targetDoc.data() || {});
    let snapshot: Snapshot;
    if (embedded) {
      snapshot = embedded;
    } else {
      const linesSnap = await targetDoc.ref.collection(HOLDING_SNAPSHOTS_COLLECTION).get();
      readsCount += Math.max(1, linesSnap.size);
      snapshot = mapSnapshotFromDocs(targetDoc.id, targetDoc.data(), linesSnap.docs);
    }
    mcpCacheSet(`u:${effectiveUserId}:snapshot:${snapshot.id}`, snapshot, MCP_CACHE_TTL.SNAPSHOT_BY_ID);
    return { value: snapshot, readsCount };
  });
}

export async function getLatestSnapshotForUser(userId: string): Promise<Snapshot | null> {
  const { adminDb, effectiveUserId } = await resolveContext(userId);
  if (!adminDb) {
    const portfolio = await getPortfolioFallback(userId);
    const sorted = portfolio.snapshots.slice().sort((a, b) => b.date.localeCompare(a.date));
    return sorted[0] ?? null;
  }
  return getLatestSnapshotAdmin(adminDb, effectiveUserId);
}

export async function getSnapshotByIdForUser(userId: string, snapshotId: string): Promise<Snapshot | null> {
  const { adminDb, effectiveUserId } = await resolveContext(userId);
  if (!adminDb) {
    const portfolio = await getPortfolioFallback(userId);
    return portfolio.snapshots.find((s) => s.id === snapshotId) ?? null;
  }

  const cachedLatest = mcpCacheGet<Snapshot | null>(`u:${effectiveUserId}:latestSnapshot`);
  if (cachedLatest && cachedLatest.id === snapshotId) {
    return cachedLatest;
  }

  return cachedAdminRead(
    `u:${effectiveUserId}:snapshot:${snapshotId}`,
    MCP_CACHE_TTL.SNAPSHOT_BY_ID,
    "mcp:snapshotById",
    async () => {
      const snapDoc = await adminDb
        .collection(USER_COLLECTION)
        .doc(effectiveUserId)
        .collection(SNAPSHOTS_COLLECTION)
        .doc(snapshotId)
        .get();
      let readsCount = 1;
      if (!snapDoc.exists) return { value: null, readsCount };
      const sData = snapDoc.data() || {};
      const embedded = mapEmbeddedSnapshotDoc(snapDoc.id, sData);
      if (embedded) {
        return { value: embedded, readsCount };
      }
      const linesSnap = await snapDoc.ref.collection(HOLDING_SNAPSHOTS_COLLECTION).get();
      readsCount += Math.max(1, linesSnap.size);
      return { value: mapSnapshotFromDocs(snapDoc.id, sData, linesSnap.docs), readsCount };
    },
  );
}

export async function getPortfolioSummaryContext(userId: string): Promise<{
  profile: PortfolioData["profile"];
  settings: PortfolioData["settings"];
  holdings: Holding[];
  latestSnapshot: Snapshot | null;
}> {
  const { adminDb, effectiveUserId } = await resolveContext(userId);
  if (!adminDb) {
    const portfolio = await getPortfolioFallback(userId);
    const sorted = portfolio.snapshots.slice().sort((a, b) => b.date.localeCompare(a.date));
    return {
      profile: portfolio.profile,
      settings: portfolio.settings,
      holdings: portfolio.holdings,
      latestSnapshot: sorted[0] ?? null,
    };
  }

  const [profileData, holdings, latestSnap] = await Promise.all([
    getRawProfileDocCached(adminDb, effectiveUserId),
    getHoldingsForUser(effectiveUserId),
    getLatestSnapshotAdmin(adminDb, effectiveUserId),
  ]);

  return {
    profile: profileData.profile,
    settings: profileData.settings,
    holdings,
    latestSnapshot: latestSnap,
  };
}

export async function getDssContext(
  userId: string,
  snapshotId?: string,
): Promise<{
  portfolioShell: PortfolioData;
}> {
  const { adminDb, effectiveUserId } = await resolveContext(userId);
  if (!adminDb) {
    return { portfolioShell: await getPortfolioFallback(userId) };
  }

  const [profileData, holdings, targetSnapshot] = await Promise.all([
    getRawProfileDocCached(adminDb, effectiveUserId),
    getHoldingsForUser(effectiveUserId),
    snapshotId
      ? getSnapshotByIdForUser(effectiveUserId, snapshotId)
      : getLatestSnapshotAdmin(adminDb, effectiveUserId),
  ]);

  const shell = emptyPortfolio();
  shell.profile = profileData.profile;
  shell.settings = profileData.settings;
  shell.holdings = holdings;
  shell.snapshots = targetSnapshot ? [targetSnapshot] : [];

  return { portfolioShell: shell };
}

export async function getSnapshotHealthForUser(
  userId: string,
): Promise<{ latestSnapshotDate: string; snapshotsCount: number }> {
  const { adminDb, effectiveUserId } = await resolveContext(userId);
  if (!adminDb) {
    const portfolio = await getPortfolioFallback(userId);
    const sorted = portfolio.snapshots.slice().sort((a, b) => b.date.localeCompare(a.date));
    return {
      latestSnapshotDate: sorted[0]?.date || "None",
      snapshotsCount: portfolio.snapshots.length,
    };
  }

  return cachedAdminRead(`u:${effectiveUserId}:snapshotHealth`, MCP_CACHE_TTL.SNAPSHOT, "mcp:snapshotHealth", async () => {
    const colRef = adminDb
      .collection(USER_COLLECTION)
      .doc(effectiveUserId)
      .collection(SNAPSHOTS_COLLECTION);

    const [countSnap, topSnap] = await Promise.all([
      colRef.count().get(),
      colRef.orderBy("date", "desc").limit(1).select("date").get(),
    ]);
    let readsCount = 1 + Math.max(1, topSnap.size);

    const snapshotsCount = countSnap.data().count;
    if (topSnap.empty || snapshotsCount === 0) {
      return { value: { latestSnapshotDate: "None", snapshotsCount }, readsCount };
    }

    const rawTopDate = String(topSnap.docs[0].data()?.date ?? "");
    if (ISO_DATE_RE.test(rawTopDate.trim())) {
      return {
        value: {
          latestSnapshotDate: normalizeSnapshotDate(rawTopDate) || "None",
          snapshotsCount,
        },
        readsCount,
      };
    }

    const allDatesSnap = await colRef.select("date").get();
    readsCount += Math.max(1, allDatesSnap.size);
    let bestDate = "";
    for (const doc of allDatesSnap.docs) {
      const norm = normalizeSnapshotDate(String(doc.data()?.date ?? ""));
      if (norm > bestDate) bestDate = norm;
    }
    return {
      value: {
        latestSnapshotDate: bestDate || "None",
        snapshotsCount,
      },
      readsCount,
    };
  });
}

export async function getSnapshotSummariesForUser(
  userId: string,
  requestedLimit = 12,
): Promise<SnapshotSummaryItem[]> {
  const limit = Math.max(1, Math.min(100, Math.floor(requestedLimit) || 12));
  const { adminDb, effectiveUserId } = await resolveContext(userId);

  if (!adminDb) {
    const portfolio = await getPortfolioFallback(userId);
    return portfolio.snapshots
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, limit)
      .map((s) => ({
        id: s.id,
        date: s.date,
        totalValue: s.totalValue,
        notes: s.notes,
        holdingsCount: s.lines.length,
      }));
  }

  const cachedEntries = mcpCacheFindByPrefix<SnapshotSummaryItem[]>(
    `u:${effectiveUserId}:snapshotSummaries:`,
  );
  for (const entry of cachedEntries) {
    const cachedLimit = Number(entry.key.split(":").pop());
    if (Number.isFinite(cachedLimit) && cachedLimit >= limit) {
      return entry.value.slice(0, limit);
    }
  }

  return cachedAdminRead(
    `u:${effectiveUserId}:snapshotSummaries:${limit}`,
    MCP_CACHE_TTL.SNAPSHOT,
    "mcp:snapshotSummaries",
    async () => {
      const colRef = adminDb
        .collection(USER_COLLECTION)
        .doc(effectiveUserId)
        .collection(SNAPSHOTS_COLLECTION);

      const topSnap = await colRef.orderBy("date", "desc").limit(limit).get();
      let readsCount = Math.max(1, topSnap.size);
      let selectedDocs = topSnap.docs;

      const hasNonIso = selectedDocs.some(
        (d) => !ISO_DATE_RE.test(String(d.data()?.date ?? "").trim()),
      );
      if (hasNonIso) {
        const allSnap = await colRef.get();
        readsCount += Math.max(1, allSnap.size);
        selectedDocs = allSnap.docs
          .slice()
          .sort((a, b) => {
            const da = normalizeSnapshotDate(String(a.data()?.date ?? ""));
            const db = normalizeSnapshotDate(String(b.data()?.date ?? ""));
            return db.localeCompare(da);
          })
          .slice(0, limit);
      }

      const value = await Promise.all(
        selectedDocs.map(async (snapDoc) => {
          const sData = snapDoc.data();
          const rawDate = String(sData.date ?? "");
          const date = normalizeSnapshotDate(rawDate) || rawDate;
          const notes = String(sData.notes ?? "");

          if (typeof sData.totalValue === "number" && Number.isFinite(sData.totalValue)) {
            if (typeof sData.holdingsCount === "number" && Number.isFinite(sData.holdingsCount)) {
              return {
                id: snapDoc.id,
                date,
                totalValue: sData.totalValue,
                notes,
                holdingsCount: sData.holdingsCount,
              };
            }
            if (Array.isArray(sData.lines)) {
              return {
                id: snapDoc.id,
                date,
                totalValue: sData.totalValue,
                notes,
                holdingsCount: sData.lines.length,
              };
            }
            const countSnap = await snapDoc.ref.collection(HOLDING_SNAPSHOTS_COLLECTION).count().get();
            readsCount += 1;
            return {
              id: snapDoc.id,
              date,
              totalValue: sData.totalValue,
              notes,
              holdingsCount: countSnap.data().count,
            };
          }

          if (Array.isArray(sData.lines)) {
            const totalValue = sData.lines.reduce((sum: number, rawItem: unknown) => {
              const row = (rawItem && typeof rawItem === "object" ? rawItem : {}) as Record<string, unknown>;
              return sum + Number(row.value ?? 0);
            }, 0);
            return {
              id: snapDoc.id,
              date,
              totalValue,
              notes,
              holdingsCount: sData.lines.length,
            };
          }

          const linesSnap = await snapDoc.ref
            .collection(HOLDING_SNAPSHOTS_COLLECTION)
            .select("value")
            .get();
          readsCount += Math.max(1, linesSnap.size);
          const totalValue = linesSnap.docs.reduce(
            (sum, l) => sum + Number(l.data()?.value ?? 0),
            0,
          );
          return {
            id: snapDoc.id,
            date,
            totalValue,
            notes,
            holdingsCount: linesSnap.size,
          };
        }),
      );

      return { value, readsCount };
    },
  );
}

export async function getCashflowRecordsForUser(
  userId: string,
  year?: number,
): Promise<CashflowRecord[]> {
  const { adminDb, effectiveUserId } = await resolveContext(userId);
  if (!adminDb) {
    const portfolio = await getPortfolioFallback(userId);
    return year !== undefined
      ? portfolio.cashflow.records.filter((r) => r.year === year)
      : portfolio.cashflow.records;
  }

  const cachedAll = mcpCacheGet<CashflowRecord[]>(`u:${effectiveUserId}:cashflow:all`);
  if (cachedAll !== undefined) {
    return year !== undefined ? cachedAll.filter((r) => r.year === year) : cachedAll;
  }

  if (year !== undefined) {
    return cachedAdminRead(
      `u:${effectiveUserId}:cashflow:year:${year}`,
      MCP_CACHE_TTL.CASHFLOW,
      "mcp:cashflowByYear",
      async () => {
        const snap = await adminDb
          .collection(USER_COLLECTION)
          .doc(effectiveUserId)
          .collection(CASHFLOW_RECORDS_COLLECTION)
          .where("year", "==", year)
          .get();
        return {
          value: snap.docs.map((doc) => mapCashflowDoc(doc.id, doc.data())),
          readsCount: Math.max(1, snap.size),
        };
      },
    );
  }

  return cachedAdminRead(`u:${effectiveUserId}:cashflow:all`, MCP_CACHE_TTL.CASHFLOW, "mcp:cashflowAll", async () => {
    const snap = await adminDb
      .collection(USER_COLLECTION)
      .doc(effectiveUserId)
      .collection(CASHFLOW_RECORDS_COLLECTION)
      .get();
    return {
      value: snap.docs.map((doc) => mapCashflowDoc(doc.id, doc.data())),
      readsCount: Math.max(1, snap.size),
    };
  });
}

async function getMasterCategoryEntry(
  adminDb: Firestore,
  effectiveUserId: string,
  category: string,
): Promise<CachedMasterCategoryEntry> {
  return cachedAdminRead<CachedMasterCategoryEntry>(
    `u:${effectiveUserId}:master:${category}`,
    MCP_CACHE_TTL.MASTER,
    `mcp:master:${category}`,
    async () => {
      const colName = masterCollectionName(category);
      const snap = await adminDb
        .collection(USER_COLLECTION)
        .doc(effectiveUserId)
        .collection(colName)
        .orderBy("name")
        .get();
      const readsCount = Math.max(1, snap.size);
      if (!snap.empty) {
        return {
          value: {
            items: snap.docs.map((doc) => mapMasterDoc(doc.id, doc.data())),
            fromFirestore: true,
          },
          readsCount,
        };
      }
      const fallbackDefaults = emptyPortfolio().masters[category] ?? [];
      return {
        value: {
          items: fallbackDefaults,
          fromFirestore: false,
        },
        readsCount,
      };
    },
  );
}

export async function getMasterCategoryForUser(
  userId: string,
  category: string,
): Promise<MasterItem[]> {
  const { adminDb, effectiveUserId } = await resolveContext(userId);
  if (!adminDb) {
    const portfolio = await getPortfolioFallback(userId);
    return portfolio.masters[category] ?? [];
  }
  const entry = await getMasterCategoryEntry(adminDb, effectiveUserId, category);
  return entry.items;
}

export async function getPortfolioForUser(userId: string): Promise<PortfolioData> {
  const adminDb = getAdminFirestore();

  if (!adminDb) {
    return getPortfolioFallback(userId);
  }

  const targetUserId = await resolveEffectiveUserId(adminDb, userId);

  return cachedAdminRead(`u:${targetUserId}:fullPortfolio`, MCP_CACHE_TTL.FULL_PORTFOLIO, "mcp:fullPortfolio", async () => {
    const userRef = adminDb.collection(USER_COLLECTION).doc(targetUserId);
    const profileData = await getRawProfileDocCached(adminDb, targetUserId);

    const data = emptyPortfolio();
    data.profile = profileData.profile;
    data.settings = profileData.settings;

    const holdingLabels = getHoldingLabels(data.settings);
    const activeMasterKeys = Array.from(
      new Set(["assets", "platforms", ...Object.keys(masterCollections), ...holdingLabels.map((l) => l.id)]),
    );

    const [
      masterEntries,
      holdings,
      snapshotsSnap,
      cashflowRecords,
      incomeSourcesSnap,
      expenseCategoriesSnap,
      connectionsSnap,
      autoAssetsSnap,
      shareSnap,
    ] = await Promise.all([
      Promise.all(
        activeMasterKeys.map(async (key) => {
          const entry = await getMasterCategoryEntry(adminDb, targetUserId, key);
          return [key, entry] as const;
        }),
      ),
      getHoldingsForUser(targetUserId),
      userRef.collection(SNAPSHOTS_COLLECTION).get(),
      getCashflowRecordsForUser(targetUserId),
      userRef.collection(INCOME_SOURCES_COLLECTION).get(),
      userRef.collection(EXPENSE_CATEGORIES_COLLECTION).get(),
      userRef.collection(AUTO_CONNECTIONS_COLLECTION).get(),
      userRef.collection(AUTO_ASSETS_COLLECTION).get(),
      userRef.collection(SHARE_TOKENS_COLLECTION).get(),
    ]);

    let readsCount =
      Math.max(1, snapshotsSnap.size) +
      Math.max(1, incomeSourcesSnap.size) +
      Math.max(1, expenseCategoriesSnap.size) +
      Math.max(1, connectionsSnap.size) +
      Math.max(1, autoAssetsSnap.size) +
      Math.max(1, shareSnap.size);

    for (const [key, entry] of masterEntries) {
      if (entry.fromFirestore) {
        (data.masters as Record<string, MasterItem[]>)[key] = entry.items;
      }
    }

    data.holdings = holdings;

    const loadedSnapshots = await Promise.all(
      snapshotsSnap.docs.map(async (snapDoc) => {
        const sData = snapDoc.data();
        const embedded = mapEmbeddedSnapshotDoc(snapDoc.id, sData);
        if (embedded) {
          return embedded;
        }
        const linesSnap = await snapDoc.ref.collection(HOLDING_SNAPSHOTS_COLLECTION).get();
        readsCount += Math.max(1, linesSnap.size);
        return mapSnapshotFromDocs(snapDoc.id, sData, linesSnap.docs);
      }),
    );

    loadedSnapshots.sort((a, b) => b.date.localeCompare(a.date));
    data.snapshots = loadedSnapshots;
    if (loadedSnapshots.length > 0 && mcpCacheGet(`u:${targetUserId}:latestSnapshot`) === undefined) {
      mcpCacheSet(`u:${targetUserId}:latestSnapshot`, loadedSnapshots[0], MCP_CACHE_TTL.SNAPSHOT);
    }

    data.cashflow.records = cashflowRecords;

    data.cashflow.incomeSources = incomeSourcesSnap.docs.map((doc) => {
      const d = doc.data();
      return {
        id: doc.id,
        name: String(d.name ?? ""),
        description: String(d.description ?? ""),
        showOnDashboard: Boolean(d.showOnDashboard ?? true),
      };
    });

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

    return { value: normalizePortfolioData(data), readsCount };
  });
}

export async function addOrUpdateHolding(
  userId: string,
  holdingInput: Partial<Holding> & { asset?: string; customFields?: Record<string, string> },
): Promise<{ success: boolean; id: string; message: string }> {
  const adminDb = requireAdminDb();
  const effectiveUserId = await resolveEffectiveUserId(adminDb, userId);
  const userRef = adminDb.collection(USER_COLLECTION).doc(effectiveUserId);
  const holdingsCol = userRef.collection(HOLDINGS_COLLECTION);

  const cachedHoldings = mcpCacheGet<Holding[]>(`u:${effectiveUserId}:holdings`);
  let holdingId = holdingInput.id;
  let exists = false;
  let currentData: Record<string, unknown> = {};

  if (holdingId) {
    const cachedMatch = cachedHoldings?.find((h) => h.id === holdingId);
    if (cachedMatch) {
      exists = true;
      currentData = cachedMatch as unknown as Record<string, unknown>;
    } else {
      assertServerFirestoreAllowed("read", 1, "mcp:addOrUpdateHolding:get");
      const currentSnap = await holdingsCol.doc(holdingId).get();
      recordServerFirestoreOp("read", 1);
      exists = currentSnap.exists;
      currentData = currentSnap.data() || {};
    }
  } else if (holdingInput.asset) {
    if (cachedHoldings) {
      const cachedMatch = cachedHoldings.find((h) => h.asset === holdingInput.asset);
      if (cachedMatch) {
        holdingId = cachedMatch.id;
        exists = true;
        currentData = cachedMatch as unknown as Record<string, unknown>;
      }
    } else {
      assertServerFirestoreAllowed("read", 1, "mcp:addOrUpdateHolding:query");
      const existing = await holdingsCol.where("asset", "==", holdingInput.asset).limit(1).get();
      recordServerFirestoreOp("read", Math.max(1, existing.size));
      if (!existing.empty) {
        holdingId = existing.docs[0].id;
        exists = true;
        currentData = existing.docs[0].data() || {};
      }
    }
  }

  if (!holdingId) {
    holdingId = holdingsCol.doc().id;
  }

  const holdingDoc = holdingsCol.doc(holdingId);
  const { customFields, ...restInput } = holdingInput;
  const cleanedCustom: Record<string, string> = {};
  if (customFields && typeof customFields === "object") {
    for (const [k, v] of Object.entries(customFields)) {
      if (typeof v === "string") cleanedCustom[k] = v;
    }
  }

  const incomingFields: Record<string, unknown> = {
    ...restInput,
    ...cleanedCustom,
    active: holdingInput.active ?? currentData.active ?? true,
  };

  if (exists) {
    const hasChanges = Object.entries(incomingFields).some(
      ([k, v]) => v !== undefined && !isPlainValueEqual(currentData[k], v),
    );
    if (!hasChanges) {
      return {
        success: true,
        id: holdingId,
        message: `Holding '${String(currentData.asset || holdingId)}' unchanged.`,
      };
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

  assertServerFirestoreAllowed("write", 1, "mcp:addOrUpdateHolding:set");
  await holdingDoc.set(updatedRecord, { merge: true });
  recordServerFirestoreOp("write", 1);
  invalidateUserSlice(effectiveUserId, "holdings");
  await bumpMcpSyncMeta(adminDb, effectiveUserId, ["holdings"]);

  return {
    success: true,
    id: holdingId,
    message: exists
      ? `Holding '${updatedRecord.asset || holdingId}' updated.`
      : `Holding '${updatedRecord.asset || holdingId}' created.`,
  };
}

export async function batchUpdateHoldingsForUser(
  userId: string,
  updates: Array<{ idOrAsset: string; patch: Partial<Holding> & Record<string, unknown> }>,
): Promise<{ success: boolean; backupId: string; updatedCount: number; skipped: string[] }> {
  if (!updates || updates.length === 0) {
    return { success: true, backupId: "", updatedCount: 0, skipped: [] };
  }

  const adminDb = requireAdminDb();
  const effectiveUserId = await resolveEffectiveUserId(adminDb, userId);
  const holdings = await getHoldingsForUser(effectiveUserId);

  const byId = new Map<string, Holding>();
  const byAssetLower = new Map<string, Holding>();
  for (const h of holdings) {
    byId.set(h.id, h);
    const assetKey = h.asset.toLowerCase();
    if (!byAssetLower.has(assetKey)) {
      byAssetLower.set(assetKey, h);
    }
  }

  const skipped: string[] = [];
  const mergedPatches = new Map<string, Record<string, unknown>>();

  for (const item of updates) {
    const target = item.idOrAsset.trim();
    const match = byId.get(target) ?? byAssetLower.get(target.toLowerCase());
    if (!match) {
      skipped.push(target);
      continue;
    }

    const baseRecord = match as unknown as Record<string, unknown>;
    const existingPatch = mergedPatches.get(match.id) ?? {};
    const delta: Record<string, unknown> = {};

    for (const [k, v] of Object.entries(item.patch ?? {})) {
      if (v === undefined) continue;
      const currentVal = k in existingPatch ? existingPatch[k] : baseRecord[k];
      if (!isPlainValueEqual(currentVal, v)) {
        delta[k] = v;
      }
    }

    if (Object.keys(delta).length > 0) {
      mergedPatches.set(match.id, { ...existingPatch, ...delta });
    }
  }

  if (mergedPatches.size === 0) {
    return {
      success: true,
      backupId: "",
      updatedCount: 0,
      skipped,
    };
  }

  const backup = await createMcpBackup(
    effectiveUserId,
    "Auto backup before AI batch holding edit",
    "mcp_batch_update",
  );

  const holdingsCol = adminDb
    .collection(USER_COLLECTION)
    .doc(effectiveUserId)
    .collection(HOLDINGS_COLLECTION);
  const nowIso = new Date().toISOString();
  const ops: Array<(batch: WriteBatch) => void> = [];

  for (const [holdingId, patch] of mergedPatches.entries()) {
    ops.push((batch) =>
      batch.set(holdingsCol.doc(holdingId), { ...patch, updatedAt: nowIso }, { merge: true }),
    );
  }
  ops.push((batch) =>
    batch.set(
      adminDb.collection(USER_COLLECTION).doc(effectiveUserId).collection(PROFILE_COLLECTION).doc(PROFILE_DOC),
      buildSyncMetaPatch(["holdings"]),
      { merge: true },
    ),
  );

  await commitAdminBatches(adminDb, ops, "mcp:batchUpdateHoldings");
  invalidateUserSlice(effectiveUserId, "holdings");
  invalidateUserSlice(effectiveUserId, "profile");

  return {
    success: true,
    backupId: backup.id,
    updatedCount: mergedPatches.size,
    skipped,
  };
}

export async function getMasterDataForUser(userId: string, category?: string) {
  const { adminDb, effectiveUserId } = await resolveContext(userId);
  if (!adminDb) {
    const portfolio = await getPortfolioFallback(userId);
    const holdingLabels = getHoldingLabels(portfolio.settings);
    const availableCategories = Object.keys(portfolio.masters);
    if (category) {
      return {
        holdingLabels,
        availableCategories,
        masters: { [category]: portfolio.masters[category] || [] },
      };
    }
    return {
      holdingLabels,
      availableCategories,
      masters: portfolio.masters,
    };
  }

  const profileData = await getRawProfileDocCached(adminDb, effectiveUserId);
  const holdingLabels = getHoldingLabels(profileData.settings);
  const activeMasterKeys = Array.from(
    new Set(["assets", "platforms", ...Object.keys(masterCollections), ...holdingLabels.map((l) => l.id)]),
  );

  if (category) {
    const entry = await getMasterCategoryEntry(adminDb, effectiveUserId, category);
    const availableCategories = Array.from(new Set([...activeMasterKeys, category]));
    return {
      holdingLabels,
      availableCategories,
      masters: {
        [category]: entry.items,
      },
    };
  }

  const entries = await Promise.all(
    activeMasterKeys.map(async (key) => {
      const entry = await getMasterCategoryEntry(adminDb, effectiveUserId, key);
      return [key, entry.items] as const;
    }),
  );

  const masters: Record<string, MasterItem[]> = {};
  for (const [key, items] of entries) {
    masters[key] = items;
  }

  return {
    holdingLabels,
    availableCategories: activeMasterKeys,
    masters,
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
  let existsInFirestore = false;
  let prevData: Record<string, unknown> = {};

  if (docRef) {
    const cachedEntry = mcpCacheGet<CachedMasterCategoryEntry>(
      `u:${effectiveUserId}:master:${input.category}`,
    );
    const cachedMatch = cachedEntry?.fromFirestore
      ? cachedEntry.items.find((it) => it.id === input.id)
      : undefined;
    if (cachedMatch) {
      existsInFirestore = true;
      prevData = cachedMatch as unknown as Record<string, unknown>;
    } else {
      assertServerFirestoreAllowed("read", 1, `mcp:upsertMaster:${input.category}:get`);
      const prevSnap = await docRef.get();
      recordServerFirestoreOp("read", 1);
      existsInFirestore = prevSnap.exists;
      prevData = prevSnap.data() || {};
    }
  } else {
    const entry = await getMasterCategoryEntry(adminDb, effectiveUserId, input.category);
    if (entry.fromFirestore) {
      const targetName = input.name.trim().toLowerCase();
      const targetSymbol = input.symbol?.trim().toLowerCase();
      const byName = entry.items.find((d) => d.name.toLowerCase() === targetName);
      const bySymbol =
        !byName && targetSymbol
          ? entry.items.find((d) => (d.symbol ?? "").toLowerCase() === targetSymbol)
          : undefined;
      const matched = byName ?? bySymbol;
      if (matched) {
        docRef = colRef.doc(matched.id);
        existsInFirestore = true;
        prevData = matched as unknown as Record<string, unknown>;
      }
    }
    if (!docRef) {
      docRef = colRef.doc();
    }
  }

  const previousName = existsInFirestore ? String(prevData.name ?? "") : "";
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

  const hasDocChanged =
    !existsInFirestore ||
    String(prevData.name ?? "") !== item.name ||
    String(prevData.symbol ?? "") !== (item.symbol ?? "") ||
    String(prevData.type ?? "") !== (item.type ?? "") ||
    (prevData.priceSource ?? "auto") !== item.priceSource ||
    String(prevData.priceTicker ?? "") !== (item.priceTicker ?? "") ||
    (prevData.priceUnit ?? "toz") !== item.priceUnit;

  if (hasDocChanged) {
    assertServerFirestoreAllowed("write", 1, `mcp:upsertMaster:${input.category}:set`);
    await docRef.set(
      {
        ...item,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
    recordServerFirestoreOp("write", 1);
    invalidateUserSlice(effectiveUserId, `master:${input.category}`);
  }

  // Propagate rename to holdings if name changed
  let propagatedHoldingsCount = 0;
  if (previousName && previousName !== nextName) {
    const holdingField = holdingFieldByMasterKey[input.category] || input.category;
    assertServerFirestoreAllowed("read", 1, `mcp:upsertMaster:${input.category}:propagateQuery`);
    const holdingsSnap = await userRef
      .collection(HOLDINGS_COLLECTION)
      .where(holdingField, "==", previousName)
      .get();
    recordServerFirestoreOp("read", Math.max(1, holdingsSnap.size));
    if (!holdingsSnap.empty) {
      const nowIso = new Date().toISOString();
      const ops: Array<(batch: WriteBatch) => void> = holdingsSnap.docs.map((hDoc) => (batch) => {
        batch.set(hDoc.ref, { [holdingField]: nextName, updatedAt: nowIso }, { merge: true });
      });
      propagatedHoldingsCount = holdingsSnap.size;
      await commitAdminBatches(adminDb, ops, `mcp:upsertMaster:${input.category}:propagate`);
      invalidateUserSlice(effectiveUserId, "holdings");
    }
  }

  if (hasDocChanged || propagatedHoldingsCount > 0) {
    await bumpMcpSyncMeta(
      adminDb,
      effectiveUserId,
      propagatedHoldingsCount > 0 ? ["masters", "holdings"] : ["masters"],
    );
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
  const colRef = adminDb
    .collection(USER_COLLECTION)
    .doc(effectiveUserId)
    .collection(masterCollectionName(input.category));

  const trimmed = input.idOrName.trim();
  const cachedEntry = mcpCacheGet<CachedMasterCategoryEntry>(
    `u:${effectiveUserId}:master:${input.category}`,
  );
  if (cachedEntry?.fromFirestore) {
    const match =
      cachedEntry.items.find((d) => d.id === trimmed) ??
      cachedEntry.items.find((d) => d.name.toLowerCase() === trimmed.toLowerCase());
    if (!match) {
      return { success: false, message: `Item '${input.idOrName}' not found in '${input.category}'.` };
    }
    assertServerFirestoreAllowed("delete", 1, `mcp:deleteMaster:${input.category}`);
    await colRef.doc(match.id).delete();
    recordServerFirestoreOp("delete", 1);
    invalidateUserSlice(effectiveUserId, `master:${input.category}`);
    await bumpMcpSyncMeta(adminDb, effectiveUserId, ["masters"]);
    return { success: true, message: `Deleted '${match.name || match.id}' from '${input.category}'.` };
  }

  assertServerFirestoreAllowed("read", 1, `mcp:deleteMaster:${input.category}:get`);
  const direct = await colRef.doc(trimmed).get();
  recordServerFirestoreOp("read", 1);
  if (direct.exists) {
    assertServerFirestoreAllowed("delete", 1, `mcp:deleteMaster:${input.category}`);
    await direct.ref.delete();
    recordServerFirestoreOp("delete", 1);
    invalidateUserSlice(effectiveUserId, `master:${input.category}`);
    await bumpMcpSyncMeta(adminDb, effectiveUserId, ["masters"]);
    return { success: true, message: `Deleted '${input.idOrName}' from '${input.category}'.` };
  }

  assertServerFirestoreAllowed("read", 1, `mcp:deleteMaster:${input.category}:query`);
  const exactByName = await colRef.where("name", "==", trimmed).limit(1).get();
  recordServerFirestoreOp("read", Math.max(1, exactByName.size));
  if (!exactByName.empty) {
    const doc = exactByName.docs[0];
    assertServerFirestoreAllowed("delete", 1, `mcp:deleteMaster:${input.category}`);
    await doc.ref.delete();
    recordServerFirestoreOp("delete", 1);
    invalidateUserSlice(effectiveUserId, `master:${input.category}`);
    await bumpMcpSyncMeta(adminDb, effectiveUserId, ["masters"]);
    return { success: true, message: `Deleted '${doc.data().name}' from '${input.category}'.` };
  }

  const entry = await getMasterCategoryEntry(adminDb, effectiveUserId, input.category);
  const byName = entry.fromFirestore
    ? entry.items.find((d) => d.name.toLowerCase() === trimmed.toLowerCase())
    : undefined;
  if (!byName) {
    return { success: false, message: `Item '${input.idOrName}' not found in '${input.category}'.` };
  }

  assertServerFirestoreAllowed("delete", 1, `mcp:deleteMaster:${input.category}`);
  await colRef.doc(byName.id).delete();
  recordServerFirestoreOp("delete", 1);
  invalidateUserSlice(effectiveUserId, `master:${input.category}`);
  await bumpMcpSyncMeta(adminDb, effectiveUserId, ["masters"]);
  return { success: true, message: `Deleted '${byName.name}' from '${input.category}'.` };
}

export async function manageHoldingCategoriesForUser(
  userId: string,
  input: { action: "list" | "add" | "rename"; id?: string; name?: string },
) {
  const profileData = await getProfileAndSettingsForUser(userId);
  const currentLabels = getHoldingLabels(profileData.settings);

  if (input.action === "list") {
    return { success: true, holdingLabels: currentLabels };
  }

  const adminDb = requireAdminDb();
  const effectiveUserId = profileData.effectiveUserId;
  const profileRef = adminDb
    .collection(USER_COLLECTION)
    .doc(effectiveUserId)
    .collection(PROFILE_COLLECTION)
    .doc(PROFILE_DOC);

  if (input.action === "add") {
    const cleanName = String(input.name ?? "").trim();
    if (!cleanName) throw new Error("Category name is required for 'add'.");
    const slugId = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "custom";
    const uniqueId = `${slugId}-${Math.random().toString(36).substring(2, 7)}`;
    const nextLabels = [...currentLabels, { id: uniqueId, name: cleanName }];
    assertServerFirestoreAllowed("write", 1, "mcp:manageHoldingCategories:add");
    await profileRef.set(
      { settings: { holdingLabels: nextLabels }, ...buildSyncMetaPatch(["profile"]), updatedAt: new Date().toISOString() },
      { merge: true },
    );
    recordServerFirestoreOp("write", 1);
    invalidateUserSlice(effectiveUserId, "profile");
    return { success: true, added: { id: uniqueId, name: cleanName }, holdingLabels: nextLabels };
  }

  if (input.action === "rename") {
    const targetId = String(input.id ?? "").trim();
    const cleanName = String(input.name ?? "").trim();
    if (!targetId || !cleanName) throw new Error("Both 'id' and 'name' are required for 'rename'.");
    const existing = currentLabels.find((l) => l.id === targetId);
    if (!existing || existing.name === cleanName) {
      return { success: true, holdingLabels: currentLabels };
    }
    const nextLabels = currentLabels.map((l) => (l.id === targetId ? { ...l, name: cleanName } : l));
    assertServerFirestoreAllowed("write", 1, "mcp:manageHoldingCategories:rename");
    await profileRef.set(
      { settings: { holdingLabels: nextLabels }, ...buildSyncMetaPatch(["profile"]), updatedAt: new Date().toISOString() },
      { merge: true },
    );
    recordServerFirestoreOp("write", 1);
    invalidateUserSlice(effectiveUserId, "profile");
    return { success: true, holdingLabels: nextLabels };
  }

  throw new Error("Unsupported action.");
}

async function createMcpBackupWithPortfolio(
  userId: string,
  label: string,
  reason = "mcp",
): Promise<{
  backup: {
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
  portfolio: PortfolioData;
  effectiveUserId: string;
}> {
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
      ai: { ...portfolio.settings.ai, apiKey: "", apiKeys: { gemini: "", claude: "", openai: "" } },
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

  assertServerFirestoreAllowed("write", 1, "mcp:createBackup");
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
  recordServerFirestoreOp("write", 1);

  invalidateUserSlice(effectiveUserId, "backups:");

  return {
    backup: { id, label: label.trim() || "MCP Backup", reason, createdAt, summary },
    portfolio,
    effectiveUserId,
  };
}

export async function createMcpBackup(userId: string, label: string, reason = "mcp") {
  const { backup } = await createMcpBackupWithPortfolio(userId, label, reason);
  return backup;
}

export async function listMcpBackups(
  userId: string,
  requestedLimit = 15,
): Promise<BackupSummaryItem[]> {
  const limit = Math.max(1, Math.min(50, Math.floor(requestedLimit) || 15));
  const adminDb = requireAdminDb();
  const effectiveUserId = await resolveEffectiveUserId(adminDb, userId);

  const cachedEntries = mcpCacheFindByPrefix<BackupSummaryItem[]>(
    `u:${effectiveUserId}:backups:`,
  );
  for (const entry of cachedEntries) {
    const cachedLimit = Number(entry.key.split(":").pop());
    if (Number.isFinite(cachedLimit) && cachedLimit >= limit) {
      return entry.value.slice(0, limit);
    }
  }

  return cachedAdminRead(
    `u:${effectiveUserId}:backups:${limit}`,
    MCP_CACHE_TTL.BACKUPS,
    "mcp:listBackups",
    async () => {
      const snap = await adminDb
        .collection(USER_COLLECTION)
        .doc(effectiveUserId)
        .collection(BACKUPS_COLLECTION)
        .orderBy("createdAt", "desc")
        .limit(limit)
        .select("label", "reason", "createdAt", "summary")
        .get();

      return {
        value: snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            label: String(data.label ?? "Backup"),
            reason: String(data.reason ?? "manual"),
            createdAt: String(data.createdAt ?? ""),
            summary: (data.summary ?? {}) as Record<string, unknown>,
          };
        }),
        readsCount: Math.max(1, snap.size),
      };
    },
  );
}

export async function restoreMcpBackup(userId: string, backupId: string) {
  const adminDb = requireAdminDb();
  const effectiveUserId = await resolveEffectiveUserId(adminDb, userId);
  const userRef = adminDb.collection(USER_COLLECTION).doc(effectiveUserId);
  assertServerFirestoreAllowed("read", 1, "mcp:restoreBackup:get");
  const backupDoc = await userRef.collection(BACKUPS_COLLECTION).doc(backupId).get();
  recordServerFirestoreOp("read", 1);
  if (!backupDoc.exists) {
    throw new Error(`Backup '${backupId}' not found.`);
  }

  const raw = backupDoc.data()?.payloadJson;
  if (typeof raw !== "string") {
    throw new Error("Invalid backup payload.");
  }

  const parsed = normalizePortfolioData(JSON.parse(raw) as PortfolioData);

  // Save a pre-restore safety backup first (and reuse loaded portfolio for diffing)
  const { backup: safetyBackup, portfolio: currentPortfolio } = await createMcpBackupWithPortfolio(
    effectiveUserId,
    `Pre-restore safety (${backupId})`,
    "pre_restore",
  );

  const ops: Array<(batch: WriteBatch) => void> = [];
  const nowIso = new Date().toISOString();

  if (
    !isPlainValueEqual(currentPortfolio.settings.holdingLabels, parsed.settings.holdingLabels) ||
    !isPlainValueEqual(currentPortfolio.settings.dss, parsed.settings.dss)
  ) {
    ops.push((batch) =>
      batch.set(
        userRef.collection(PROFILE_COLLECTION).doc(PROFILE_DOC),
        {
          settings: {
            holdingLabels: parsed.settings.holdingLabels,
            dss: parsed.settings.dss,
          },
          updatedAt: nowIso,
        },
        { merge: true },
      ),
    );
  }

  for (const [key, items] of Object.entries(parsed.masters)) {
    const colName = masterCollectionName(key);
    const currentById = new Map((currentPortfolio.masters[key] ?? []).map((item) => [item.id, item]));
    for (const item of items) {
      const existing = currentById.get(item.id);
      if (!existing || !isPlainValueEqual(existing, item)) {
        ops.push((batch) => batch.set(userRef.collection(colName).doc(item.id), item));
      }
    }
  }

  const currentHoldingsById = new Map(currentPortfolio.holdings.map((h) => [h.id, h]));
  for (const holding of parsed.holdings) {
    const existing = currentHoldingsById.get(holding.id);
    if (!existing || !isPlainValueEqual(existing, holding)) {
      ops.push((batch) => batch.set(userRef.collection(HOLDINGS_COLLECTION).doc(holding.id), holding));
    }
  }

  if (ops.length > 0) {
    ops.push((batch) =>
      batch.set(
        userRef.collection(PROFILE_COLLECTION).doc(PROFILE_DOC),
        buildSyncMetaPatch(["profile", "masters", "holdings"]),
        { merge: true },
      ),
    );
    await commitAdminBatches(adminDb, ops, "mcp:restoreBackup");
  }

  invalidateUserDataCache(effectiveUserId);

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
  assertServerFirestoreAllowed("read", 1, "mcp:recordCashflow:get");
  const snap = await recordDoc.get();
  recordServerFirestoreOp("read", 1);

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
  assertServerFirestoreAllowed("write", 1, "mcp:recordCashflow:set");
  await recordDoc.set(recordData!, { merge: true });
  recordServerFirestoreOp("write", 1);
  invalidateUserSlice(effectiveUserId, "cashflow:");
  await bumpMcpSyncMeta(adminDb, effectiveUserId, ["cashflow"]);

  return {
    success: true,
    message: `Recorded ${entry.type} of Rp ${entry.amount.toLocaleString("id-ID")} for ${entry.year}/${entry.month}.`,
  };
}
