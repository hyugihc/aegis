"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "firebase/auth";
import {
  BarChart3,
  Bot,
  CalendarDays,
  Calculator,
  ChevronDown,
  Info,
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
  ShieldAlert,
  Sparkles,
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
import { AegisLogo } from "@/components/aegis/aegis-logo";
import { appRelease } from "@/components/aegis/constants";
import { VersionFireCanvas } from "@/components/aegis/version-fire-canvas";
import { getThemeFirePhase, type FirePhaseKey } from "@/lib/themes";

const DESKTOP_SYNC_BADGE_BASE =
  "group relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-xs font-medium transition-all cursor-pointer";

const MOBILE_SYNC_BADGE_BASE =
  "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-all cursor-pointer";

function SyncBadgeButton({
  className,
  tooltip,
  title,
  children,
}: {
  className: string;
  tooltip: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={() => openQuotaGuardModal({ source: "Header Status" })}
      className={`${DESKTOP_SYNC_BADGE_BASE} ${className}`}
      title={title}
      aria-label={tooltip}
    >
      {children}
      <span
        role="tooltip"
        className="aegis-theme-popover pointer-events-none absolute right-0 top-full z-[70] mt-2 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-medium text-zinc-100 opacity-0 shadow-xl transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {tooltip}
      </span>
    </button>
  );
}

function renderSyncBadge(status: string, guard: QuotaGuardStatus, hasUnsynced: boolean) {
  if (guard.isDecisionRequired) {
    return (
      <SyncBadgeButton
        className="border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25 animate-pulse"
        tooltip="Kuota Habis — klik untuk pilih mode"
        title="Kuota gratis Firebase habis — klik untuk memilih mode"
      >
        <ShieldAlert size={14} className="shrink-0 text-rose-300" />
      </SyncBadgeButton>
    );
  }

  if (guard.isCacheOnly) {
    const label = hasUnsynced ? "Cache (Ada perubahan lokal)" : "Cache Saja (0 Firebase)";
    return (
      <SyncBadgeButton
        className="border-sky-400/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
        tooltip={label}
        title={label}
      >
        <HardDrive size={14} className="shrink-0 text-sky-300" />
      </SyncBadgeButton>
    );
  }

  if (guard.isBillingAllowed) {
    return (
      <SyncBadgeButton
        className="border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
        tooltip="Blaze Berbayar aktif hari ini"
        title="Blaze Berbayar aktif untuk hari ini — klik untuk menghentikan"
      >
        <CreditCard size={14} className="shrink-0 text-rose-300" />
      </SyncBadgeButton>
    );
  }

  const normalized = status.toLowerCase();

  if (normalized.startsWith("loading") || normalized.includes("saving") || normalized.includes("syncing")) {
    return (
      <SyncBadgeButton
        className="border-amber-500/25 bg-amber-500/10 text-amber-200 hover:border-amber-400/45"
        tooltip="Syncing..."
        title={status}
      >
        <Loader2 size={14} className="shrink-0 animate-spin text-amber-400" />
      </SyncBadgeButton>
    );
  }

  if (normalized.includes("failed") || normalized.includes("unavailable") || normalized.includes("error")) {
    return (
      <SyncBadgeButton
        className="border-rose-500/35 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20 animate-pulse"
        tooltip="Sync Error"
        title={status}
      >
        <CloudAlert size={14} className="shrink-0 text-rose-400" />
      </SyncBadgeButton>
    );
  }

  if (normalized.includes("sign in") || normalized.includes("local")) {
    return (
      <SyncBadgeButton
        className="border-zinc-700 bg-zinc-800/40 text-zinc-400 hover:border-zinc-500"
        tooltip="Local Mode"
        title={status}
      >
        <CloudOff size={14} className="shrink-0 text-zinc-500" />
      </SyncBadgeButton>
    );
  }

  // Synced state
  return (
    <SyncBadgeButton
      className="border-emerald-500/25 bg-emerald-500/10 text-emerald-200 hover:border-emerald-400/45"
      tooltip="Saved to Cloud"
      title={`${status} — klik untuk kontrol mode Firebase`}
    >
      <Cloud size={14} className="shrink-0 text-emerald-400" />
      <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400" />
    </SyncBadgeButton>
  );
}

function renderSyncBadgeMobile(status: string, guard: QuotaGuardStatus) {
  if (guard.isDecisionRequired) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className={`${MOBILE_SYNC_BADGE_BASE} border-rose-500/40 bg-rose-500/15 text-rose-200 animate-pulse`}
        title="Kuota gratis Firebase habis"
      >
        <ShieldAlert size={14} className="text-rose-300" />
      </button>
    );
  }

  if (guard.isCacheOnly) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className={`${MOBILE_SYNC_BADGE_BASE} border-sky-400/35 bg-sky-500/15 text-sky-200`}
        title="Mode Cache Saja (0 Firebase)"
      >
        <HardDrive size={14} className="text-sky-300" />
      </button>
    );
  }

  if (guard.isBillingAllowed) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className={`${MOBILE_SYNC_BADGE_BASE} border-rose-400/40 bg-rose-500/15 text-rose-200`}
        title="Blaze Berbayar aktif hari ini"
      >
        <CreditCard size={14} className="text-rose-300" />
      </button>
    );
  }

  const normalized = status.toLowerCase();

  if (normalized.startsWith("loading") || normalized.includes("saving") || normalized.includes("syncing")) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className={`${MOBILE_SYNC_BADGE_BASE} border-amber-500/25 bg-amber-500/10 text-amber-200`}
        title={status}
      >
        <Loader2 size={14} className="animate-spin text-amber-400" />
      </button>
    );
  }

  if (normalized.includes("failed") || normalized.includes("unavailable") || normalized.includes("error")) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className={`${MOBILE_SYNC_BADGE_BASE} border-rose-500/35 bg-rose-500/10 text-rose-200 animate-pulse`}
        title={status}
      >
        <CloudAlert size={14} className="text-rose-400" />
      </button>
    );
  }

  if (normalized.includes("sign in") || normalized.includes("local")) {
    return (
      <button
        type="button"
        onClick={() => openQuotaGuardModal({ source: "Header Status" })}
        className={`${MOBILE_SYNC_BADGE_BASE} border-zinc-700 bg-zinc-800/40 text-zinc-400`}
        title={status}
      >
        <CloudOff size={14} className="text-zinc-500" />
      </button>
    );
  }

  // Synced state
  return (
    <button
      type="button"
      onClick={() => openQuotaGuardModal({ source: "Header Status" })}
      className={`${MOBILE_SYNC_BADGE_BASE} border-emerald-500/25 bg-emerald-500/10 text-emerald-200`}
      title={status}
    >
      <Cloud size={14} className="text-emerald-400" />
    </button>
  );
}

export function AppLayout({ children }: { children: React.ReactNode }) {
  const {
    user,
    loading,
    syncStatus,
    hasUnsyncedLocalChanges,
    privacyMode,
    togglePrivacyMode,
    displayCurrency,
    toggleDisplayCurrency,
    usdIdrRate,
    theme,
  } = usePortfolioContext();
  const guard = useFirebaseQuotaGuard();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    if (!isAccountMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setIsAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsAccountMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isAccountMenuOpen]);
  const isPublicSimulator = pathname === "/simulator" || pathname?.startsWith("/simulator/");
  const isPublicShare = pathname?.startsWith("/share/");
  const isPublicVersion = pathname === "/version" || pathname?.startsWith("/version/");
  const isPublicRoute = isPublicSimulator || isPublicShare || isPublicVersion;
  const themeFirePhase = getThemeFirePhase(theme);
  const publicFallbackFirePhase: FirePhaseKey =
    appRelease.codeName === "Dawn" ||
      appRelease.codeName === "Ember" ||
      appRelease.codeName === "Horizon" ||
      appRelease.codeName === "Aura" ||
      appRelease.codeName === "Aether"
      ? appRelease.codeName
      : "Ember";
  const effectiveFirePhase = themeFirePhase ?? (!user && isPublicRoute ? publicFallbackFirePhase : null);
  const showGlobalThemeFire = Boolean(effectiveFirePhase);

  const footerFireBackdrop = showGlobalThemeFire && effectiveFirePhase ? (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-44 w-full overflow-hidden sm:h-52"
    >
      <VersionFireCanvas
        phaseKey={effectiveFirePhase}
        theme={theme}
        burstNonce={0}
        particleCount={150}
        layout="footer"
        className="absolute inset-0 h-full w-full opacity-90"
      />
    </div>
  ) : null;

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
        <main className="relative flex min-h-screen flex-col overflow-x-clip text-[var(--foreground)]">
          <header className="sticky top-0 z-50 border-b border-white/10 bg-black/25 backdrop-blur-xl">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="flex h-16 items-center justify-between">
                <div className="flex items-center gap-3">
                  <Link href="/" className="group flex shrink-0 items-center">
                    <AegisLogo variant="horizontal" className="h-8 sm:h-9" />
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
                  {!isPublicVersion && (
                    <button
                      type="button"
                      onClick={toggleDisplayCurrency}
                      aria-label={`Ubah tampilan mata uang ke ${displayCurrency === "IDR" ? "USD" : "IDR"}`}
                      title={`Tampilan nominal: ${displayCurrency} (1 USD ≈ Rp ${Math.round(usdIdrRate).toLocaleString("id-ID")}) — klik untuk ganti ke ${displayCurrency === "IDR" ? "USD" : "IDR"}`}
                      className="inline-flex h-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs font-semibold text-amber-200 transition hover:border-amber-400/40 hover:text-white cursor-pointer"
                    >
                      <span className={displayCurrency === "IDR" ? "text-amber-300" : "text-zinc-500"}>Rp</span>
                      <span className="text-zinc-600">/</span>
                      <span className={displayCurrency === "USD" ? "text-amber-300" : "text-zinc-500"}>$</span>
                    </button>
                  )}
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

          <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 sm:px-6 lg:px-8">
            <div className="min-w-0 flex-1 py-5 sm:py-6">
              {children}
            </div>
          </div>

          <footer className="relative z-10 border-t border-white/10 bg-black/20 backdrop-blur-[2px]">
            <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-4 text-[11px] font-semibold tracking-wider text-zinc-500 sm:px-6 lg:px-8">
              <Link href="/version" className="inline-flex items-center gap-2 transition hover:text-amber-300">
                <AegisLogo variant="icon" animated={false} className="h-4 w-4 shrink-0" />
                <span>Aegis v{appRelease.version} @{appRelease.month} {appRelease.year} - Code name {appRelease.codeName}</span>
              </Link>
              <Link href="/" className="inline-flex items-center gap-1 text-zinc-400 transition hover:text-amber-300">
                <span>Masuk untuk akses portofolio lengkap</span>
                <span>→</span>
              </Link>
            </div>
          </footer>
          {footerFireBackdrop}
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
  ];

  const mobileNavItems = [
    ...navItems,
    { id: "settings", href: "/settings", Icon: Settings, label: "Settings" },
    { id: "about", href: "/version", Icon: Info, label: "About" },
  ];

  const isActive = (href: string) => pathname === href;

  return (
    <main className="relative flex min-h-screen flex-col overflow-x-clip text-[var(--foreground)]">
      <header className="sticky top-0 z-50 border-b border-white/10 bg-black/25 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2 xl:gap-4">
              <Link href="/dashboard" className="group flex shrink-0 items-center">
                <AegisLogo variant="horizontal" className="h-7 sm:h-8 shrink-0" />
              </Link>

              <nav
                className="hidden items-center gap-0.5 lg:flex"
                aria-label="Primary navigation"
              >
                {navItems.map(({ id, href, Icon, label }) => (
                  <Link
                    key={id}
                    href={href}
                    aria-current={isActive(href) ? "page" : undefined}
                    className={`portfolio-nav-link shrink-0 ${isActive(href) ? "portfolio-nav-active" : ""}`}
                  >
                    <Icon size={14} className="hidden shrink-0 xl:block" />
                    {label}
                  </Link>
                ))}
              </nav>
            </div>

            <div className="hidden shrink-0 items-center gap-1.5 xl:gap-2 lg:flex">
              <button
                type="button"
                onClick={toggleDisplayCurrency}
                aria-label={`Ubah tampilan mata uang ke ${displayCurrency === "IDR" ? "USD" : "IDR"}`}
                title={`Tampilan nominal: ${displayCurrency} (1 USD ≈ Rp ${Math.round(usdIdrRate).toLocaleString("id-ID")}) — klik untuk ganti ke ${displayCurrency === "IDR" ? "USD" : "IDR"}`}
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition cursor-pointer ${displayCurrency === "USD"
                  ? "border-amber-400/40 bg-amber-400/10 text-amber-100"
                  : "border-white/10 bg-white/5 text-zinc-400 hover:border-amber-500/30 hover:text-white"
                  }`}
              >
                <span className="text-xs font-semibold leading-none">
                  {displayCurrency === "USD" ? "$" : "Rp"}
                </span>
              </button>
              <button
                type="button"
                onClick={togglePrivacyMode}
                aria-pressed={privacyMode}
                aria-label={privacyMode ? "Tampilkan nilai portfolio" : "Sembunyikan nilai portfolio"}
                title={privacyMode ? "Tampilkan nilai portfolio" : "Sembunyikan nilai portfolio"}
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition cursor-pointer ${privacyMode
                  ? "border-amber-400/40 bg-amber-400/10 text-amber-100"
                  : "border-white/10 bg-white/5 text-zinc-400 hover:border-amber-500/30 hover:text-white"
                  }`}
              >
                {privacyMode ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
              {renderSyncBadge(syncStatus, guard, hasUnsyncedLocalChanges)}

              <div ref={accountMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setIsAccountMenuOpen((prev) => !prev)}
                  aria-expanded={isAccountMenuOpen}
                  aria-haspopup="menu"
                  title={user.email ?? "Menu Akun"}
                  className={`inline-flex h-9 max-w-[10.5rem] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition cursor-pointer ${isAccountMenuOpen || isActive("/settings")
                    ? "border-amber-400/45 bg-amber-400/12 text-amber-100"
                    : "border-white/10 bg-white/5 text-zinc-300 hover:border-amber-500/35 hover:text-white"
                    }`}
                >
                  <span className="truncate">{user.displayName ?? user.email ?? "User"}</span>
                  <ChevronDown
                    size={14}
                    className={`shrink-0 text-zinc-400 transition-transform ${isAccountMenuOpen ? "rotate-180" : ""
                      }`}
                  />
                </button>

                {isAccountMenuOpen ? (
                  <div
                    role="menu"
                    aria-label="Menu akun"
                    className="aegis-theme-popover absolute right-0 top-full z-[70] mt-2 w-56 rounded-xl border p-1.5 shadow-2xl"
                  >
                    <div className="border-b border-white/10 px-2.5 py-2">
                      <p className="truncate text-xs font-semibold text-white">
                        {user.displayName ?? "Aegis user"}
                      </p>
                      {user.email ? (
                        <p className="truncate text-[11px] text-zinc-400">{user.email}</p>
                      ) : null}
                    </div>
                    <div className="mt-1 space-y-0.5">
                      <Link
                        href="/settings"
                        role="menuitem"
                        onClick={() => setIsAccountMenuOpen(false)}
                        className={`flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium leading-none transition cursor-pointer ${isActive("/settings")
                          ? "bg-amber-400/15 text-amber-200"
                          : "text-zinc-300 hover:bg-white/5 hover:text-white"
                          }`}
                      >
                        <Settings size={14} className="shrink-0" />
                        <span>Settings</span>
                      </Link>
                      <Link
                        href="/version"
                        role="menuitem"
                        onClick={() => setIsAccountMenuOpen(false)}
                        className={`flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium leading-none transition cursor-pointer ${isActive("/version")
                          ? "bg-amber-400/15 text-amber-200"
                          : "text-zinc-300 hover:bg-white/5 hover:text-white"
                          }`}
                      >
                        <Info size={14} className="shrink-0" />
                        <span>About</span>
                      </Link>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsAccountMenuOpen(false);
                          void signOut(firebaseAuth);
                        }}
                        className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium leading-none text-zinc-300 transition hover:bg-white/5 hover:text-white cursor-pointer"
                      >
                        <LogOut size={14} className="shrink-0" />
                        <span className="text-xs font-medium leading-none">Log Out</span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="flex items-center gap-1.5 lg:hidden">
              <button
                type="button"
                onClick={toggleDisplayCurrency}
                aria-label={`Ubah tampilan mata uang ke ${displayCurrency === "IDR" ? "USD" : "IDR"}`}
                title={`Tampilan nominal: ${displayCurrency} (1 USD ≈ Rp ${Math.round(usdIdrRate).toLocaleString("id-ID")}) — klik untuk ganti ke ${displayCurrency === "IDR" ? "USD" : "IDR"}`}
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50 cursor-pointer ${displayCurrency === "USD"
                  ? "border-amber-400/40 bg-amber-400/10 text-amber-100"
                  : "border-white/10 bg-white/5 text-zinc-400 hover:bg-white/5 hover:text-white"
                  }`}
              >
                <span className="text-xs font-semibold leading-none">
                  {displayCurrency === "USD" ? "$" : "Rp"}
                </span>
              </button>
              <button
                type="button"
                onClick={togglePrivacyMode}
                aria-pressed={privacyMode}
                aria-label={privacyMode ? "Tampilkan nilai portfolio" : "Sembunyikan nilai portfolio"}
                title={privacyMode ? "Tampilkan nilai portfolio" : "Sembunyikan nilai portfolio"}
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50 cursor-pointer ${privacyMode ? "bg-amber-400/10 text-amber-100" : "text-zinc-400 hover:bg-white/5 hover:text-white"
                  }`}
              >
                {privacyMode ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
              {renderSyncBadgeMobile(syncStatus, guard)}
              <button
                type="button"
                onClick={() => setIsMenuOpen((current) => !current)}
                aria-expanded={isMenuOpen}
                aria-label="Toggle navigation menu"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/5 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50 cursor-pointer"
              >
                {isMenuOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
            </div>
          </div>
        </div>

        {isMenuOpen ? (
          <div className="aegis-mobile-menu border-t border-white/10 bg-black/50 backdrop-blur-xl lg:hidden">
            <div className="space-y-1 px-2 pb-3 pt-2">
              {mobileNavItems.map(({ id, href, Icon, label }) => (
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

            <div className="border-t border-white/10 px-2 pb-3 pt-3">
              <div className="px-3">
                <div className="font-medium text-zinc-200">{user.displayName ?? "Aegis user"}</div>
                <div className="text-sm text-zinc-500">{user.email}</div>
              </div>
              <button
                type="button"
                className="portfolio-mobile-link mt-2 cursor-pointer"
                onClick={() => signOut(firebaseAuth)}
              >
                <LogOut size={17} /> Log Out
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
          className={`border-b px-4 py-2 text-xs ${guard.isDecisionRequired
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

      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 sm:px-6 lg:px-8">
        <div className="min-w-0 flex-1 py-5 sm:py-6">
          {children}
        </div>
      </div>
      <footer className="relative z-10 border-t border-white/10 bg-black/20 backdrop-blur-[2px]">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-center px-4 py-4 text-center text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500 sm:px-6 lg:px-8">
          <Link href="/version" className="inline-flex items-center gap-2 transition hover:text-amber-300">
            <AegisLogo variant="icon" animated={false} className="h-4 w-4 shrink-0" />
            <span>Aegis v{appRelease.version} @{appRelease.month} {appRelease.year} - Code name {appRelease.codeName}</span>
          </Link>
        </div>
      </footer>
      {footerFireBackdrop}
    </main>
  );
}
