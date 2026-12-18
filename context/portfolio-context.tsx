"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState, type SetStateAction } from "react";
import type { User } from "firebase/auth";
import { usePortfolio } from "@/lib/use-portfolio";
import { useAuthUser } from "@/lib/use-auth-user";
import {
  isFirestoreCurrentlyBlocked,
  refreshOfficialQuotaForGuard,
} from "@/lib/firebase-quota-guard";
import { FirebaseQuotaGuardModal } from "@/components/aegis/firebase-quota-guard-modal";
import {
  DEFAULT_USD_IDR_RATE,
  autoSnapshotNoteForFrequency,
  buildSnapshotFromHoldings,
  formatCompactCurrency,
  formatCurrency,
  formatNumber,
  getMissingAutoSnapshotDates,
  normalizeAutoSnapshotFrequency,
  stepAutoSnapshotDate,
  type AutoSnapshotFrequency,
  type DisplayCurrency,
  type PortfolioData,
  type Snapshot,
} from "@/lib/portfolio";
import { fetchHistoricalPrices } from "@/components/aegis/client-utils";
import { DEFAULT_THEME, isUnlockedTheme, UNLOCKED_THEMES, type AppTheme } from "@/lib/themes";

type PortfolioContextType = {
  data: PortfolioData;
  setData: (next: SetStateAction<PortfolioData>) => void;
  syncStatus: string;
  hasUnsyncedLocalChanges: boolean;
  retrySyncNow: () => Promise<void>;
  user: User | null;
  loading: boolean;
  privacyMode: boolean;
  setPrivacyMode: (next: boolean) => void;
  togglePrivacyMode: () => void;
  maskSensitiveText: (value?: string | number | null) => string;
  formatSensitiveCurrency: (value: number) => string;
  formatDisplayCurrency: (value: number) => string;
  formatSensitiveCompactCurrency: (value: number) => string;
  formatSensitiveNumber: (value: number) => string;
  displayCurrency: DisplayCurrency;
  setDisplayCurrency: (next: DisplayCurrency) => void;
  toggleDisplayCurrency: () => void;
  usdIdrRate: number;
  setUsdIdrRate: (rate: number) => void;
  theme: AppTheme;
  setTheme: (next: AppTheme) => void;
  toggleTheme: () => void;
};

type AutoSnapshotPrompt = {
  key: string;
  dates: string[];
  frequency: Exclude<AutoSnapshotFrequency, "disabled">;
};

const PRIVACY_STORAGE_KEY = "aegis:privacy-mode";
const THEME_STORAGE_KEY = "aegis:theme";
const CURRENCY_STORAGE_KEY = "aegis:display-currency";
const USD_IDR_RATE_STORAGE_KEY = "aegis:usd-idr-rate";
const USD_IDR_RATE_TTL_MS = 30 * 60_000;
const MASKED_VALUE = "****";

const PortfolioContext = createContext<PortfolioContextType | undefined>(undefined);

export function PortfolioProvider({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuthUser();
  const portfolioKey = user?.email || user?.uid || "anonymous";
  const [data, setData, syncStatus, { hasUnsyncedLocalChanges, retrySyncNow }] = usePortfolio(portfolioKey, user);
  const [privacyMode, setPrivacyModeState] = useState(false);
  const [displayCurrency, setDisplayCurrencyState] = useState<DisplayCurrency>("IDR");
  const [usdIdrRate, setUsdIdrRateState] = useState<number>(DEFAULT_USD_IDR_RATE);
  const usdIdrFetchedAtRef = useRef<number>(0);
  const [theme, setThemeState] = useState<AppTheme>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
        if (isUnlockedTheme(stored)) return stored;
      } catch {
        // Ignore storage error
      }
    }
    return DEFAULT_THEME;
  });
  const [weeklySnapshotPrompt, setWeeklySnapshotPrompt] = useState<AutoSnapshotPrompt | null>(null);
  const [weeklySnapshotStatus, setWeeklySnapshotStatus] = useState("");
  const [isWeeklySnapshotRunning, setIsWeeklySnapshotRunning] = useState(false);
  const weeklyEnsureKeyRef = useRef("");
  const activeTaskKeyRef = useRef<string | null>(null);
  const userIdRef = useRef(user?.uid);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setPrivacyModeState(window.localStorage.getItem(PRIVACY_STORAGE_KEY) === "true");
        const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
        if (isUnlockedTheme(storedTheme)) {
          setThemeState(storedTheme);
        }
        const storedCurrency = window.localStorage.getItem(CURRENCY_STORAGE_KEY);
        if (storedCurrency === "USD" || storedCurrency === "IDR") {
          setDisplayCurrencyState(storedCurrency);
        }
        const storedRateRaw = window.localStorage.getItem(USD_IDR_RATE_STORAGE_KEY);
        if (storedRateRaw) {
          const parsed = JSON.parse(storedRateRaw) as { rate?: unknown; updatedAt?: unknown };
          const rate = Number(parsed?.rate);
          const updatedAt = Number(parsed?.updatedAt);
          if (Number.isFinite(rate) && rate > 0) {
            setUsdIdrRateState(rate);
            if (Number.isFinite(updatedAt)) {
              usdIdrFetchedAtRef.current = updatedAt;
            }
          }
        }
      } catch {
        setPrivacyModeState(false);
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  const setUsdIdrRate = useCallback((rate: number) => {
    if (!Number.isFinite(rate) || rate <= 0) return;
    const now = Date.now();
    usdIdrFetchedAtRef.current = now;
    setUsdIdrRateState(rate);
    try {
      window.localStorage.setItem(USD_IDR_RATE_STORAGE_KEY, JSON.stringify({ rate, updatedAt: now }));
    } catch {
      // Ignore storage error
    }
  }, []);

  useEffect(() => {
    if (displayCurrency !== "USD") return;
    const isFresh =
      usdIdrFetchedAtRef.current > 0 && Date.now() - usdIdrFetchedAtRef.current < USD_IDR_RATE_TTL_MS;
    if (isFresh) return;

    let cancelled = false;
    fetch("/api/prices/live")
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { usdIdrRate?: number } | null) => {
        if (cancelled) return;
        const rate = Number(payload?.usdIdrRate);
        if (Number.isFinite(rate) && rate > 0) {
          setUsdIdrRate(rate);
        }
      })
      .catch(() => {
        // Fallback to cached/default USD/IDR rate
      });

    return () => {
      cancelled = true;
    };
  }, [displayCurrency, setUsdIdrRate]);

  useEffect(() => {
    if (!isUnlockedTheme(data.settings.theme)) return;
    const nextTheme = data.settings.theme;
    const timer = window.setTimeout(() => {
      setThemeState(nextTheme);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [data.settings.theme]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const toneClass = theme === "light" ? "light" : "dark";
    const themeClass = `theme-${theme}`;
    root.classList.remove("dark", "light", "theme-dark", "theme-light", "theme-ember", "theme-dawn");
    root.classList.add(toneClass, themeClass);
    root.setAttribute("data-theme", theme);
    document.body.classList.remove("dark", "light", "theme-dark", "theme-light", "theme-ember", "theme-dawn");
    document.body.classList.add(toneClass, themeClass);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage error
    }
  }, [theme]);

  function setTheme(next: AppTheme) {
    if (!isUnlockedTheme(next)) return;
    setThemeState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage error
    }
    setData((current) => {
      if (current.settings.theme === next) return current;
      return {
        ...current,
        settings: {
          ...current.settings,
          theme: next,
        },
      };
    });
  }

  function toggleTheme() {
    const idx = UNLOCKED_THEMES.indexOf(theme);
    const nextTheme = UNLOCKED_THEMES[(idx + 1) % UNLOCKED_THEMES.length] ?? DEFAULT_THEME;
    setTheme(nextTheme);
  }

  function setPrivacyMode(next: boolean) {
    setPrivacyModeState(next);
    try {
      window.localStorage.setItem(PRIVACY_STORAGE_KEY, String(next));
    } catch {
      // Privacy mode still works for the current session if storage is unavailable.
    }
  }

  function togglePrivacyMode() {
    setPrivacyMode(!privacyMode);
  }

  function setDisplayCurrency(next: DisplayCurrency) {
    setDisplayCurrencyState(next);
    try {
      window.localStorage.setItem(CURRENCY_STORAGE_KEY, next);
    } catch {
      // Display currency still works for current session
    }
  }

  function toggleDisplayCurrency() {
    setDisplayCurrency(displayCurrency === "IDR" ? "USD" : "IDR");
  }

  function maskSensitiveText(value?: string | number | null) {
    if (privacyMode) return MASKED_VALUE;
    return value === undefined || value === null ? "" : String(value);
  }

  const formatDisplayCurrency = useCallback(
    (value: number) => formatCurrency(value, displayCurrency, usdIdrRate),
    [displayCurrency, usdIdrRate],
  );

  const formatSensitiveCurrency = useCallback(
    (value: number) => (privacyMode ? MASKED_VALUE : formatCurrency(value, displayCurrency, usdIdrRate)),
    [displayCurrency, privacyMode, usdIdrRate],
  );

  const formatSensitiveCompactCurrency = useCallback(
    (value: number) => (privacyMode ? MASKED_VALUE : formatCompactCurrency(value, displayCurrency, usdIdrRate)),
    [displayCurrency, privacyMode, usdIdrRate],
  );

  function formatSensitiveNumber(value: number) {
    return privacyMode ? MASKED_VALUE : formatNumber(value);
  }

  useEffect(() => {
    userIdRef.current = user?.uid;
  }, [user]);

  useEffect(() => {
    if (!user || typeof window === "undefined") return;
    const interval = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (isFirestoreCurrentlyBlocked()) return;
      void refreshOfficialQuotaForGuard();
    }, 180_000);
    return () => window.clearInterval(interval);
  }, [user]);

  useEffect(() => {
    if (!user || loading || syncStatus.startsWith("Loading") || syncStatus.startsWith("Sign in")) return;
    const frequency = normalizeAutoSnapshotFrequency(data.settings.autoSnapshotFrequency);
    if (frequency === "disabled") {
      if (weeklySnapshotPrompt) {
        const timer = window.setTimeout(() => {
          setWeeklySnapshotPrompt(null);
          setWeeklySnapshotStatus("");
        }, 0);
        return () => window.clearTimeout(timer);
      }
      return;
    }

    const latestDate = data.snapshots.map((snapshot) => snapshot.date).sort().at(-1) ?? "";
    const latestAutoSync = data.autoPortfolio.assets.map((asset) => asset.syncedAt).sort().at(-1) ?? "";
    const key = `${user.uid}:${frequency}:${latestDate}:${latestAutoSync}:${data.holdings.length}:${data.snapshots.length}`;
    if (weeklyEnsureKeyRef.current === key || activeTaskKeyRef.current === key || weeklySnapshotPrompt?.key === key) return;

    const dates = getMissingAutoSnapshotDates(data, frequency);
    if (dates.length === 0) {
      weeklyEnsureKeyRef.current = key;
      return;
    }

    const timer = window.setTimeout(() => {
      setWeeklySnapshotPrompt({ key, dates, frequency });
      setWeeklySnapshotStatus("");
    }, 0);

    return () => window.clearTimeout(timer);
  }, [data, loading, setData, syncStatus, user, weeklySnapshotPrompt]);

  async function ensureWeeklySnapshotsWithHistoricalPrices(prompt: AutoSnapshotPrompt) {
    if (!user || activeTaskKeyRef.current === prompt.key) return;
    activeTaskKeyRef.current = prompt.key;
    setIsWeeklySnapshotRunning(true);
    const frequencyLabel =
      prompt.frequency === "weekly" ? "weekly" : prompt.frequency === "biweekly" ? "2 weekly" : "monthly";
    setWeeklySnapshotStatus(`Membuat snapshot ${frequencyLabel}...`);

    try {
      const sortedSnapshots = [...data.snapshots].sort((a, b) => a.date.localeCompare(b.date));
      const latestWithLines = [...sortedSnapshots].reverse().find((snapshot) => snapshot.lines.length > 0);
      if (!latestWithLines) return;

      const existingDates = new Set(sortedSnapshots.map((snapshot) => snapshot.date));
      const generated: Snapshot[] = [];
      let baseSnapshot = latestWithLines;
      let stepIndex = 1;
      let nextDate = stepAutoSnapshotDate(latestWithLines.date, stepIndex, prompt.frequency);
      const today = todayIso();

      while (nextDate <= today && stepIndex <= 104) {
        const existing = sortedSnapshots.find((snapshot) => snapshot.date === nextDate) ?? generated.find((snapshot) => snapshot.date === nextDate);
        if (existing) {
          baseSnapshot = existing;
        } else if (!existingDates.has(nextDate)) {
          const activeHoldings = data.holdings.filter((holding) => holding.active);
          const historicalPrices = await fetchHistoricalPrices(data, nextDate, activeHoldings).catch(() => ({ prices: {} }));
          const snapshot = buildSnapshotFromHoldings(
            data,
            nextDate,
            autoSnapshotNoteForFrequency(prompt.frequency),
            baseSnapshot,
            historicalPrices.prices ?? {},
          );
          if (snapshot) {
            generated.push(snapshot);
            existingDates.add(nextDate);
            baseSnapshot = snapshot;
          }
        }

        stepIndex += 1;
        nextDate = stepAutoSnapshotDate(latestWithLines.date, stepIndex, prompt.frequency);
      }

      if (user.uid === userIdRef.current) {
        if (generated.length > 0) {
          setData((current) => ({
            ...current,
            snapshots: [...current.snapshots, ...generated]
              .filter((snapshot, index, snapshots) => snapshots.findIndex((item) => item.date === snapshot.date) === index)
              .sort((a, b) => a.date.localeCompare(b.date)),
          }));
        }
        weeklyEnsureKeyRef.current = prompt.key;
        setWeeklySnapshotPrompt(null);
      }
    } catch (error) {
      console.error("Auto snapshot creation failed:", error);
      setWeeklySnapshotStatus("Auto snapshot gagal dibuat. Coba lagi nanti.");
    } finally {
      if (activeTaskKeyRef.current === prompt.key) {
        activeTaskKeyRef.current = null;
      }
      setIsWeeklySnapshotRunning(false);
    }
  }

  function postponeWeeklySnapshots(prompt: AutoSnapshotPrompt) {
    weeklyEnsureKeyRef.current = prompt.key;
    setWeeklySnapshotPrompt(null);
    setWeeklySnapshotStatus("");
  }

  const promptCopy = weeklySnapshotPrompt
    ? weeklySnapshotPrompt.frequency === "weekly"
      ? { eyebrow: "Auto weekly snapshot", unit: "minggu", label: "weekly" }
      : weeklySnapshotPrompt.frequency === "biweekly"
        ? { eyebrow: "Auto 2-weekly snapshot", unit: "periode 2-mingguan", label: "2 weekly" }
        : { eyebrow: "Auto monthly snapshot", unit: "bulan", label: "monthly" }
    : null;

  return (
    <PortfolioContext.Provider value={{ data, setData, syncStatus, hasUnsyncedLocalChanges, retrySyncNow, user, loading, privacyMode, setPrivacyMode, togglePrivacyMode, maskSensitiveText, formatSensitiveCurrency, formatDisplayCurrency, formatSensitiveCompactCurrency, formatSensitiveNumber, displayCurrency, setDisplayCurrency, toggleDisplayCurrency, usdIdrRate, setUsdIdrRate, theme, setTheme, toggleTheme }}>
      {children}
      <FirebaseQuotaGuardModal />
      {weeklySnapshotPrompt && promptCopy ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-lg border border-white/10 bg-zinc-950 p-5 shadow-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">{promptCopy.eyebrow}</p>
            <h2 className="mt-2 text-xl font-semibold text-white">Isi periode snapshot yang kosong?</h2>
            <p className="mt-3 text-sm leading-6 text-zinc-400">
              Aegis menemukan {weeklySnapshotPrompt.dates.length} {promptCopy.unit} kosong sejak snapshot terakhir. Aplikasi dapat membuat snapshot {promptCopy.label} otomatis memakai harga historis untuk melengkapi riwayat.
            </p>
            <div className="mt-4 rounded-md border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-zinc-400">
              <span className="text-zinc-300">Periode:</span> {weeklySnapshotPrompt.dates[0]} sampai {weeklySnapshotPrompt.dates.at(-1)}
            </div>
            {weeklySnapshotStatus ? <p className="mt-3 text-xs text-amber-200/80">{weeklySnapshotStatus}</p> : null}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="rounded-md border border-white/10 px-4 py-2 text-sm font-medium text-zinc-300 transition hover:border-white/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() => postponeWeeklySnapshots(weeklySnapshotPrompt)}
                disabled={isWeeklySnapshotRunning}
              >
                Nanti
              </button>
              <button
                type="button"
                className="rounded-md bg-amber-400 px-4 py-2 text-sm font-semibold text-black transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-70"
                onClick={() => ensureWeeklySnapshotsWithHistoricalPrices(weeklySnapshotPrompt)}
                disabled={isWeeklySnapshotRunning}
              >
                Buat snapshot
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </PortfolioContext.Provider>
  );
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function usePortfolioContext() {
  const context = useContext(PortfolioContext);
  if (context === undefined) {
    throw new Error("usePortfolioContext must be used within a PortfolioProvider");
  }
  return context;
}
