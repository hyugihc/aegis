"use client";

import { SetStateAction, useCallback, useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import {
  loadPortfolioFromFirestore,
  savePortfolioToFirestore,
  saveProfileAndSettingsToFirestore,
} from "@/lib/firestore-portfolio";
import { emptyPortfolio, normalizePortfolioData, type PortfolioData } from "@/lib/portfolio";

const STORAGE_KEY = "aegis:phase-1:portfolio";
const FIRESTORE_TIMEOUT_MS = 25000;
const SAVE_DEBOUNCE_MS = 1200;
const QUOTA_COOLDOWN_MS = 60000;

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

export function usePortfolio(userId: string, authUser?: User | null) {
  const [data, setData] = useState<PortfolioData>(() => emptyPortfolio());
  const [loadedStorageKey, setLoadedStorageKey] = useState("");
  const [syncStatus, setSyncStatus] = useState("Loading Firestore...");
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
      const lastData = data;
      const serialized = JSON.stringify(lastData);
      if (serialized !== lastSavedRef.current && previousUserIdRef.current !== "anonymous") {
        savePortfolioToFirestore(previousUserIdRef.current, lastData).catch((error) => {
          console.error("Emergency save on logout failed:", error);
        });
      }
    }
    previousUserIdRef.current = userId;
  }, [userId, data]);

  useEffect(() => {
    const loadId = loadIdRef.current + 1;
    loadIdRef.current = loadId;
    dirtyDuringLoadRef.current = false;
    pendingSaveRef.current = null;

    const timer = window.setTimeout(async () => {
      if (userId === "anonymous") {
        const cached = readCachedPortfolio(scopedStorageKey);
        const fallback = cached ?? emptyPortfolio();
        if (loadIdRef.current !== loadId) return;
        setData(fallback);
        lastSavedRef.current = JSON.stringify(fallback);
        setSyncStatus("Sign in to sync with Firestore");
        setLoadedStorageKey(scopedStorageKey);
        return;
      }

      setSyncStatus("Loading Firestore...");
      const cached = readCachedPortfolio(scopedStorageKey);
      if (cached) setData(cached);

      try {
        const currentAuthUser = authUserRef.current;
        const { data: remote, exists: remoteExists } = await withTimeout(
          loadPortfolioFromFirestore(userId, currentAuthUser?.uid),
          FIRESTORE_TIMEOUT_MS,
          "Firestore load",
        );
        if (loadIdRef.current !== loadId) return;

        if (currentAuthUser) {
          remote.profile.displayName = remote.profile.displayName || currentAuthUser.displayName || "";
          remote.profile.email = remote.profile.email || currentAuthUser.email || "";
        }

        const serializedRemote = JSON.stringify(remote);
        lastSavedRef.current = remoteExists ? serializedRemote : "";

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
        setSyncStatus("Synced with Firestore");
        setLoadedStorageKey(scopedStorageKey);
      } catch (error) {
        if (loadIdRef.current !== loadId) return;
        const fallback = cached ?? emptyPortfolio();
        const normalizedFallback = normalizePortfolioData(fallback);
        setData(normalizedFallback);
        lastSavedRef.current = JSON.stringify(normalizedFallback);
        setLoadedStorageKey(scopedStorageKey);
        setSyncStatus(error instanceof Error ? `Firestore unavailable: ${error.message}` : "Firestore unavailable");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [scopedStorageKey, userId]);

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
          if (!pendingSaveRef.current) {
            setSyncStatus("Synced with Firestore");
          }
          break;
        }

        setSyncStatus("Saving to Firestore...");

        let prevData: PortfolioData | undefined;
        let onlyProfileOrSettingsChanged = false;
        if (lastSavedRef.current) {
          try {
            prevData = JSON.parse(lastSavedRef.current) as PortfolioData;
            onlyProfileOrSettingsChanged =
              JSON.stringify(prevData.holdings) === JSON.stringify(current.data.holdings) &&
              JSON.stringify(prevData.snapshots) === JSON.stringify(current.data.snapshots) &&
              JSON.stringify(prevData.autoPortfolio) === JSON.stringify(current.data.autoPortfolio) &&
              JSON.stringify(prevData.cashflow) === JSON.stringify(current.data.cashflow) &&
              JSON.stringify(prevData.masters) === JSON.stringify(current.data.masters) &&
              JSON.stringify(prevData.shareTokens) === JSON.stringify(current.data.shareTokens);
          } catch {
            prevData = undefined;
            onlyProfileOrSettingsChanged = false;
          }
        }

        if (onlyProfileOrSettingsChanged) {
          await withTimeout(
            saveProfileAndSettingsToFirestore(current.userId, current.data),
            FIRESTORE_TIMEOUT_MS,
            "Firestore save",
          );
        } else {
          await withTimeout(
            savePortfolioToFirestore(current.userId, current.data, prevData),
            FIRESTORE_TIMEOUT_MS,
            "Firestore save",
          );
        }

        if (current.userId !== currentUserIdRef.current) {
          break;
        }

        lastSavedRef.current = current.serialized;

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
      if (message.toLowerCase().includes("quota") || message.toLowerCase().includes("resource-exhausted")) {
        quotaCooldownUntilRef.current = Date.now() + QUOTA_COOLDOWN_MS;
      }
      if (targetUserId === currentUserIdRef.current) {
        setSyncStatus(error instanceof Error ? `Save failed: ${error.message}` : "Save failed");
      }
    } finally {
      isSavingRef.current = false;
    }
  }, []);

  // Debounced save to Firestore
  useEffect(() => {
    if (userId === "anonymous" || loadedStorageKey !== scopedStorageKey) return;
    const serialized = JSON.stringify(data);
    if (serialized === lastSavedRef.current) {
      if (!isSavingRef.current) {
        setSyncStatus((prev) =>
          prev.includes("Saving") || prev.startsWith("Loading") ? "Synced with Firestore" : prev,
        );
      }
      return;
    }

    if (Date.now() < quotaCooldownUntilRef.current) {
      return;
    }

    const timer = window.setTimeout(() => {
      void flushSave(userId, data, serialized);
    }, SAVE_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [data, flushSave, loadedStorageKey, scopedStorageKey, userId]);

  return [data, updateData, syncStatus] as const;
}
