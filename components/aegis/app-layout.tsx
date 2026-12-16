"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "firebase/auth";
import { 
  BarChart3, 
  Bot,
  CalendarDays,
  Calculator,
  Landmark, 
  Link2, 
  LogIn,
  LogOut, 
  Menu, 
  Settings, 
  X,
  Eye,
  EyeOff,
  Cloud,
  CloudOff,
  CloudAlert,
  CreditCard,
  HardDrive,
  Loader2,
  Moon,
  ShieldAlert,
  Sparkles,
  Sun
} from "lucide-react";
import { firebaseAuth } from "@/lib/firebase";
import {
  chooseQuotaGuardDecision,
  openQuotaGuardModal,
  type QuotaGuardStatus,
} from "@/lib/firebase-quota-guard";
import { useFirebaseQuotaGuard } from "@/lib/use-firebase-quota-guard";
import { usePortfolioContext } from "@/context/portfolio-context";
import { LoginScreen } from "@/components/aegis/login-screen";
import { appRelease } from "@/components/aegis/constants";

function renderSyncBadge(status: string, guard: QuotaGuardStatus, hasUnsynced: boolean) {
  if (guard.isDecisionRequired) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className="flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-xs text-rose-200 transition-all hover:bg-rose-500/25 sm:px-2.5 sm:py-1 animate-pulse cursor-pointer"
        title="Kuota gratis Firebase habis — klik untuk memilih mode"
      >
        <ShieldAlert size={12} className="text-rose-300" />
        <span className="hidden xl:inline font-medium">Kuota Habis</span>
      </button>
    );
  }

  if (guard.isCacheOnly) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className="flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/15 px-2 py-0.5 text-xs text-sky-200 transition-all hover:bg-sky-500/25 sm:px-2.5 sm:py-1 cursor-pointer"
        title={
          hasUnsynced
            ? "Mode Cache Saja (0 operasi Firebase · ada perubahan lokal belum tersinkron)"
            : "Mode Cache Saja aktif (0 operasi Firebase)"
        }
      >
        <HardDrive size={12} className="text-sky-300" />
        <span className="hidden xl:inline font-medium">
          {hasUnsynced ? "Cache (Lokal)" : "Cache Saja"}
        </span>
      </button>
    );
  }

  if (guard.isBillingAllowed) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className="flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-xs text-rose-200 transition-all hover:bg-rose-500/25 sm:px-2.5 sm:py-1 cursor-pointer"
        title="Blaze Berbayar aktif untuk hari ini — klik untuk menghentikan"
      >
        <CreditCard size={12} className="text-rose-300" />
        <span className="hidden xl:inline font-medium">Blaze Berbayar</span>
      </button>
    );
  }

  const normalized = status.toLowerCase();
  
  if (normalized.startsWith("loading") || normalized.includes("saving") || normalized.includes("syncing")) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className="flex items-center gap-1.5 rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-200 shadow-[0_0_10px_rgba(245,158,11,0.05)] transition-all hover:border-amber-400/40 sm:px-2.5 sm:py-1 cursor-pointer"
        title={status}
      >
        <Loader2 size={12} className="animate-spin text-amber-400" />
        <span className="hidden xl:inline font-medium">Syncing...</span>
      </button>
    );
  }

  if (normalized.includes("failed") || normalized.includes("unavailable") || normalized.includes("error")) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className="flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-xs text-rose-200 shadow-[0_0_15px_rgba(239,68,68,0.15)] transition-all hover:bg-rose-500/20 sm:px-2.5 sm:py-1 animate-pulse cursor-pointer"
        title={status}
      >
        <CloudAlert size={12} className="text-rose-400" />
        <span className="hidden xl:inline font-medium">Sync Error</span>
      </button>
    );
  }

  if (normalized.includes("sign in") || normalized.includes("local")) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className="flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-800/40 px-2 py-0.5 text-xs text-zinc-400 transition-all hover:border-zinc-500 sm:px-2.5 sm:py-1 cursor-pointer"
        title={status}
      >
        <CloudOff size={12} className="text-zinc-500" />
        <span className="hidden xl:inline font-medium">Local Mode</span>
      </button>
    );
  }

  // Synced state
  return (
    <button
      type="button"
      onClick={() => openQuotaGuardModal({ source: "Header Status" })}
      className="flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.1)] transition-all hover:border-emerald-400/40 sm:px-2.5 sm:py-1 cursor-pointer"
      title={`${status} — klik untuk kontrol mode Firebase`}
    >
      <span className="relative flex h-1.5 w-1.5 shrink-0">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500"></span>
      </span>
      <Cloud size={12} className="text-emerald-400" />
      <span className="hidden xl:inline font-medium">Saved to Cloud</span>
    </button>
  );
}

function renderSyncBadgeMobile(status: string, guard: QuotaGuardStatus) {
  if (guard.isDecisionRequired) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className="flex items-center justify-center rounded-full border border-rose-500/40 bg-rose-500/15 p-1.5 text-rose-200 animate-pulse cursor-pointer"
        title="Kuota gratis Firebase habis"
      >
        <ShieldAlert size={12} className="text-rose-300" />
      </button>
    );
  }

  if (guard.isCacheOnly) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className="flex items-center justify-center rounded-full border border-sky-400/35 bg-sky-500/15 p-1.5 text-sky-200 cursor-pointer"
        title="Mode Cache Saja (0 Firebase)"
      >
        <HardDrive size={12} className="text-sky-300" />
      </button>
    );
  }

  if (guard.isBillingAllowed) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className="flex items-center justify-center rounded-full border border-rose-400/40 bg-rose-500/15 p-1.5 text-rose-200 cursor-pointer"
        title="Blaze Berbayar aktif hari ini"
      >
        <CreditCard size={12} className="text-rose-300" />
      </button>
    );
  }

  const normalized = status.toLowerCase();
  
  if (normalized.startsWith("loading") || normalized.includes("saving") || normalized.includes("syncing")) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className="flex items-center justify-center rounded-full border border-amber-500/20 bg-amber-500/10 p-1.5 text-amber-200 shadow-[0_0_10px_rgba(245,158,11,0.05)] transition-all cursor-pointer"
        title={status}
      >
        <Loader2 size={12} className="animate-spin text-amber-400" />
      </button>
    );
  }

  if (normalized.includes("failed") || normalized.includes("unavailable") || normalized.includes("error")) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className="flex items-center justify-center rounded-full border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-200 shadow-[0_0_15px_rgba(239,68,68,0.15)] transition-all animate-pulse cursor-pointer"
        title={status}
      >
        <CloudAlert size={12} className="text-rose-400" />
      </button>
    );
  }

  if (normalized.includes("sign in") || normalized.includes("local")) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className="flex items-center justify-center rounded-full border border-zinc-700 bg-zinc-800/40 p-1.5 text-zinc-400 transition-all cursor-pointer"
        title={status}
      >
        <CloudOff size={12} className="text-zinc-500" />
      </button>
    );
  }

  // Synced state
  return (
    <button
      type="button"
      onClick={() => openQuotaGuardModal({ source: "Header Status" })}
      className="flex items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 p-1.5 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.1)] transition-all cursor-pointer"
      title={status}
    >
      <Cloud size={12} className="text-emerald-400" />
    </button>
  );
}

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, syncStatus, hasUnsyncedLocalChanges, privacyMode, togglePrivacyMode, theme, toggleTheme } = usePortfolioContext();
  const guard = useFirebaseQuotaGuard();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const pathname = usePathname();
  const isPublicSimulator = pathname === "/simulator" || pathname?.startsWith("/simulator/");
  const isPublicShare = pathname?.startsWith("/share/");
  const isPublicVersion = pathname === "/version" || pathname?.startsWith("/version/");
  const isPublicRoute = isPublicSimulator || isPublicShare || isPublicVersion;

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--background)] text-sm text-amber-100">
        <div className="glass-panel rounded-lg px-5 py-4">Checking session...</div>
      </main>
    );
  }

  if (!user) {
    if (isPublicRoute) {
      return (
        <main className="flex min-h-screen flex-col text-[var(--foreground)]">
          <header className="sticky top-0 z-50 border-b border-white/10 bg-black/25 backdrop-blur-xl">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="flex h-16 items-center justify-between">
                <div className="flex items-center gap-3">
                  <Link href="/" className="group flex shrink-0 items-center gap-2">
                    <span className="aegis-brand-text text-xl font-semibold tracking-tight sm:text-2xl">
                      Aegis
                    </span>
                  </Link>
                  {isPublicSimulator && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/20 bg-amber-400/10 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                      <Calculator size={12} />
                      Simulator Publik
                    </span>
                  )}
                  {isPublicVersion && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-orange-400/20 bg-orange-400/10 px-2.5 py-0.5 text-xs font-medium text-orange-300">
                      <Sparkles size={12} />
                      Version & Roadmap
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  {isPublicVersion && (
                    <Link
                      href="/simulator"
                      className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-amber-400/30 hover:text-white"
                    >
                      <Calculator size={13} />
                      <span>Simulator Portofolio</span>
                    </Link>
                  )}
                  {isPublicSimulator && (
                    <Link
                      href="/version"
                      className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-orange-400/30 hover:text-white"
                    >
                      <Sparkles size={13} />
                      <span>Roadmap</span>
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={theme === "dark" ? "Aktifkan Light Mode" : "Aktifkan Dark Mode"}
                    title={theme === "dark" ? "Light Mode" : "Dark Mode"}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-300 transition hover:border-amber-400/40 hover:text-white"
                  >
                    {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
                  </button>
                  <Link
                    href="/"
                    className="inline-flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3.5 py-1.5 text-xs font-semibold text-amber-200 shadow-[0_0_15px_rgba(251,191,36,0.15)] transition-all hover:border-amber-400/60 hover:bg-amber-400/20 hover:text-white"
                  >
                    <LogIn size={14} />
                    <span>Masuk ke Aegis</span>
                  </Link>
                </div>
              </div>
            </div>
          </header>

          <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 sm:px-6 lg:px-8">
            <div className="min-w-0 flex-1 py-5 sm:py-6">
              {children}
            </div>
          </div>

          <footer className="border-t border-white/10 bg-black/20">
            <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-4 text-[11px] font-semibold tracking-wider text-zinc-500 sm:px-6 lg:px-8">
              <Link href="/version" className="transition hover:text-amber-300">
                Aegis v{appRelease.version} @{appRelease.month} {appRelease.year} - Code name {appRelease.codeName}
              </Link>
              <Link href="/" className="inline-flex items-center gap-1 text-zinc-400 transition hover:text-amber-300">
                <span>Masuk untuk akses portofolio lengkap</span>
                <span>→</span>
              </Link>
            </div>
          </footer>
        </main>
      );
    }

    return <LoginScreen />;
  }

  const navItems = [
    { id: "holdings", href: "/holdings", Icon: BarChart3, label: "Holdings" },
    { id: "snapshots", href: "/snapshots", Icon: CalendarDays, label: "Snapshots" },
    { id: "auto-portfolio", href: "/auto-portfolio", Icon: Link2, label: "Auto Sync" },
    { id: "cashflow", href: "/cashflow", Icon: Landmark, label: "Cashflow" },
    { id: "dss", href: "/dss", Icon: Bot, label: "DSS" },
    { id: "simulator", href: "/simulator", Icon: Calculator, label: "Simulator" },
    { id: "settings", href: "/settings", Icon: Settings, label: "Settings" },
  ];

  const isActive = (href: string) => pathname === href;

  return (
    <main className="flex min-h-screen flex-col text-[var(--foreground)]">
      <header className="sticky top-0 z-50 border-b border-white/10 bg-black/25 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 justify-between">
            <div className="flex min-w-0 items-center gap-3 lg:gap-5 xl:gap-8">
              <Link href="/dashboard" className="group flex shrink-0 items-center gap-2">
                <span className="aegis-brand-text text-xl font-semibold tracking-tight sm:text-2xl">
                  Aegis
                </span>
              </Link>

              <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary navigation">
                {navItems.map(({ id, href, Icon, label }) => (
                  <Link
                    key={id}
                    href={href}
                    aria-current={isActive(href) ? "page" : undefined}
                    className={`portfolio-nav-link ${isActive(href) ? "portfolio-nav-active" : ""}`}
                  >
                    <Icon size={15} className="hidden xl:block" />
                    {label}
                  </Link>
                ))}
              </nav>
            </div>

            <div className="hidden items-center gap-2.5 lg:flex">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Aktifkan Light Mode" : "Aktifkan Dark Mode"}
                title={theme === "dark" ? "Ganti ke Light Mode" : "Ganti ke Dark Mode"}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-400 transition hover:border-amber-500/30 hover:text-white"
              >
                {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
              </button>
              <button
                type="button"
                onClick={togglePrivacyMode}
                aria-pressed={privacyMode}
                aria-label={privacyMode ? "Tampilkan nilai portfolio" : "Sembunyikan nilai portfolio"}
                title={privacyMode ? "Tampilkan nilai portfolio" : "Sembunyikan nilai portfolio"}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition ${
                  privacyMode
                    ? "border-amber-400/40 bg-amber-400/10 text-amber-100"
                    : "border-white/10 bg-white/5 text-zinc-400 hover:border-amber-500/30 hover:text-white"
                }`}
              >
                {privacyMode ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
              {renderSyncBadge(syncStatus, guard, hasUnsyncedLocalChanges)}
              <button
                className="inline-flex max-w-[12rem] items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm font-medium text-zinc-300 transition hover:border-amber-500/30 hover:text-white"
                onClick={() => signOut(firebaseAuth)}
                title={user.email ?? "Sign out"}
              >
                <span className="truncate">{user.displayName ?? user.email ?? "User"}</span>
                <LogOut size={14} className="shrink-0 text-zinc-500" />
              </button>
            </div>

            <div className="flex items-center gap-2 lg:hidden">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Aktifkan Light Mode" : "Aktifkan Dark Mode"}
                title={theme === "dark" ? "Light Mode" : "Dark Mode"}
                className="rounded-lg p-2 text-zinc-400 transition hover:bg-white/5 hover:text-white"
              >
                {theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
              </button>
              <button
                type="button"
                onClick={togglePrivacyMode}
                aria-pressed={privacyMode}
                aria-label={privacyMode ? "Tampilkan nilai portfolio" : "Sembunyikan nilai portfolio"}
                title={privacyMode ? "Tampilkan nilai portfolio" : "Sembunyikan nilai portfolio"}
                className={`rounded-lg p-2 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50 ${
                  privacyMode ? "bg-amber-400/10 text-amber-100" : "text-zinc-400 hover:bg-white/5 hover:text-white"
                }`}
              >
                {privacyMode ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
              {renderSyncBadgeMobile(syncStatus, guard)}
              <button
                type="button"
                onClick={() => setIsMenuOpen((current) => !current)}
                aria-expanded={isMenuOpen}
                aria-label="Toggle navigation menu"
                className="rounded-lg p-2 text-zinc-400 transition hover:bg-white/5 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
              >
                {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
              </button>
            </div>
          </div>
        </div>

        {isMenuOpen ? (
          <div className="aegis-mobile-menu border-t border-white/10 bg-black/50 backdrop-blur-xl lg:hidden">
            <div className="space-y-1 px-2 pb-3 pt-2">
              {navItems.map(({ id, href, Icon, label }) => (
                <Link
                  key={id}
                  href={href}
                  onClick={() => setIsMenuOpen(false)}
                  aria-current={isActive(href) ? "page" : undefined}
                  className={`portfolio-mobile-link ${isActive(href) ? "portfolio-mobile-active" : ""}`}
                >
                  <Icon size={17} /> {label}
                </Link>
              ))}
            </div>

            <div className="border-t border-white/10 px-4 pb-3 pt-3">
              <div className="font-medium text-zinc-200">{user.displayName ?? "Aegis user"}</div>
              <div className="text-sm text-zinc-500">{user.email}</div>
              <button className="mt-3 w-full rounded-lg px-3 py-2 text-start text-zinc-400 transition hover:bg-white/5 hover:text-white" onClick={() => signOut(firebaseAuth)}>
                Log Out
              </button>
            </div>
          </div>
        ) : null}
      </header>

      {(guard.isDecisionRequired ||
        guard.isCacheOnly ||
        guard.isBillingAllowed ||
        (!guard.isBlocked && guard.config.enabled && guard.highestUsagePercent >= 80)) ? (
        <div
          className={`border-b px-4 py-2 text-xs ${
            guard.isDecisionRequired
              ? "border-rose-500/30 bg-rose-500/10 text-rose-100"
              : guard.isBillingAllowed
                ? "border-amber-500/35 bg-rose-500/10 text-amber-100"
                : guard.isCacheOnly
                  ? "border-sky-400/25 bg-sky-500/10 text-sky-100"
                  : "border-amber-400/25 bg-amber-500/10 text-amber-100"
          }`}
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {guard.isDecisionRequired ? (
                <ShieldAlert size={14} className="shrink-0 text-rose-300" />
              ) : guard.isBillingAllowed ? (
                <CreditCard size={14} className="shrink-0 text-rose-300" />
              ) : (
                <HardDrive size={14} className="shrink-0 text-sky-300" />
              )}
              <span className="truncate">
                {guard.isDecisionRequired
                  ? "Batas aman kuota gratis Firebase tercapai. Operasi Firebase ditahan agar tidak ada tagihan."
                  : guard.isCacheOnly
                    ? hasUnsyncedLocalChanges
                      ? "Mode Cache Saja aktif (0 operasi Firebase). Perubahan baru tersimpan di cache lokal."
                      : "Mode Cache Saja aktif — 0 operasi Firebase (aman dari tagihan)."
                    : guard.isBillingAllowed
                      ? "Mode Lanjut Dengan Tagihan (Blaze) aktif untuk hari ini (reset otomatis 00:00 PT)."
                      : `Pemakaian kuota gratis Firebase hari ini sudah ${guard.highestUsagePercent.toFixed(0)}%.`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {guard.isBillingAllowed || (!guard.isBlocked && guard.highestUsagePercent >= 80) ? (
                <button
                  type="button"
                  onClick={() => void chooseQuotaGuardDecision("cache_only", { manualCacheOnly: true })}
                  className="rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 transition hover:bg-emerald-500/30 cursor-pointer"
                >
                  {guard.isBillingAllowed ? "Hentikan & Pindah ke Cache Saja" : "Aktifkan Mode Cache Saja"}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => openQuotaGuardModal({ source: "Banner Status" })}
                className="rounded-md border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/20 cursor-pointer"
              >
                {guard.isDecisionRequired ? "Pilih Mode" : "Kelola Mode"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 sm:px-6 lg:px-8">
        <div className="min-w-0 flex-1 py-5 sm:py-6">
          {children}
        </div>
      </div>
      <footer className="border-t border-white/10 bg-black/20">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-center px-4 py-4 text-center text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500 sm:px-6 lg:px-8">
          <Link href="/version" className="transition hover:text-amber-300">
            Aegis v{appRelease.version} @{appRelease.month} {appRelease.year} - Code name {appRelease.codeName}
          </Link>
        </div>
      </footer>
    </main>
  );
}
