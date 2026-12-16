"use client";

import { SetStateAction, useCallback, useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import {
  loadPortfolioFromFirestore,
  savePortfolioToFirestore,
  saveProfileAndSettingsToFirestore,
  type PortfolioSyncMeta,
} from "@/lib/firestore-portfolio";
import {
  QUOTA_GUARD_EVENT,
  evaluateQuotaGuard,
  isFirestoreCurrentlyBlocked,
  isQuotaGuardError,
  markQuotaExhaustedFromFirestoreError,
  openQuotaGuardModal,
  refreshOfficialQuotaForGuard,
} from "@/lib/firebase-quota-guard";
import { isFirestoreQuotaError } from "@/lib/firebase-usage-tracker";
import { emptyPortfolio, normalizePortfolioData, type PortfolioData } from "@/lib/portfolio";

const STORAGE_KEY = "aegis:phase-1:portfolio";
const UNSYNCED_STORAGE_KEY = "aegis:phase-1:portfolio-unsynced";
const SYNC_META_STORAGE_KEY = "aegis:phase-1:portfolio-sync-meta";
const LAST_SYNCED_STORAGE_KEY = "aegis:phase-1:portfolio-last-synced";
const FIRESTORE_TIMEOUT_MS = 25000;
const SAVE_DEBOUNCE_MS = 2000;
const QUOTA_COOLDOWN_MS = 60000;

type StoredSyncMeta = {
  resolvedUserId: string;
  syncMeta: PortfolioSyncMeta;
};

function readStoredSyncMeta(userId: string): StoredSyncMeta | null {
  if (typeof window === "undefined" || !userId || userId === "anonymous") return null;
  try {
    const raw = window.localStorage.getItem(`${SYNC_META_STORAGE_KEY}:${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSyncMeta>;
    if (!parsed?.syncMeta?.revision || typeof parsed.resolvedUserId !== "string") return null;
    return {
      resolvedUserId: parsed.resolvedUserId,
      syncMeta: parsed.syncMeta,
    };
  } catch {
    return null;
  }
}

function writeStoredSyncMeta(userId: string, value: StoredSyncMeta | null) {
  if (typeof window === "undefined" || !userId || userId === "anonymous") return;
  try {
    const key = `${SYNC_META_STORAGE_KEY}:${userId}`;
    if (value) {
      window.localStorage.setItem(key, JSON.stringify(value));
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

function readLastSyncedBaseline(userId: string): PortfolioData | null {
  if (typeof window === "undefined" || !userId || userId === "anonymous") return null;
  try {
    const raw = window.localStorage.getItem(`${LAST_SYNCED_STORAGE_KEY}:${userId}`);
    if (!raw) return null;
    return normalizePortfolioData(JSON.parse(raw) as PortfolioData);
  } catch {
    return null;
  }
}

function writeLastSyncedBaseline(userId: string, baseline: PortfolioData | null) {
  if (typeof window === "undefined" || !userId || userId === "anonymous") return;
  try {
    const key = `${LAST_SYNCED_STORAGE_KEY}:${userId}`;
    if (baseline) {
      window.localStorage.setItem(key, JSON.stringify(baseline));
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

function readCachedPortfolio(storageKey: string): PortfolioData | null {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    return normalizePortfolioData(JSON.parse(raw) as PortfolioData);
  } catch {
    return null;
  }
}

function writeCachedPortfolio(storageKey: string, serialized: string) {
  try {
    window.localStorage.setItem(storageKey, serialized);
  } catch {
    // Ignore storage quota / availability errors.
  }
}

function readUnsyncedMarker(userId: string): boolean {
  if (typeof window === "undefined" || !userId || userId === "anonymous") return false;
  try {
    return window.localStorage.getItem(`${UNSYNCED_STORAGE_KEY}:${userId}`) === "1";
  } catch {
    return false;
  }
}

function writeUnsyncedMarker(userId: string, unsynced: boolean) {
  if (typeof window === "undefined" || !userId || userId === "anonymous") return;
  try {
    const key = `${UNSYNCED_STORAGE_KEY}:${userId}`;
    if (unsynced) {
      window.localStorage.setItem(key, "1");
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label} timed out`));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function blockedStatusLabel(isCacheOnly: boolean, hasUnsynced: boolean): string {
  if (isCacheOnly) {
    return hasUnsynced
      ? "Cache Mode (Perubahan lokal · 0 Firebase)"
      : "Cache Mode (Offline · 0 Firebase)";
  }
  return hasUnsynced
    ? "Quota Guard: Perubahan tersimpan di cache lokal"
    : "Quota Guard: Menunggu keputusan (Cache lokal aktif)";
}

export function usePortfolio(userId: string, authUser?: User | null) {
  const [data, setData] = useState<PortfolioData>(() => emptyPortfolio());
  const [loadedStorageKey, setLoadedStorageKey] = useState("");
  const [syncStatus, setSyncStatus] = useState("Loading Firestore...");
  const [hasUnsyncedLocalChanges, setHasUnsyncedLocalChanges] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const dirtyDuringLoadRef = useRef(false);
  const loadIdRef = useRef(0);
  const lastSavedRef = useRef("");
  const scopedStorageKey = `${STORAGE_KEY}:${userId}`;
  const previousUserIdRef = useRef(userId);
  const currentUserIdRef = useRef(userId);
  const authUserRef = useRef(authUser);
  const dataRef = useRef(data);
  const isSavingRef = useRef(false);
  const pendingSaveRef = useRef<{ userId: string; data: PortfolioData; serialized: string } | null>(null);
  const quotaCooldownUntilRef = useRef(0);
  const skippedInitialRemoteLoadRef = useRef(false);
  const syncMetaRef = useRef<PortfolioSyncMeta | null>(null);
  const resolvedUserIdRef = useRef<string | null>(null);
  const lastSyncedBaselineRef = useRef<PortfolioData | null>(null);
  const remoteExistsRef = useRef(true);

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  useEffect(() => {
    currentUserIdRef.current = userId;
    authUserRef.current = authUser;
  }, [userId, authUser]);

  useEffect(() => {
    // Emergency save when user logs out (userId changes from real ID to "anonymous")
    if (previousUserIdRef.current !== "anonymous" && userId === "anonymous") {
      const prevUserId = previousUserIdRef.current;
      const lastData = data;
      const serialized = JSON.stringify(lastData);
      if (serialized !== lastSavedRef.current) {
        let prevData: PortfolioData | undefined;
        if (lastSavedRef.current) {
          try {
            prevData = JSON.parse(lastSavedRef.current) as PortfolioData;
          } catch {
            prevData = undefined;
          }
        }
        if (!prevData) {
          prevData = lastSyncedBaselineRef.current ?? (!remoteExistsRef.current ? emptyPortfolio() : undefined);
        }

        if (isFirestoreCurrentlyBlocked()) {
          writeUnsyncedMarker(prevUserId, true);
          writeLastSyncedBaseline(prevUserId, prevData ?? null);
        } else {
          savePortfolioToFirestore(prevUserId, lastData, prevData, syncMetaRef.current).catch((error) => {
            if (isQuotaGuardError(error) || isFirestoreQuotaError(error)) {
              writeUnsyncedMarker(prevUserId, true);
              writeLastSyncedBaseline(prevUserId, prevData ?? null);
            }
            console.error("Emergency save on logout failed:", error);
          });
        }
      }
    }
    previousUserIdRef.current = userId;
  }, [userId, data]);

  useEffect(() => {
    const loadId = loadIdRef.current + 1;
    loadIdRef.current = loadId;
    dirtyDuringLoadRef.current = false;
    pendingSaveRef.current = null;
    skippedInitialRemoteLoadRef.current = false;

    const timer = window.setTimeout(async () => {
      if (userId === "anonymous") {
        const cached = readCachedPortfolio(scopedStorageKey);
        const fallback = cached ?? emptyPortfolio();
        if (loadIdRef.current !== loadId) return;
        setData(fallback);
        lastSavedRef.current = JSON.stringify(fallback);
        syncMetaRef.current = null;
        resolvedUserIdRef.current = null;
        lastSyncedBaselineRef.current = null;
        remoteExistsRef.current = false;
        setHasUnsyncedLocalChanges(false);
        setSyncStatus("Sign in to sync with Firestore");
        setLoadedStorageKey(scopedStorageKey);
        return;
      }

      const unsyncedOnDisk = readUnsyncedMarker(userId);
      const storedSyncMeta = readStoredSyncMeta(userId);
      const storedBaseline = readLastSyncedBaseline(userId);
      syncMetaRef.current = storedSyncMeta?.syncMeta ?? null;
      resolvedUserIdRef.current = storedSyncMeta?.resolvedUserId ?? null;
      lastSyncedBaselineRef.current = storedBaseline;
      setHasUnsyncedLocalChanges(unsyncedOnDisk);
      setSyncStatus("Loading Firestore...");

      const cached = readCachedPortfolio(scopedStorageKey);
      if (cached) {
        setData(cached);
        if (!unsyncedOnDisk && !lastSyncedBaselineRef.current) {
          lastSyncedBaselineRef.current = cached;
        }
      }

      // Skip wasteful remote download if we already have unsynced local edits AND a last-synced baseline
      if (unsyncedOnDisk && cached && storedBaseline) {
        if (loadIdRef.current !== loadId) return;
        const currentAuthUser = authUserRef.current;
        if (currentAuthUser) {
          cached.profile.displayName = cached.profile.displayName || currentAuthUser.displayName || "";
          cached.profile.email = cached.profile.email || currentAuthUser.email || "";
        }
        setData(cached);
        writeCachedPortfolio(scopedStorageKey, JSON.stringify(cached));
        lastSavedRef.current = "";
        setLoadedStorageKey(scopedStorageKey);
        setSyncStatus("Menyinkronkan perubahan lokal ke Firestore...");
        return;
      }

      const initialGuard = evaluateQuotaGuard();
      if (initialGuard.isCacheOnly) {
        if (loadIdRef.current !== loadId) return;
        const fallback = cached ?? emptyPortfolio();
        if (!cached) setData(fallback);
        lastSavedRef.current = unsyncedOnDisk ? "" : JSON.stringify(fallback);
        if (!unsyncedOnDisk) {
          lastSyncedBaselineRef.current = fallback;
        }
        skippedInitialRemoteLoadRef.current = true;
        setSyncStatus(blockedStatusLabel(true, unsyncedOnDisk));
        setLoadedStorageKey(scopedStorageKey);
        return;
      }

      if (initialGuard.config.enabled && initialGuard.config.decision === "none") {
        await refreshOfficialQuotaForGuard({ timeoutMs: 4000 });
        if (loadIdRef.current !== loadId) return;
        const postRefreshGuard = evaluateQuotaGuard();
        if (postRefreshGuard.isBlocked) {
          const fallback = cached ?? emptyPortfolio();
          if (!cached) setData(fallback);
          lastSavedRef.current = unsyncedOnDisk ? "" : JSON.stringify(fallback);
          if (!unsyncedOnDisk) {
            lastSyncedBaselineRef.current = fallback;
          }
          skippedInitialRemoteLoadRef.current = true;
          if (postRefreshGuard.isDecisionRequired && !postRefreshGuard.modal.open) {
            openQuotaGuardModal({
              simulation: false,
              reason: `Batas aman kuota gratis (${postRefreshGuard.config.safetyBufferPercent}%) telah tercapai sebelum sinkronisasi awal.`,
              source: "Startup Quota Check",
            });
          }
          setSyncStatus(blockedStatusLabel(postRefreshGuard.isCacheOnly, unsyncedOnDisk));
          setLoadedStorageKey(scopedStorageKey);
          return;
        }
      }

      try {
        const currentAuthUser = authUserRef.current;
        const {
          data: remote,
          exists: remoteExists,
          syncMeta,
          resolvedUserId,
        } = await withTimeout(
          loadPortfolioFromFirestore(userId, currentAuthUser?.uid, {
            cachedData: unsyncedOnDisk ? storedBaseline : cached,
            cachedSyncMeta: storedSyncMeta?.syncMeta ?? null,
            cachedResolvedUserId: storedSyncMeta?.resolvedUserId ?? null,
          }),
          FIRESTORE_TIMEOUT_MS,
          "Firestore load",
        );
        if (loadIdRef.current !== loadId) return;

        remoteExistsRef.current = remoteExists;
        syncMetaRef.current = syncMeta;
        resolvedUserIdRef.current = resolvedUserId;
        if (syncMeta) {
          writeStoredSyncMeta(userId, { resolvedUserId, syncMeta });
        }

        if (currentAuthUser) {
          remote.profile.displayName = remote.profile.displayName || currentAuthUser.displayName || "";
          remote.profile.email = remote.profile.email || currentAuthUser.email || "";
        }

        const serializedRemote = JSON.stringify(remote);
        lastSavedRef.current = remoteExists ? serializedRemote : "";
        lastSyncedBaselineRef.current = remoteExists ? remote : emptyPortfolio();

        // Protect unsynced local cache edits (made during Cache-Only mode) from being overwritten by stale remote data
        if (unsyncedOnDisk && cached) {
          if (currentAuthUser) {
            cached.profile.displayName = cached.profile.displayName || currentAuthUser.displayName || "";
            cached.profile.email = cached.profile.email || currentAuthUser.email || "";
          }
          lastSavedRef.current = "";
          writeLastSyncedBaseline(userId, lastSyncedBaselineRef.current);
          setData(cached);
          writeCachedPortfolio(scopedStorageKey, JSON.stringify(cached));
          setLoadedStorageKey(scopedStorageKey);
          setSyncStatus("Menyinkronkan perubahan lokal ke Firestore...");
          return;
        }

        if (dirtyDuringLoadRef.current) {
          setLoadedStorageKey(scopedStorageKey);
          const currentSerialized = JSON.stringify(dataRef.current);
          setSyncStatus(
            currentSerialized === lastSavedRef.current
              ? "Synced with Firestore"
              : "Saving local changes to Firestore...",
          );
          return;
        }

        const isRemoteEmpty =
          remote.holdings.length === 0 &&
          remote.snapshots.length === 0 &&
          remote.autoPortfolio.connections.length === 0 &&
          remote.cashflow.records.length === 0;

        if (isRemoteEmpty) {
          const isCachedNotEmpty =
            cached &&
            (cached.holdings.length > 0 ||
              cached.snapshots.length > 0 ||
              cached.autoPortfolio.connections.length > 0 ||
              cached.cashflow.records.length > 0);

          if (isCachedNotEmpty) {
            if (currentAuthUser) {
              cached.profile.displayName = cached.profile.displayName || currentAuthUser.displayName || "";
              cached.profile.email = cached.profile.email || currentAuthUser.email || "";
            }
            setData(cached);
            writeCachedPortfolio(scopedStorageKey, JSON.stringify(cached));
            setSyncStatus("Saving local changes to Firestore...");
            lastSavedRef.current = "";
            setLoadedStorageKey(scopedStorageKey);
            return;
          }

          const anonData = readCachedPortfolio(`${STORAGE_KEY}:anonymous`);
          const isAnonNotEmpty =
            anonData &&
            (anonData.holdings.length > 0 ||
              anonData.snapshots.length > 0 ||
              anonData.autoPortfolio.connections.length > 0 ||
              anonData.cashflow.records.length > 0);

          if (isAnonNotEmpty) {
            const migrated = {
              ...anonData,
              profile: {
                ...anonData.profile,
                displayName: remote.profile.displayName || currentAuthUser?.displayName || anonData.profile.displayName,
                email: remote.profile.email || currentAuthUser?.email || anonData.profile.email,
              },
            };
            setData(migrated);
            writeCachedPortfolio(scopedStorageKey, JSON.stringify(migrated));
            setSyncStatus("Saving local changes to Firestore...");
            lastSavedRef.current = "";
            setLoadedStorageKey(scopedStorageKey);
            return;
          }
        }

        setData(remote);
        writeCachedPortfolio(scopedStorageKey, serializedRemote);
        writeUnsyncedMarker(userId, false);
        writeLastSyncedBaseline(userId, null);
        setHasUnsyncedLocalChanges(false);
        setSyncStatus("Synced with Firestore");
        setLoadedStorageKey(scopedStorageKey);
      } catch (error) {
        if (loadIdRef.current !== loadId) return;
        const fallback = cached ?? emptyPortfolio();
        const normalizedFallback = normalizePortfolioData(fallback);
        setData(normalizedFallback);
        setLoadedStorageKey(scopedStorageKey);

        if (isQuotaGuardError(error) || isFirestoreQuotaError(error)) {
          if (isFirestoreQuotaError(error)) {
            markQuotaExhaustedFromFirestoreError(
              "loadPortfolio",
              error instanceof Error ? error.message : undefined,
            );
          }
          lastSavedRef.current = unsyncedOnDisk ? "" : JSON.stringify(normalizedFallback);
          if (!unsyncedOnDisk && !lastSyncedBaselineRef.current) {
            lastSyncedBaselineRef.current = normalizedFallback;
          }
          skippedInitialRemoteLoadRef.current = true;
          const postGuard = evaluateQuotaGuard();
          setSyncStatus(blockedStatusLabel(postGuard.isCacheOnly, unsyncedOnDisk));
          return;
        }

        lastSavedRef.current = JSON.stringify(normalizedFallback);
        lastSyncedBaselineRef.current = normalizedFallback;
        setSyncStatus(error instanceof Error ? `Firestore unavailable: ${error.message}` : "Firestore unavailable");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [reloadNonce, scopedStorageKey, userId]);

  const updateData = useCallback(
    (next: SetStateAction<PortfolioData>) => {
      if (loadedStorageKey !== scopedStorageKey) {
        dirtyDuringLoadRef.current = true;
      }
      setData((current) => normalizePortfolioData(typeof next === "function" ? next(current) : next));
    },
    [loadedStorageKey, scopedStorageKey],
  );

  // Synchronously save to local storage on data change to ensure no data loss on close/refresh
  useEffect(() => {
    if (loadedStorageKey !== scopedStorageKey) return;
    writeCachedPortfolio(scopedStorageKey, JSON.stringify(data));
  }, [data, loadedStorageKey, scopedStorageKey]);

  const flushSave = useCallback(async (targetUserId: string, targetData: PortfolioData, serialized: string) => {
    if (isSavingRef.current) {
      pendingSaveRef.current = { userId: targetUserId, data: targetData, serialized };
      return;
    }

    const preGuard = evaluateQuotaGuard();
    if (preGuard.isBlocked) {
      writeUnsyncedMarker(targetUserId, true);
      writeLastSyncedBaseline(targetUserId, lastSyncedBaselineRef.current);
      setHasUnsyncedLocalChanges(true);
      setSyncStatus(blockedStatusLabel(preGuard.isCacheOnly, true));
      return;
    }

    isSavingRef.current = true;
    let nextPayload: { userId: string; data: PortfolioData; serialized: string } | null = {
      userId: targetUserId,
      data: targetData,
      serialized,
    };

    try {
      while (nextPayload) {
        const current = nextPayload;
        nextPayload = null;

        if (current.userId === "anonymous" || current.userId !== currentUserIdRef.current) {
          break;
        }
        if (current.serialized === lastSavedRef.current) {
          writeUnsyncedMarker(current.userId, false);
          writeLastSyncedBaseline(current.userId, null);
          setHasUnsyncedLocalChanges(false);
          if (!pendingSaveRef.current) {
            setSyncStatus("Synced with Firestore");
          }
          break;
        }

        const loopGuard = evaluateQuotaGuard();
        if (loopGuard.isBlocked) {
          writeUnsyncedMarker(current.userId, true);
          writeLastSyncedBaseline(current.userId, lastSyncedBaselineRef.current);
          setHasUnsyncedLocalChanges(true);
          setSyncStatus(blockedStatusLabel(loopGuard.isCacheOnly, true));
          break;
        }

        setSyncStatus("Saving to Firestore...");

        let prevData: PortfolioData | undefined;
        let onlyProfileOrSettingsChanged = false;
        if (lastSavedRef.current) {
          try {
            prevData = JSON.parse(lastSavedRef.current) as PortfolioData;
          } catch {
            prevData = undefined;
          }
        }
        if (!prevData) {
          prevData = lastSyncedBaselineRef.current ?? (!remoteExistsRef.current ? emptyPortfolio() : undefined);
        }

        if (prevData) {
          onlyProfileOrSettingsChanged =
            JSON.stringify(prevData.holdings) === JSON.stringify(current.data.holdings) &&
            JSON.stringify(prevData.snapshots) === JSON.stringify(current.data.snapshots) &&
            JSON.stringify(prevData.autoPortfolio) === JSON.stringify(current.data.autoPortfolio) &&
            JSON.stringify(prevData.cashflow) === JSON.stringify(current.data.cashflow) &&
            JSON.stringify(prevData.masters) === JSON.stringify(current.data.masters) &&
            JSON.stringify(prevData.shareTokens) === JSON.stringify(current.data.shareTokens);
        }

        if (onlyProfileOrSettingsChanged) {
          const nextSyncMeta = await withTimeout(
            saveProfileAndSettingsToFirestore(current.userId, current.data, syncMetaRef.current),
            FIRESTORE_TIMEOUT_MS,
            "Firestore save",
          );
          syncMetaRef.current = nextSyncMeta;
          writeStoredSyncMeta(current.userId, {
            resolvedUserId: resolvedUserIdRef.current ?? current.userId,
            syncMeta: nextSyncMeta,
          });
        } else {
          const nextSyncMeta = await withTimeout(
            savePortfolioToFirestore(current.userId, current.data, prevData, syncMetaRef.current),
            FIRESTORE_TIMEOUT_MS,
            "Firestore save",
          );
          if (nextSyncMeta) {
            syncMetaRef.current = nextSyncMeta;
            writeStoredSyncMeta(current.userId, {
              resolvedUserId: resolvedUserIdRef.current ?? current.userId,
              syncMeta: nextSyncMeta,
            });
          }
        }

        if (current.userId !== currentUserIdRef.current) {
          break;
        }

        lastSavedRef.current = current.serialized;
        lastSyncedBaselineRef.current = current.data;
        remoteExistsRef.current = true;
        writeUnsyncedMarker(current.userId, false);
        writeLastSyncedBaseline(current.userId, null);
        setHasUnsyncedLocalChanges(false);

        if (pendingSaveRef.current && pendingSaveRef.current.userId === currentUserIdRef.current) {
          nextPayload = pendingSaveRef.current;
          pendingSaveRef.current = null;
        } else {
          setSyncStatus("Synced with Firestore");
        }
      }
    } catch (error) {
      pendingSaveRef.current = null;
      const message = error instanceof Error ? error.message : "Save failed";

      if (isQuotaGuardError(error)) {
        writeUnsyncedMarker(targetUserId, true);
        writeLastSyncedBaseline(targetUserId, lastSyncedBaselineRef.current);
        setHasUnsyncedLocalChanges(true);
        quotaCooldownUntilRef.current = Date.now() + QUOTA_COOLDOWN_MS;
        if (targetUserId === currentUserIdRef.current) {
          setSyncStatus(blockedStatusLabel(error.code === "QUOTA_CACHE_ONLY", true));
        }
        return;
      }

      if (isFirestoreQuotaError(error)) {
        markQuotaExhaustedFromFirestoreError("savePortfolio", message);
        writeUnsyncedMarker(targetUserId, true);
        writeLastSyncedBaseline(targetUserId, lastSyncedBaselineRef.current);
        setHasUnsyncedLocalChanges(true);
        quotaCooldownUntilRef.current = Date.now() + QUOTA_COOLDOWN_MS;
        if (targetUserId === currentUserIdRef.current) {
          setSyncStatus("Quota Guard: Kuota habis, perubahan aman di cache lokal");
        }
        return;
      }

      if (targetUserId === currentUserIdRef.current) {
        setSyncStatus(error instanceof Error ? `Save failed: ${error.message}` : "Save failed");
      }
    } finally {
      isSavingRef.current = false;
    }
  }, []);

  const retrySyncNow = useCallback(async () => {
    if (userId === "anonymous" || loadedStorageKey !== scopedStorageKey) return;
    if (isFirestoreCurrentlyBlocked()) {
      const guard = evaluateQuotaGuard();
      if (guard.isDecisionRequired) {
        openQuotaGuardModal({
          simulation: false,
          reason: "Pilih mode lanjut sebelum menyinkronkan data ke Firebase.",
          source: "Manual Sync",
        });
      }
      return;
    }

    quotaCooldownUntilRef.current = 0;
    const serialized = JSON.stringify(dataRef.current);
    if (serialized !== lastSavedRef.current) {
      await flushSave(userId, dataRef.current, serialized);
    } else if (skippedInitialRemoteLoadRef.current) {
      setReloadNonce((n) => n + 1);
    }
  }, [flushSave, loadedStorageKey, scopedStorageKey, userId]);

  // React to Quota Guard mode transitions (e.g. user enables Cache-Only or Allow Billing)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleGuardChange = () => {
      if (userId === "anonymous" || loadedStorageKey !== scopedStorageKey) return;
      const guard = evaluateQuotaGuard();
      const serialized = JSON.stringify(dataRef.current);
      const isDirty = serialized !== lastSavedRef.current;

      if (guard.isBlocked) {
        if (isDirty) {
          writeUnsyncedMarker(userId, true);
          writeLastSyncedBaseline(userId, lastSyncedBaselineRef.current);
          setHasUnsyncedLocalChanges(true);
        }
        setSyncStatus(blockedStatusLabel(guard.isCacheOnly, isDirty || readUnsyncedMarker(userId)));
        return;
      }

      quotaCooldownUntilRef.current = 0;
      if (isDirty) {
        void flushSave(userId, dataRef.current, serialized);
      } else if (skippedInitialRemoteLoadRef.current) {
        setReloadNonce((n) => n + 1);
      } else {
        setSyncStatus("Synced with Firestore");
      }
    };

    window.addEventListener(QUOTA_GUARD_EVENT, handleGuardChange);
    return () => window.removeEventListener(QUOTA_GUARD_EVENT, handleGuardChange);
  }, [flushSave, loadedStorageKey, scopedStorageKey, userId]);

  // Debounced save to Firestore
  useEffect(() => {
    if (userId === "anonymous" || loadedStorageKey !== scopedStorageKey) return;
    const serialized = JSON.stringify(data);
    const guard = evaluateQuotaGuard();

    if (serialized === lastSavedRef.current) {
      writeUnsyncedMarker(userId, false);
      writeLastSyncedBaseline(userId, null);
      const timer = window.setTimeout(() => {
        setHasUnsyncedLocalChanges(false);
        if (!isSavingRef.current) {
          setSyncStatus((prev) =>
            guard.isCacheOnly
              ? blockedStatusLabel(true, false)
              : prev.includes("Saving") || prev.startsWith("Loading") || prev.startsWith("Cache Mode") || prev.startsWith("Quota Guard")
                ? "Synced with Firestore"
                : prev,
          );
        }
      }, 0);
      return () => window.clearTimeout(timer);
    }

    if (guard.isBlocked) {
      writeUnsyncedMarker(userId, true);
      writeLastSyncedBaseline(userId, lastSyncedBaselineRef.current);
      const timer = window.setTimeout(() => {
        setHasUnsyncedLocalChanges(true);
        setSyncStatus(blockedStatusLabel(guard.isCacheOnly, true));
      }, 0);
      return () => window.clearTimeout(timer);
    }

    if (Date.now() < quotaCooldownUntilRef.current) {
      return;
    }

    const timer = window.setTimeout(() => {
      void flushSave(userId, data, serialized);
    }, SAVE_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [data, flushSave, loadedStorageKey, scopedStorageKey, userId]);

  return [data, updateData, syncStatus, { hasUnsyncedLocalChanges, retrySyncNow }] as const;
}
