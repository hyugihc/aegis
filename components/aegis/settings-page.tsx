"use client";

import { SetStateAction, useState } from "react";
import type React from "react";
import Link from "next/link";
import {
  AlertCircle,
  Archive,
  ArrowRight,
  Bell,
  Brain,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  Gauge,
  Globe2,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Settings,
  Share2,
  Shield,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { formInputClass, formSelectClass } from "@/components/aegis/constants";
import {
  AI_PROVIDERS,
  getDefaultModelForProvider,
  getModelsForProvider,
  isAiProviderId,
} from "@/lib/ai-models";
import { ShareManagerPage } from "@/components/aegis/share-page";
import { MasterDataPage } from "@/components/aegis/master-data-page";
import { BackupRestorePanel } from "@/components/aegis/backup-restore-panel";
import { FirebaseQuotaPanel } from "@/components/aegis/firebase-quota-panel";
import { renderThemeIcon } from "@/components/aegis/theme-switcher";
import { THEME_DEFINITIONS, getThemeDefinition, type AppTheme } from "@/lib/themes";
import { usePortfolioContext } from "@/context/portfolio-context";
import {
  DEFAULT_ALPHA_VANTAGE_API_KEY,
  DEFAULT_FINNHUB_API_KEY,
  DEFAULT_METALS_DEV_API_KEY,
  DEFAULT_COINGECKO_API_KEY,
  DEFAULT_COINMARKETCAP_API_KEY,
  normalizeAutoSnapshotFrequency,
  type AutoSnapshotFrequency,
  type PortfolioData,
} from "@/lib/portfolio";
import { AEGIS_MCP_TOOLS } from "@/lib/mcp/tool-definitions";
import { firebaseAuth } from "@/lib/firebase";
import { updatePassword, linkWithCredential, EmailAuthProvider, signOut } from "firebase/auth";
import { deleteAllUserData, clearLocalStorageForUser } from "@/lib/firestore-portfolio";

type ValidationState = { loading: boolean; success?: boolean; message?: string };
export type SettingsTab =
  | "general"
  | "masters"
  | "backup"
  | "quota"
  | "prices"
  | "ai"
  | "mcp"
  | "share"
  | "account";

type McpClientType = "claude" | "gemini" | "chatgpt";

const navGroups: Array<{
  group: string;
  items: Array<{ id: SettingsTab; label: string; desc: string; Icon: typeof Settings }>;
}> = [
    {
      group: "Workspace",
      items: [
        { id: "general", label: "General & Theme", desc: "Tema, mata uang & notifikasi", Icon: Settings },
        { id: "masters", label: "Master Data", desc: "Assets, API harga & kategori", Icon: Database },
        { id: "backup", label: "Backup & Restore", desc: "Ekspor ZIP/JSON & restore point", Icon: Archive },
        { id: "quota", label: "Firebase Quota", desc: "Monitor read, write & delete harian", Icon: Gauge },
      ],
    },
    {
      group: "Integrations",
      items: [
        { id: "prices", label: "Price APIs", desc: "Provider harga gratis & API key", Icon: Globe2 },
        { id: "ai", label: "AI Analyst", desc: "Model AI internal tab DSS", Icon: Brain },
        { id: "mcp", label: "AI Connectors (MCP)", desc: "Claude, Gemini & ChatGPT", Icon: Cpu },
        { id: "share", label: "Share Portfolio", desc: "Link publik read-only", Icon: Share2 },
      ],
    },
    {
      group: "Account",
      items: [
        { id: "account", label: "Security & Account", desc: "Password & hapus data akun", Icon: Shield },
      ],
    },
  ];

export function SettingsPage({
  data,
  onChange,
  userId,
  initialTab = "general",
}: {
  data: PortfolioData;
  onChange: (next: SetStateAction<PortfolioData>) => void;
  userId?: string;
  initialTab?: SettingsTab;
}) {
  const { theme, setTheme, displayCurrency, setDisplayCurrency, usdIdrRate } = usePortfolioContext();
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [mcpClient, setMcpClient] = useState<McpClientType>("claude");
  const [includeKeyInUrl, setIncludeKeyInUrl] = useState(false);
  const [mcpTestState, setMcpTestState] = useState<{ loading: boolean; ok?: boolean; message?: string }>({
    loading: false,
  });

  const [validation, setValidation] = useState<Record<string, ValidationState>>({
    alphaVantage: { loading: false },
    finnhub: { loading: false },
    metalsDev: { loading: false },
    coinGecko: { loading: false },
    coinMarketCap: { loading: false },
    twelveData: { loading: false },
  });

  const maskValue = (value: string) => (value === "[SECURE]" ? "••••••••••••••••" : value);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [showMcpKey, setShowMcpKey] = useState(false);
  const [showAiKey, setShowAiKey] = useState(false);
  const [customAiModelMode, setCustomAiModelMode] = useState(false);
  const [aiLiveModels, setAiLiveModels] = useState<Record<string, Array<{ id: string; label: string }>>>({});
  const [aiTestState, setAiTestState] = useState<{
    loading: boolean;
    ok?: boolean;
    message?: string;
    latencyMs?: number;
  }>({ loading: false });

  async function testAiConnection() {
    const provider = data.settings.ai.provider;
    if (provider === "disabled") {
      setAiTestState({
        loading: false,
        ok: false,
        message: "Pilih provider Gemini, Claude, atau ChatGPT terlebih dahulu.",
      });
      return;
    }

    setAiTestState({ loading: true });
    try {
      const token = await firebaseAuth.currentUser?.getIdToken().catch(() => null);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch("/api/ai/test", {
        method: "POST",
        headers,
        body: JSON.stringify({
          provider,
          model: data.settings.ai.model,
          apiKey: data.settings.ai.apiKey,
        }),
      });
      const result = (await res.json()) as {
        ok?: boolean;
        message?: string;
        latencyMs?: number;
        liveModels?: Array<{ id: string; label: string }>;
      };

      if (Array.isArray(result.liveModels) && result.liveModels.length > 0) {
        setAiLiveModels((prev) => ({ ...prev, [provider]: result.liveModels! }));
      }

      setAiTestState({
        loading: false,
        ok: Boolean(result.ok),
        latencyMs: result.latencyMs,
        message: result.message || (result.ok ? "API AI bekerja normal." : "Gagal menghubungi API AI."),
      });
    } catch (err) {
      setAiTestState({
        loading: false,
        ok: false,
        message: err instanceof Error ? err.message : "Gagal melakukan test koneksi AI.",
      });
    }
  }

  function copyToClipboard(text: string, field: string) {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2500);
  }

  function generateMcpKey() {
    const randomHex = Array.from(crypto.getRandomValues(new Uint8Array(16)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const newKey = `aegis_mcp_${randomHex}`;
    updateMcpSetting("apiKey", newKey);
  }

  function updateMcpSetting(field: "enabled" | "apiKey", value: boolean | string) {
    onChange((current) => ({
      ...current,
      settings: {
        ...current.settings,
        mcp: {
          enabled: current.settings.mcp?.enabled ?? true,
          apiKey: current.settings.mcp?.apiKey ?? "",
          [field]: value,
        },
      },
    }));
  }

  async function validateApiKey(service: string, key: string) {
    const currentKey =
      key ||
      (service === "alphaVantage"
        ? DEFAULT_ALPHA_VANTAGE_API_KEY
        : service === "finnhub"
          ? DEFAULT_FINNHUB_API_KEY
          : service === "metalsDev"
            ? DEFAULT_METALS_DEV_API_KEY
            : service === "coinGecko"
              ? DEFAULT_COINGECKO_API_KEY
              : service === "coinMarketCap"
                ? DEFAULT_COINMARKETCAP_API_KEY
                : "");

    setValidation((prev) => ({ ...prev, [service]: { loading: true } }));

    try {
      const response = await fetch("/api/validate-api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ service, apiKey: currentKey }),
      });
      const result = await response.json();
      setValidation((prev) => ({
        ...prev,
        [service]: {
          loading: false,
          success: result.success,
          message: result.success ? "API key valid" : result.error || "API key invalid",
        },
      }));
    } catch {
      setValidation((prev) => ({
        ...prev,
        [service]: { loading: false, success: false, message: "Validation service unavailable" },
      }));
    }
  }

  function updatePriceService(field: keyof PortfolioData["settings"]["priceServices"], value: string | string[]) {
    onChange((current) => ({
      ...current,
      settings: {
        ...current.settings,
        priceServices: {
          ...current.settings.priceServices,
          [field]: value,
        },
      },
    }));
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "https://your-domain.vercel.app";
  const resolvedUid = userId || data.profile.email || "user";
  const mcpKey = data.settings.mcp?.apiKey || "";
  const mcpEndpointUrl = `${origin}/api/mcp?userId=${encodeURIComponent(resolvedUid)}${includeKeyInUrl && mcpKey ? `&key=${encodeURIComponent(mcpKey)}` : ""
    }`;
  const openApiSchemaUrl = `${origin}/api/mcp/openapi?userId=${encodeURIComponent(resolvedUid)}${includeKeyInUrl && mcpKey ? `&key=${encodeURIComponent(mcpKey)}` : ""
    }`;

  const geminiCliConfig = JSON.stringify(
    {
      mcpServers: {
        "aegis-portfolio": {
          httpUrl: `${origin}/api/mcp?userId=${encodeURIComponent(resolvedUid)}`,
          headers: mcpKey ? { Authorization: `Bearer ${mcpKey}` } : {},
        },
      },
    },
    null,
    2,
  );

  const claudeDesktopConfig = JSON.stringify(
    {
      mcpServers: {
        "aegis-portfolio": {
          command: "npx",
          args: [
            "-y",
            "mcp-remote",
            `${origin}/api/mcp?userId=${encodeURIComponent(resolvedUid)}`,
            ...(mcpKey ? ["--header", `Authorization: Bearer ${mcpKey}`] : []),
          ],
        },
      },
    },
    null,
    2,
  );

  async function testMcpConnection() {
    setMcpTestState({ loading: true });
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (mcpKey) headers.Authorization = `Bearer ${mcpKey}`;

      const initRes = await fetch(mcpEndpointUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "aegis-ui", version: "1.0" } },
        }),
      });
      const initJson = await initRes.json();

      const callRes = await fetch(mcpEndpointUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "aegis_get_portfolio_summary", arguments: {} },
        }),
      });
      const callJson = await callRes.json();
      const isError = Boolean(callJson?.result?.isError || callJson?.error);
      const firstText = callJson?.result?.content?.[0]?.text || "";

      if (isError) {
        setMcpTestState({
          loading: false,
          ok: false,
          message: firstText || callJson?.error?.message || "MCP test gagal.",
        });
      } else {
        setMcpTestState({
          loading: false,
          ok: true,
          message: `Terhubung (${initJson?.result?.serverInfo?.name || "aegis-mcp"} v${initJson?.result?.serverInfo?.version || "2.0"}, ${AEGIS_MCP_TOOLS.length} tools siap dipakai).`,
        });
      }
    } catch (err) {
      setMcpTestState({
        loading: false,
        ok: false,
        message: err instanceof Error ? err.message : "Gagal menghubungi endpoint MCP.",
      });
    }
  }

  const mcpEnabled = data.settings.mcp?.enabled ?? true;
  return (
    <div className="space-y-6">
      <Card className="relative overflow-hidden p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/70 to-transparent" />

        <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-400/30 bg-gradient-to-br from-amber-500/20 to-orange-500/10 text-amber-300 shadow-[0_0_24px_-10px_rgba(245,158,11,0.75)]">
              <Settings size={20} />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-amber-300/80">
                Aegis Control Room
              </p>
              <h2 className="mt-0.5 text-2xl font-bold tracking-tight text-white">Settings</h2>
              <p className="mt-1 text-xs text-zinc-400">
                Pusat kendali tampilan, data master, backup akun, integrasi harga live, konektor AI, &amp; berbagi portofolio.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(() => {
              const activeThemeDef = getThemeDefinition(theme);
              return (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/20 px-3 py-1 text-[11px] font-semibold text-zinc-300">
                  {renderThemeIcon(theme, 12)}
                  {activeThemeDef.name}
                </span>
              );
            })()}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${mcpEnabled
                  ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                  : "border-white/10 bg-black/20 text-zinc-400"
                }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${mcpEnabled ? "bg-emerald-400 animate-pulse" : "bg-zinc-500"}`} />
              MCP {mcpEnabled ? "Active" : "Paused"}
            </span>
          </div>
        </div>
      </Card>

      {/* Mobile & tablet: compact wrapping pill nav (no scrolling needed) */}
      <nav
        aria-label="Settings sections"
        className="lg:hidden flex flex-wrap gap-1.5"
      >
        {navGroups.flatMap((group) => group.items).map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              aria-current={isActive ? "page" : undefined}
              className={`flex min-w-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${isActive
                  ? "border-amber-400/45 bg-amber-400/14 text-amber-100 shadow-[0_8px_20px_-14px_rgba(245,158,11,0.8)]"
                  : "border-white/10 bg-black/20 text-zinc-300 hover:border-amber-400/30 hover:text-white"
                }`}
            >
              <Icon size={14} className={isActive ? "text-amber-300" : "text-zinc-400"} />
              {label}
            </button>
          );
        })}
      </nav>

      {/* Desktop 2-column grouped sidebar + workspace */}
      <div className="grid gap-6 lg:grid-cols-[16.5rem_minmax(0,1fr)] lg:items-start">
        <aside className="hidden lg:block sticky top-20">
          <Card className="p-3 space-y-4">
            {navGroups.map((group) => (
              <div key={group.group}>
                <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-zinc-500">
                  {group.group}
                </p>
                <div className="space-y-1">
                  {group.items.map(({ id, label, desc, Icon }) => {
                    const isActive = activeTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setActiveTab(id)}
                        className={`w-full rounded-lg border px-3 py-2.5 text-left transition flex items-start gap-2.5 ${isActive
                            ? "border-amber-400/35 bg-amber-400/12 text-amber-100 shadow-[0_10px_28px_-20px_rgba(245,158,11,0.9)]"
                            : "border-transparent text-zinc-400 hover:border-white/10 hover:bg-white/5 hover:text-white"
                          }`}
                      >
                        <Icon size={16} className={`mt-0.5 shrink-0 ${isActive ? "text-amber-300" : ""}`} />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold leading-tight">{label}</span>
                          <span className="mt-0.5 block truncate text-[11px] text-zinc-500">{desc}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </Card>
        </aside>

        <div className="min-w-0 space-y-6">
          {activeTab === "general" ? (
            <div className="space-y-5">
              {/* Theme Picker */}
              <SectionCard icon={<Flame size={18} />} title="Aegis Theme Mode" eyebrow="Appearance">
                <p className="mb-4 text-xs text-zinc-400">
                  Pilih tema aktif (Dark, Terang, Ember Bara Api, atau Dawn Fajar Pertama). Tema fase rilis berikutnya akan aktif otomatis saat Aegis mencapai versi tersebut.
                </p>

                <div className="grid gap-4 sm:grid-cols-2">
                  {THEME_DEFINITIONS.filter((item) => item.unlocked).map((item) => {
                    const isSelected = theme === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setTheme(item.id as AppTheme)}
                        className={`rounded-xl border p-4 text-left transition cursor-pointer ${isSelected
                            ? "border-amber-400/60 bg-amber-400/10 ring-1 ring-amber-400/35"
                            : "border-white/10 bg-black/20 hover:border-white/25"
                          }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                              {renderThemeIcon(item.id, 16)}
                              <span>{item.name}</span>
                            </span>
                            <p className="mt-0.5 text-[11px] font-medium text-amber-300/85">
                              {item.subtitle}
                            </p>
                          </div>
                          {isSelected ? (
                            <span className="badge badge-green shrink-0">Active</span>
                          ) : item.badgeText ? (
                            <span className="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-mono text-zinc-400 shrink-0">
                              {item.badgeText}
                            </span>
                          ) : null}
                        </div>

                        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                          {item.description}
                        </p>

                        <div
                          className="mt-3 flex h-11 items-center gap-2.5 rounded-lg border px-3"
                          style={{
                            backgroundColor: item.swatches[0],
                            borderColor: `${item.swatches[1]}55`,
                          }}
                        >
                          <span
                            className="h-5 w-5 shrink-0 rounded-full"
                            style={{
                              background: `linear-gradient(135deg, ${item.swatches[1]}, ${item.swatches[2]})`,
                            }}
                          />
                          <div className="flex-1 space-y-1">
                            <div
                              className="h-2 w-24 rounded"
                              style={{ backgroundColor: item.swatches[1], opacity: 0.85 }}
                            />
                            <div
                              className="h-1.5 w-16 rounded"
                              style={{ backgroundColor: item.swatches[2], opacity: 0.55 }}
                            />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-6 border-t border-white/10 pt-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      <Lock size={13} className="text-zinc-500" />
                      Tema Versi Mendatang (Belum Aktif)
                    </h4>
                    <span className="text-[11px] text-zinc-500">
                      Terbuka saat Aegis mencapai versi terkait
                    </span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    {THEME_DEFINITIONS.filter((item) => !item.unlocked).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled
                        aria-disabled="true"
                        title={`Belum tersedia — terbuka di Aegis ${item.requiredVersion}`}
                        className="rounded-xl border border-white/10 bg-black/20 p-3.5 text-left opacity-65 cursor-not-allowed"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-200">
                              {renderThemeIcon(item.id, 15)}
                              <span>{item.name}</span>
                            </span>
                            <p className="mt-0.5 text-[11px] font-medium text-zinc-400">
                              {item.subtitle}
                            </p>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1 rounded border border-white/15 bg-black/30 px-2 py-0.5 text-[10px] font-mono text-zinc-300">
                            <Lock size={10} />
                            {item.requiredVersion}
                          </span>
                        </div>

                        <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
                          {item.description}
                        </p>

                        <div
                          className="mt-3 flex h-8 items-center gap-2 rounded-lg border px-2.5"
                          style={{
                            backgroundColor: item.swatches[0],
                            borderColor: `${item.swatches[1]}44`,
                          }}
                        >
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-full"
                            style={{
                              background: `linear-gradient(135deg, ${item.swatches[1]}, ${item.swatches[2]})`,
                            }}
                          />
                          <div
                            className="h-1.5 w-16 rounded"
                            style={{ backgroundColor: item.swatches[1], opacity: 0.7 }}
                          />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </SectionCard>

              <SectionCard icon={<Globe2 size={18} />} title="Display Currency" eyebrow="Mata Uang Tampilan">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-medium text-white">
                      Pilih mata uang tampilan nominal portofolio
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">
                      Kurs aktif: 1 USD ≈ Rp {Math.round(usdIdrRate).toLocaleString("id-ID")}
                    </p>
                  </div>
                  <div
                    role="group"
                    aria-label="Pilih mata uang tampilan"
                    className="inline-flex shrink-0 rounded-xl border border-white/10 bg-black/25 p-1"
                  >
                    {(["IDR", "USD"] as const).map((currencyOption) => {
                      const isSelected = displayCurrency === currencyOption;
                      return (
                        <button
                          key={currencyOption}
                          type="button"
                          onClick={() => setDisplayCurrency(currencyOption)}
                          aria-pressed={isSelected}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition cursor-pointer ${isSelected
                              ? "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/45 shadow-sm"
                              : "text-zinc-400 hover:text-white"
                            }`}
                        >
                          <span>{currencyOption === "IDR" ? "Rp" : "$"}</span>
                          <span>{currencyOption}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </SectionCard>

              <div className="grid gap-4 lg:grid-cols-2">
                <SectionCard icon={<Bell size={18} />} title="Auto Snapshot & Reminder" eyebrow="Automation">
                  <div className="space-y-3">
                    <div className="rounded-lg border border-white/10 bg-black/20 p-4 text-sm text-zinc-300">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <span className="font-medium text-white">Auto snapshot</span>
                          <span className="mt-1 block text-xs text-zinc-500">
                            {(() => {
                              const freq = normalizeAutoSnapshotFrequency(data.settings.autoSnapshotFrequency);
                              if (freq === "weekly") return "Backfill snapshot otomatis setiap 7 hari memakai harga historis.";
                              if (freq === "biweekly") return "Backfill snapshot otomatis setiap 14 hari (2 minggu) memakai harga historis. (Default)";
                              if (freq === "monthly") return "Backfill snapshot otomatis setiap 1 bulan memakai harga historis.";
                              return "Auto snapshot dinonaktifkan. Buat snapshot secara manual dari halaman Snapshots.";
                            })()}
                          </span>
                        </div>
                        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-black/30 p-1 self-start sm:self-auto">
                          {(
                            [
                              { value: "weekly", label: "Weekly" },
                              { value: "biweekly", label: "2 Weekly" },
                              { value: "monthly", label: "Monthly" },
                              { value: "disabled", label: "Disable" },
                            ] as const
                          ).map((option) => {
                            const currentFreq = normalizeAutoSnapshotFrequency(data.settings.autoSnapshotFrequency);
                            const isSelected = currentFreq === option.value;
                            return (
                              <button
                                key={option.value}
                                type="button"
                                onClick={() =>
                                  onChange((current) => ({
                                    ...current,
                                    settings: {
                                      ...current.settings,
                                      autoSnapshotFrequency: option.value satisfies AutoSnapshotFrequency,
                                    },
                                  }))
                                }
                                aria-pressed={isSelected}
                                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                                  isSelected
                                    ? option.value === "disabled"
                                      ? "bg-zinc-700/70 text-zinc-100 ring-1 ring-white/20 shadow-sm"
                                      : "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/45 shadow-sm"
                                    : "text-zinc-400 hover:text-white"
                                }`}
                              >
                                {option.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                    <label className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-black/20 p-4 text-sm text-zinc-300 cursor-pointer">
                      <span>
                        <span className="font-medium text-white">Weekly snapshot reminder</span>
                        <span className="mt-1 block text-xs text-zinc-500">
                          Banner backfill aktif saat snapshot terakhir lebih dari 7 hari.
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={data.settings.weeklyReminderEnabled}
                        onChange={(event) =>
                          onChange((current) => ({
                            ...current,
                            settings: { ...current.settings, weeklyReminderEnabled: event.target.checked },
                          }))
                        }
                        className="h-4 w-4 accent-amber-500"
                      />
                    </label>
                  </div>
                </SectionCard>
                <SectionCard icon={<Settings size={18} />} title="Profile" eyebrow="Account">
                  <div className="grid gap-3">
                    <InfoRow label="Name" value={data.profile.displayName} />
                    <InfoRow label="Email" value={data.profile.email} />
                    <InfoRow label="Currency" value={data.profile.currency} />
                  </div>
                </SectionCard>
              </div>
            </div>
          ) : null}

          {activeTab === "masters" ? (
            <MasterDataPage
              data={data}
              onChange={onChange}
              onOpenMcpTab={() => setActiveTab("mcp")}
            />
          ) : null}

          {activeTab === "backup" ? (
            <BackupRestorePanel data={data} onChange={onChange} userId={userId} />
          ) : null}

          {activeTab === "quota" ? <FirebaseQuotaPanel /> : null}

          {activeTab === "prices" ? (
            <div className="space-y-4">
              <SectionCard icon={<Globe2 size={18} />} title="Built-in Free APIs (Tanpa API Key)" eyebrow="Active Automatically">
                <div className="grid gap-3 sm:grid-cols-3 text-xs">
                  <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
                    <p className="font-semibold text-emerald-300">Fiat FX (ExchangeRate-API &amp; ECB)</p>
                    <p className="mt-1 text-zinc-400">
                      Kurs USD, USDOLLAR, SGD, EUR, GBP, JPY ke IDR otomatis gratis tanpa daftar akun.
                    </p>
                  </div>
                  <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
                    <p className="font-semibold text-emerald-300">Binance Public Spot</p>
                    <p className="mt-1 text-zinc-400">
                      Harga kripto &amp; PAXG real-time tanpa API key dan tanpa batas kuota ketat.
                    </p>
                  </div>
                  <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
                    <p className="font-semibold text-emerald-300">Yahoo Finance + Gold Fallback</p>
                    <p className="mt-1 text-zinc-400">
                      Saham IDX (<code>BBCA.JK</code>), ETF global (<code>VWRA.L</code>), &amp; fallback harga emas.
                    </p>
                  </div>
                </div>
              </SectionCard>

              <ApiKeyCard
                title="Twelve Data (Saham Global, ETF & FX)"
                badge="Gratis 800 req/hari"
                signupUrl="https://twelvedata.com/pricing"
                value={maskValue(data.settings.priceServices.twelveDataApiKey)}
                defaultValue="Daftar gratis di twelvedata.com untuk mendapatkan API key"
                validation={validation.twelveData}
                onChange={(value) => updatePriceService("twelveDataApiKey", value)}
                onValidate={() => validateApiKey("twelveData", data.settings.priceServices.twelveDataApiKey)}
                onDefault={() => updatePriceService("twelveDataApiKey", "")}
              />

              <ApiKeyCard
                title="CoinGecko"
                badge="Gratis (Demo Key)"
                signupUrl="https://www.coingecko.com/en/api/pricing"
                value={maskValue(data.settings.priceServices.coinGeckoApiKey)}
                defaultValue={DEFAULT_COINGECKO_API_KEY}
                validation={validation.coinGecko}
                onChange={(value) => updatePriceService("coinGeckoApiKey", value)}
                onValidate={() => validateApiKey("coinGecko", data.settings.priceServices.coinGeckoApiKey)}
                onDefault={() => updatePriceService("coinGeckoApiKey", DEFAULT_COINGECKO_API_KEY)}
              />
              <ApiKeyCard
                title="CoinMarketCap"
                badge="Gratis 10k credits/bln"
                signupUrl="https://coinmarketcap.com/api/"
                value={maskValue(data.settings.priceServices.coinMarketCapApiKey)}
                defaultValue={DEFAULT_COINMARKETCAP_API_KEY}
                validation={validation.coinMarketCap}
                onChange={(value) => updatePriceService("coinMarketCapApiKey", value)}
                onValidate={() => validateApiKey("coinMarketCap", data.settings.priceServices.coinMarketCapApiKey)}
                onDefault={() => updatePriceService("coinMarketCapApiKey", DEFAULT_COINMARKETCAP_API_KEY)}
              />
              <ApiKeyCard
                title="Alpha Vantage"
                badge="Gratis 25 req/hari"
                signupUrl="https://www.alphavantage.co/support/#api-key"
                value={maskValue(data.settings.priceServices.alphaVantageApiKey)}
                defaultValue={DEFAULT_ALPHA_VANTAGE_API_KEY}
                validation={validation.alphaVantage}
                onChange={(value) => updatePriceService("alphaVantageApiKey", value)}
                onValidate={() => validateApiKey("alphaVantage", data.settings.priceServices.alphaVantageApiKey)}
                onDefault={() => updatePriceService("alphaVantageApiKey", DEFAULT_ALPHA_VANTAGE_API_KEY)}
              />
              <ApiKeyCard
                title="Finnhub"
                badge="Gratis 60 req/menit"
                signupUrl="https://finnhub.io/register"
                value={maskValue(data.settings.priceServices.finnhubApiKey)}
                defaultValue={DEFAULT_FINNHUB_API_KEY}
                validation={validation.finnhub}
                onChange={(value) => updatePriceService("finnhubApiKey", value)}
                onValidate={() => validateApiKey("finnhub", data.settings.priceServices.finnhubApiKey)}
                onDefault={() => updatePriceService("finnhubApiKey", DEFAULT_FINNHUB_API_KEY)}
              />
              <ApiKeyCard
                title="Metals.dev"
                badge="Gratis 100 req/bln"
                signupUrl="https://metals.dev/"
                value={maskValue(data.settings.priceServices.metalsDevApiKey)}
                defaultValue={DEFAULT_METALS_DEV_API_KEY}
                validation={validation.metalsDev}
                onChange={(value) => updatePriceService("metalsDevApiKey", value)}
                onValidate={() => validateApiKey("metalsDev", data.settings.priceServices.metalsDevApiKey)}
                onDefault={() => updatePriceService("metalsDevApiKey", DEFAULT_METALS_DEV_API_KEY)}
              />
              <SectionCard icon={<Globe2 size={18} />} title="Market Tiles" eyebrow="Dashboard">
                <label className="text-sm text-zinc-400">
                  Symbols
                  <input
                    value={data.settings.priceServices.marketTileSymbols.join(", ")}
                    onChange={(event) =>
                      updatePriceService(
                        "marketTileSymbols",
                        event.target.value
                          .split(",")
                          .map((symbol) => symbol.trim().toUpperCase())
                          .filter(Boolean),
                      )
                    }
                    className={formInputClass}
                    placeholder="VWRA, PAXG, BTC"
                    spellCheck={false}
                  />
                </label>
              </SectionCard>
            </div>
          ) : null}

          {activeTab === "ai" ? (
            <SectionCard icon={<Brain size={18} />} title="AI Analyst (DSS Quant Lab)" eyebrow="DSS Intelligence">
              {(() => {
                const provider = data.settings.ai.provider;
                const activeProviderConfig = isAiProviderId(provider) ? AI_PROVIDERS[provider] : null;
                const curatedModels = getModelsForProvider(provider);
                const liveModels = aiLiveModels[provider] ?? [];
                const liveIdSet = new Set(liveModels.map((m) => m.id));
                const remainingCurated = curatedModels.filter((m) => !liveIdSet.has(m.id));
                const allKnownIds = new Set([...liveModels.map((m) => m.id), ...curatedModels.map((m) => m.id)]);
                const isKnownModel = allKnownIds.has(data.settings.ai.model);
                const isCustomSelected = customAiModelMode || (Boolean(data.settings.ai.model) && !isKnownModel && Boolean(activeProviderConfig));

                const switchProvider = (nextProvider: typeof data.settings.ai.provider) => {
                  setAiTestState({ loading: false });
                  setCustomAiModelMode(false);
                  onChange((current) => {
                    const prevProvider = current.settings.ai.provider;
                    const updatedKeys = {
                      ...(current.settings.ai.apiKeys ?? {}),
                      ...(isAiProviderId(prevProvider) ? { [prevProvider]: current.settings.ai.apiKey } : {}),
                    };
                    const updatedModels = {
                      ...(current.settings.ai.models ?? {}),
                      ...(isAiProviderId(prevProvider) && current.settings.ai.model
                        ? { [prevProvider]: current.settings.ai.model }
                        : {}),
                    };

                    if (!isAiProviderId(nextProvider)) {
                      return {
                        ...current,
                        settings: {
                          ...current.settings,
                          ai: {
                            ...current.settings.ai,
                            provider: "disabled",
                            apiKeys: updatedKeys,
                            models: updatedModels,
                          },
                        },
                      };
                    }

                    const restoredKey = updatedKeys[nextProvider] ?? "";
                    const candidateModel = updatedModels[nextProvider] ?? "";
                    const allowedIds = new Set(getModelsForProvider(nextProvider).map((m) => m.id));
                    const nextModel =
                      candidateModel && (allowedIds.has(candidateModel) || candidateModel.length > 0)
                        ? candidateModel
                        : getDefaultModelForProvider(nextProvider);

                    return {
                      ...current,
                      settings: {
                        ...current.settings,
                        ai: {
                          ...current.settings.ai,
                          enabled: true,
                          provider: nextProvider,
                          apiKey: restoredKey,
                          model: nextModel,
                          apiKeys: updatedKeys,
                          models: { ...updatedModels, [nextProvider]: nextModel },
                        },
                      },
                    };
                  });
                };

                return (
                  <div className="space-y-5">
                    {/* 3-Provider Quick Switcher Cards */}
                    <div className="grid gap-3 sm:grid-cols-3">
                      {(["gemini", "claude", "openai"] as const).map((pid) => {
                        const cfg = AI_PROVIDERS[pid];
                        const isSelected = provider === pid;
                        const savedKey =
                          pid === provider
                            ? data.settings.ai.apiKey
                            : data.settings.ai.apiKeys?.[pid] ?? "";
                        const hasSavedKey = Boolean(savedKey && savedKey.trim().length > 0);
                        const savedModel =
                          pid === provider
                            ? data.settings.ai.model
                            : data.settings.ai.models?.[pid] || cfg.defaultModel;

                        return (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => switchProvider(pid)}
                            className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                              isSelected
                                ? "border-amber-400/55 bg-amber-400/12 ring-1 ring-amber-400/35"
                                : "border-white/10 bg-black/20 hover:border-white/25"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-white">{cfg.name}</span>
                              {hasSavedKey ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                  <Check size={10} /> Key Tersimpan
                                </span>
                              ) : (
                                <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-500">
                                  Kosong
                                </span>
                              )}
                            </div>
                            <p className="mt-1.5 truncate font-mono text-[11px] text-zinc-400">
                              Model: <span className="text-amber-300">{savedModel}</span>
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid gap-4 lg:grid-cols-2">
                      <label className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-black/20 p-4 text-sm text-zinc-300 cursor-pointer">
                        <span>
                          <span className="font-medium text-white">Enable AI Analyst</span>
                          <span className="mt-1 block text-xs text-zinc-500">
                            Mengaktifkan AI Quant Lab &amp; pembuatan grafik otomatis di DSS.
                          </span>
                        </span>
                        <input
                          type="checkbox"
                          checked={data.settings.ai.enabled}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            onChange((current) => {
                              const nextProvider =
                                checked && current.settings.ai.provider === "disabled"
                                  ? "gemini"
                                  : current.settings.ai.provider;
                              const nextModel =
                                checked && current.settings.ai.provider === "disabled"
                                  ? current.settings.ai.models?.gemini || getDefaultModelForProvider("gemini")
                                  : current.settings.ai.model;
                              const nextKey =
                                checked && current.settings.ai.provider === "disabled"
                                  ? current.settings.ai.apiKeys?.gemini ?? current.settings.ai.apiKey
                                  : current.settings.ai.apiKey;
                              return {
                                ...current,
                                settings: {
                                  ...current.settings,
                                  ai: {
                                    ...current.settings.ai,
                                    enabled: checked,
                                    provider: nextProvider,
                                    model: nextModel,
                                    apiKey: nextKey,
                                  },
                                },
                              };
                            });
                          }}
                          className="h-4 w-4 accent-amber-500"
                        />
                      </label>

                      <label className="text-sm text-zinc-400">
                        Active Provider
                        <select
                          value={provider}
                          onChange={(event) =>
                            switchProvider(event.target.value as typeof data.settings.ai.provider)
                          }
                          className={formSelectClass}
                        >
                          <option value="disabled">Disabled</option>
                          <option value="gemini">Google Gemini</option>
                          <option value="claude">Anthropic Claude</option>
                          <option value="openai">OpenAI ChatGPT</option>
                        </select>
                      </label>

                      <div className="text-sm text-zinc-400">
                        <div className="flex items-center justify-between gap-2">
                          <span>Model</span>
                          {liveModels.length > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                              <Sparkles size={10} /> {liveModels.length} Live Models
                            </span>
                          ) : null}
                        </div>
                        {activeProviderConfig ? (
                          <>
                            <select
                              value={isCustomSelected ? "__custom__" : data.settings.ai.model || activeProviderConfig.defaultModel}
                              onChange={(event) => {
                                const val = event.target.value;
                                setAiTestState({ loading: false });
                                if (val === "__custom__") {
                                  setCustomAiModelMode(true);
                                  return;
                                }
                                setCustomAiModelMode(false);
                                onChange((current) => ({
                                  ...current,
                                  settings: {
                                    ...current.settings,
                                    ai: {
                                      ...current.settings.ai,
                                      model: val,
                                      models: {
                                        ...(current.settings.ai.models ?? {}),
                                        ...(isAiProviderId(current.settings.ai.provider)
                                          ? { [current.settings.ai.provider]: val }
                                          : {}),
                                      },
                                    },
                                  },
                                }));
                              }}
                              className={formSelectClass}
                            >
                              {liveModels.length > 0 ? (
                                <optgroup label="Model Tersedia di API Key Anda (Live)">
                                  {liveModels.map((item) => (
                                    <option key={`live-${item.id}`} value={item.id}>
                                      {item.label}
                                    </option>
                                  ))}
                                </optgroup>
                              ) : null}
                              {remainingCurated.length > 0 ? (
                                <optgroup label={`Daftar Model Kurasi (${activeProviderConfig.shortName})`}>
                                  {remainingCurated.map((item) => (
                                    <option key={`curated-${item.id}`} value={item.id}>
                                      {item.label}
                                    </option>
                                  ))}
                                </optgroup>
                              ) : null}
                              <option value="__custom__">Custom Model ID...</option>
                            </select>
                            {isCustomSelected ? (
                              <input
                                value={data.settings.ai.model}
                                onChange={(event) => {
                                  const nextVal = event.target.value;
                                  setAiTestState({ loading: false });
                                  onChange((current) => ({
                                    ...current,
                                    settings: {
                                      ...current.settings,
                                      ai: {
                                        ...current.settings.ai,
                                        model: nextVal,
                                        models: {
                                          ...(current.settings.ai.models ?? {}),
                                          ...(isAiProviderId(current.settings.ai.provider)
                                            ? { [current.settings.ai.provider]: nextVal }
                                            : {}),
                                        },
                                      },
                                    },
                                  }));
                                }}
                                className={formInputClass}
                                placeholder={`Contoh: ${activeProviderConfig.defaultModel}`}
                                spellCheck={false}
                              />
                            ) : null}
                          </>
                        ) : (
                          <input
                            value={data.settings.ai.model}
                            disabled
                            className={`${formInputClass} opacity-60 cursor-not-allowed`}
                            placeholder="Pilih provider terlebih dahulu"
                          />
                        )}
                      </div>

                      <div className="text-sm text-zinc-400">
                        <div className="flex items-center justify-between gap-2">
                          <span>
                            API Key ({activeProviderConfig?.shortName ?? "Provider"}){" "}
                            {data.settings.ai.apiKey === "[SECURE]" ? "(Terenkripsi di Server)" : ""}
                          </span>
                          <div className="flex items-center gap-3">
                            {data.settings.ai.apiKey && isAiProviderId(provider) ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setAiTestState({ loading: false });
                                  onChange((current) => ({
                                    ...current,
                                    settings: {
                                      ...current.settings,
                                      ai: {
                                        ...current.settings.ai,
                                        apiKey: "",
                                        apiKeys: {
                                          ...(current.settings.ai.apiKeys ?? {}),
                                          [provider]: "",
                                        },
                                      },
                                    },
                                  }));
                                }}
                                className="inline-flex items-center gap-1 text-xs text-rose-300 hover:text-rose-200"
                              >
                                <Trash2 size={11} /> Hapus Key
                              </button>
                            ) : null}
                            {activeProviderConfig ? (
                              <a
                                href={activeProviderConfig.consoleUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 hover:text-amber-200"
                              >
                                Buat / Cek Key <ExternalLink size={11} />
                              </a>
                            ) : null}
                          </div>
                        </div>
                        <div className="relative mt-2">
                          <input
                            type={showAiKey && data.settings.ai.apiKey !== "[SECURE]" ? "text" : "password"}
                            value={maskValue(data.settings.ai.apiKey)}
                            onChange={(event) => {
                              const nextKey = event.target.value;
                              setAiTestState({ loading: false });
                              onChange((current) => ({
                                ...current,
                                settings: {
                                  ...current.settings,
                                  ai: {
                                    ...current.settings.ai,
                                    apiKey: nextKey,
                                    apiKeys: {
                                      ...(current.settings.ai.apiKeys ?? {}),
                                      ...(isAiProviderId(current.settings.ai.provider)
                                        ? { [current.settings.ai.provider]: nextKey }
                                        : {}),
                                    },
                                  },
                                },
                              }));
                            }}
                            onFocus={(event) => data.settings.ai.apiKey === "[SECURE]" && event.target.select()}
                            className={`${formInputClass} mt-0 pr-10 font-mono text-xs`}
                            placeholder={activeProviderConfig?.keyPlaceholder ?? "Masukkan API key provider"}
                            spellCheck={false}
                          />
                          <button
                            type="button"
                            onClick={() => setShowAiKey((prev) => !prev)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
                            title={showAiKey ? "Sembunyikan API Key" : "Lihat API Key"}
                          >
                            {showAiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/25 p-4">
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={testAiConnection}
                          disabled={aiTestState.loading || provider === "disabled"}
                          className="primary-button text-xs"
                        >
                          {aiTestState.loading ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <RefreshCw size={14} />
                          )}
                          {aiTestState.loading ? "Menguji Koneksi API..." : "Test API & Cek Model"}
                        </button>

                        {aiTestState.message ? (
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                              aiTestState.ok
                                ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-200"
                                : "border-rose-400/35 bg-rose-500/10 text-rose-200"
                            }`}
                          >
                            {aiTestState.ok ? (
                              <CheckCircle2 size={14} className="shrink-0 text-emerald-300" />
                            ) : (
                              <AlertCircle size={14} className="shrink-0 text-rose-300" />
                            )}
                            <span>{aiTestState.message}</span>
                          </span>
                        ) : (
                          <span className="text-xs text-zinc-500">
                            Setiap provider menyimpan API key &amp; modelnya masing-masing — pindah provider tanpa input ulang.
                          </span>
                        )}
                      </div>

                      <Link
                        href="/dss"
                        className="secondary-button inline-flex items-center gap-1.5 text-xs"
                      >
                        Buka AI Quant Lab di DSS <ArrowRight size={13} />
                      </Link>
                    </div>

                    <label className="block text-sm text-zinc-400">
                      Prompt template
                      <textarea
                        value={data.settings.ai.promptTemplate}
                        onChange={(event) =>
                          onChange((current) => ({
                            ...current,
                            settings: { ...current.settings, ai: { ...current.settings.ai, promptTemplate: event.target.value } },
                          }))
                        }
                        className={formInputClass}
                        rows={4}
                      />
                    </label>
                  </div>
                );
              })()}
            </SectionCard>
          ) : null}

          {activeTab === "mcp" ? (
            <div className="space-y-6">
              <SectionCard
                icon={<Cpu className="h-5 w-5" />}
                eyebrow="Multi-AI Model Context Protocol & OpenAPI"
                title="AI Connectors: Claude, Gemini & ChatGPT"
              >
                <p className="text-sm text-zinc-400">
                  Hubungkan portofolio Aegis ke <strong>Claude</strong>, <strong>Gemini</strong>, maupun{" "}
                  <strong>ChatGPT</strong>. AI dapat membaca portofolio, mengevaluasi Master Data &amp; variabel
                  Holdings, menguji Price API, membuat Cloud Backup otomatis, dan mengeksekusi perubahan.
                </p>

                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <label className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-black/20 p-3.5 text-sm text-zinc-300 cursor-pointer">
                    <span>
                      <span className="font-medium text-white">Aktifkan AI Connector (MCP)</span>
                      <span className="mt-0.5 block text-xs text-zinc-500">
                        Matikan kapan saja untuk memblokir akses AI eksternal.
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={data.settings.mcp?.enabled ?? true}
                      onChange={(e) => updateMcpSetting("enabled", e.target.checked)}
                      className="h-4 w-4 accent-amber-500"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-black/20 p-3.5 text-sm text-zinc-300 cursor-pointer">
                    <span>
                      <span className="font-medium text-white">Sertakan Secret Key di URL (?key=)</span>
                      <span className="mt-0.5 block text-xs text-zinc-500">
                        Aktifkan jika klien AI Anda tidak mendukung kolom Custom Header.
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={includeKeyInUrl}
                      onChange={(e) => setIncludeKeyInUrl(e.target.checked)}
                      className="h-4 w-4 accent-amber-500"
                    />
                  </label>
                </div>

                {/* Endpoint URL, UID & Secret Key */}
                <div className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-medium uppercase tracking-wider text-zinc-400">
                      Remote MCP Endpoint URL (Streamable HTTP &amp; SSE)
                    </label>
                    <div className="mt-1 flex items-center gap-2">
                      <input type="text" readOnly value={mcpEndpointUrl} className={`${formInputClass} mt-0 font-mono text-xs`} />
                      <button
                        type="button"
                        onClick={() => copyToClipboard(mcpEndpointUrl, "url")}
                        className="secondary-button h-9 shrink-0 px-3 text-xs"
                      >
                        {copiedField === "url" ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                        {copiedField === "url" ? "Tersalin" : "Salin URL"}
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-medium uppercase tracking-wider text-zinc-400">
                        Aegis MCP Secret Key
                      </label>
                      <button
                        type="button"
                        onClick={generateMcpKey}
                        className="flex items-center gap-1 text-xs font-medium text-amber-300 hover:text-amber-200"
                      >
                        <RefreshCw className="h-3 w-3" /> Generate Key Baru
                      </button>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type={showMcpKey ? "text" : "password"}
                          value={mcpKey}
                          onChange={(e) => updateMcpSetting("apiKey", e.target.value)}
                          placeholder="Klik 'Generate Key Baru' untuk keamanan maksimal"
                          className={`${formInputClass} mt-0 font-mono text-xs pr-10`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowMcpKey(!showMcpKey)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
                        >
                          {showMcpKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(mcpKey, "key")}
                        disabled={!mcpKey}
                        className="secondary-button h-9 shrink-0 px-3 text-xs disabled:opacity-40"
                      >
                        {copiedField === "key" ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                        {copiedField === "key" ? "Tersalin" : "Salin Key"}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={testMcpConnection}
                      disabled={mcpTestState.loading}
                      className="primary-button text-xs"
                    >
                      {mcpTestState.loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                      Test MCP Connection
                    </button>
                    {mcpTestState.message ? (
                      <span
                        className={`text-xs ${mcpTestState.ok ? "text-emerald-300" : "text-rose-300"}`}
                      >
                        {mcpTestState.message}
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* 3-Client Switcher */}
                <div className="mt-7 rounded-xl border border-white/10 bg-black/25 p-4 sm:p-5">
                  <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
                    {(
                      [
                        { id: "claude", label: "Claude (Web & Desktop)" },
                        { id: "gemini", label: "Gemini (CLI & Antigravity)" },
                        { id: "chatgpt", label: "ChatGPT (MCP & Custom GPT)" },
                      ] as const
                    ).map((client) => (
                      <button
                        key={client.id}
                        type="button"
                        onClick={() => setMcpClient(client.id)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${mcpClient === client.id
                            ? "border border-amber-400/40 bg-amber-400/15 text-amber-100"
                            : "border border-white/10 bg-white/5 text-zinc-400 hover:text-white"
                          }`}
                      >
                        {client.label}
                      </button>
                    ))}
                  </div>

                  {mcpClient === "claude" ? (
                    <div className="mt-4 space-y-4 text-xs text-zinc-300">
                      <div>
                        <h4 className="font-semibold text-white">1. Claude Web (claude.ai)</h4>
                        <ol className="mt-2 list-decimal space-y-1.5 pl-5 leading-relaxed">
                          <li>Buka <strong>Settings → Connectors → Add custom connector</strong>.</li>
                          <li>Isi Name: <code>Aegis Portfolio</code> dan URL: salin <strong>Remote MCP Endpoint URL</strong> di atas.</li>
                          <li>
                            Pada Authentication Header isi Name: <code>Authorization</code> dan Value:{" "}
                            <code>Bearer {mcpKey || "<MCP_SECRET_KEY>"}</code>.
                          </li>
                        </ol>
                      </div>
                      <div>
                        <div className="flex items-center justify-between">
                          <h4 className="font-semibold text-white">2. Claude Desktop (<code>claude_desktop_config.json</code>)</h4>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(claudeDesktopConfig, "claudeJson")}
                            className="text-amber-300 hover:text-amber-200 flex items-center gap-1"
                          >
                            <Copy size={12} /> {copiedField === "claudeJson" ? "Tersalin!" : "Salin JSON"}
                          </button>
                        </div>
                        <pre className="mt-2 overflow-x-auto rounded-lg border border-white/10 bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300">
                          {claudeDesktopConfig}
                        </pre>
                      </div>
                    </div>
                  ) : null}

                  {mcpClient === "gemini" ? (
                    <div className="mt-4 space-y-4 text-xs text-zinc-300">
                      <div>
                        <div className="flex items-center justify-between">
                          <h4 className="font-semibold text-white">
                            1. Gemini CLI (<code>~/.gemini/settings.json</code>) &amp; Antigravity MCP Config
                          </h4>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(geminiCliConfig, "geminiJson")}
                            className="text-amber-300 hover:text-amber-200 flex items-center gap-1"
                          >
                            <Copy size={12} /> {copiedField === "geminiJson" ? "Tersalin!" : "Salin JSON"}
                          </button>
                        </div>
                        <p className="mt-1 text-zinc-400">
                          Gemini CLI &amp; Antigravity mendukung Streamable HTTP MCP langsung via field <code>httpUrl</code> + <code>headers</code>.
                        </p>
                        <pre className="mt-2 overflow-x-auto rounded-lg border border-white/10 bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300">
                          {geminiCliConfig}
                        </pre>
                      </div>
                      <div>
                        <h4 className="font-semibold text-white">2. Gemini Custom Gem / Function Calling (OpenAPI)</h4>
                        <p className="mt-1 text-zinc-400">
                          Gunakan URL OpenAPI Schema berikut jika Anda memakai Gemini Extensions / Google AI Studio Function Calling:
                        </p>
                        <div className="mt-2 flex items-center gap-2">
                          <input type="text" readOnly value={openApiSchemaUrl} className={`${formInputClass} mt-0 font-mono text-[11px]`} />
                          <button
                            type="button"
                            onClick={() => copyToClipboard(openApiSchemaUrl, "openapiGem")}
                            className="secondary-button h-9 shrink-0 px-3 text-xs"
                          >
                            <Copy size={13} /> {copiedField === "openapiGem" ? "Tersalin" : "Salin"}
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {mcpClient === "chatgpt" ? (
                    <div className="mt-4 space-y-4 text-xs text-zinc-300">
                      <div>
                        <h4 className="font-semibold text-white">1. ChatGPT Connectors / Developer Mode (Remote MCP)</h4>
                        <ol className="mt-2 list-decimal space-y-1.5 pl-5 leading-relaxed">
                          <li>Di ChatGPT buka <strong>Settings → Connectors → Create</strong> (mode Developer / Plus / Pro).</li>
                          <li>Masukkan MCP Server URL: salin <strong>Remote MCP Endpoint URL</strong> di atas (atau aktifkan opsi <em>Sertakan Secret Key di URL</em>).</li>
                          <li>Jika mendukung Bearer Auth, isi token dengan Aegis MCP Secret Key Anda.</li>
                        </ol>
                      </div>
                      <div>
                        <div className="flex items-center justify-between">
                          <h4 className="font-semibold text-white">2. ChatGPT Custom GPT Actions (OpenAPI 3.1 — Works Everywhere!)</h4>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(openApiSchemaUrl, "openapiUrl")}
                            className="text-amber-300 hover:text-amber-200 flex items-center gap-1"
                          >
                            <Copy size={12} /> {copiedField === "openapiUrl" ? "Tersalin!" : "Salin URL Schema"}
                          </button>
                        </div>
                        <p className="mt-1 text-zinc-400">
                          Cara paling stabil untuk ChatGPT: buat Custom GPT → <strong>Create new action → Import from URL</strong> → paste URL ini, lalu pilih Authentication: <strong>API Key → Bearer</strong> dengan MCP Secret Key Anda.
                        </p>
                        <div className="mt-2 flex items-center gap-2">
                          <input type="text" readOnly value={openApiSchemaUrl} className={`${formInputClass} mt-0 font-mono text-[11px]`} />
                          <a
                            href={openApiSchemaUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="secondary-button h-9 shrink-0 px-3 text-xs"
                          >
                            <ExternalLink size={13} /> Buka JSON
                          </a>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Available Tools Reference */}
                <div className="mt-5 rounded-lg border border-white/10 bg-black/20 p-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                    {AEGIS_MCP_TOOLS.length} Tools Tersedia untuk Claude, Gemini &amp; ChatGPT
                  </h4>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {AEGIS_MCP_TOOLS.map((tool) => (
                      <div key={tool.name} className="rounded border border-white/5 bg-white/[0.02] p-2.5">
                        <p className="font-mono text-[11px] font-semibold text-amber-200">{tool.name}</p>
                        <p className="mt-1 text-[11px] text-zinc-400 line-clamp-2">{tool.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </SectionCard>
            </div>
          ) : null}

          {activeTab === "share" ? <ShareManagerPage data={data} onChange={(next) => onChange(next)} /> : null}

          {activeTab === "account" ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <PasswordSettingsCard />
              {userId && userId !== "anonymous" ? <DeleteAccountCard userId={userId} /> : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SectionCard({
  icon,
  eyebrow,
  title,
  children,
}: {
  icon: React.ReactNode;
  eyebrow: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-300/20 bg-amber-400/10 text-amber-200">
          {icon}
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-500">{eyebrow}</p>
          <h3 className="font-semibold text-white">{title}</h3>
        </div>
      </div>
      {children}
    </Card>
  );
}

function ApiKeyCard({
  title,
  badge,
  signupUrl,
  value,
  defaultValue,
  validation,
  onChange,
  onValidate,
  onDefault,
}: {
  title: string;
  badge?: string;
  signupUrl?: string;
  value: string;
  defaultValue: string;
  validation: ValidationState;
  onChange: (value: string) => void;
  onValidate: () => void;
  onDefault: () => void;
}) {
  return (
    <SectionCard icon={<KeyRound size={18} />} title={title} eyebrow={badge || "Price provider"}>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto_auto] lg:items-end">
        <label className="text-sm text-zinc-400">
          API key
          <input
            value={value}
            onChange={(event) => onChange(event.target.value)}
            className={formInputClass}
            placeholder={defaultValue}
            spellCheck={false}
          />
        </label>
        <button className="secondary-button" onClick={onValidate} disabled={validation.loading}>
          Check API
        </button>
        <button className="secondary-button" onClick={onDefault}>
          <RefreshCw size={16} /> Default
        </button>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-md border border-white/10 bg-black/20 px-3 py-1.5 text-xs text-zinc-500">
            Default: {defaultValue}
          </div>
          {signupUrl ? (
            <a
              href={signupUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 hover:text-amber-200"
            >
              <ExternalLink size={12} /> Daftar / Kelola Key
            </a>
          ) : null}
        </div>
        <ValidationStatus state={validation} />
      </div>
    </SectionCard>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-black/20 px-4 py-3 text-sm">
      <span className="text-zinc-500">{label}</span>
      <span className="truncate font-medium text-white">{value || "-"}</span>
    </div>
  );
}

function ValidationStatus({ state }: { state: ValidationState }) {
  if (state.loading) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-zinc-400">
        <Loader2 size={12} className="animate-spin" /> Validating...
      </div>
    );
  }
  if (state.success === true) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-emerald-400">
        <CheckCircle2 size={12} /> {state.message}
      </div>
    );
  }
  if (state.success === false) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-rose-400">
        <AlertCircle size={12} /> {state.message}
      </div>
    );
  }
  return null;
}

function PasswordSettingsCard() {
  const currentUser = firebaseAuth.currentUser;
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ success?: boolean; message?: string } | null>(null);

  if (!currentUser) return null;

  const hasPasswordProvider = currentUser.providerData.some((provider) => provider.providerId === "password");

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    const user = firebaseAuth.currentUser;
    if (!user) {
      setStatus({ success: false, message: "Pengguna tidak terautentikasi." });
      return;
    }

    if (newPassword.length < 6) {
      setStatus({ success: false, message: "Password harus minimal 6 karakter." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setStatus({ success: false, message: "Password konfirmasi tidak cocok." });
      return;
    }

    setLoading(true);
    setStatus(null);

    try {
      if (hasPasswordProvider) {
        await updatePassword(user, newPassword);
        setStatus({ success: true, message: "Kata sandi Anda berhasil diperbarui!" });
      } else {
        if (!user.email) {
          throw new Error("Email tidak ditemukan pada akun Anda.");
        }
        const credential = EmailAuthProvider.credential(user.email, newPassword);
        await linkWithCredential(user, credential);
        setStatus({
          success: true,
          message: "Kata sandi berhasil dibuat! Anda sekarang bisa login dengan email dan password ini.",
        });
      }
      setNewPassword("");
      setConfirmPassword("");
    } catch (error: unknown) {
      console.error(error);
      let msg = "Gagal memperbarui kata sandi.";
      if (error instanceof Error) {
        const code = (error as { code?: string }).code;
        if (code === "auth/requires-recent-login") {
          msg = "Untuk keamanan, silakan logout dan login kembali sebelum mengatur atau mengubah kata sandi.";
        } else if (code === "auth/weak-password") {
          msg = "Kata sandi terlalu lemah. Gunakan minimal 6 karakter.";
        } else if (code === "auth/provider-already-linked") {
          msg = "Akun email ini sudah terhubung dengan kata sandi.";
        } else {
          msg = error.message;
        }
      }
      setStatus({ success: false, message: msg });
    } finally {
      setLoading(false);
    }
  }

  return (
    <SectionCard icon={<KeyRound size={18} />} title="Kata Sandi" eyebrow="Keamanan">
      <p className="mb-4 text-xs text-zinc-500 leading-relaxed">
        {hasPasswordProvider
          ? "Ubah kata sandi akun Aegis Anda. Gunakan kata sandi yang aman dan sulit ditebak."
          : "Akun Anda saat ini hanya terhubung dengan Google. Buat kata sandi baru agar Anda dapat masuk menggunakan alamat email dan kata sandi."}
      </p>

      <form onSubmit={handlePasswordSubmit} className="space-y-4">
        <div>
          <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block mb-1.5">
            Kata Sandi Baru
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-zinc-500 pointer-events-none">
              <Lock size={16} />
            </span>
            <input
              type={showPassword ? "text" : "password"}
              required
              placeholder="Minimal 6 karakter"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={formInputClass + " pl-10 pr-10"}
              disabled={loading}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
              disabled={loading}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block mb-1.5">
            Konfirmasi Kata Sandi Baru
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-zinc-500 pointer-events-none">
              <Lock size={16} />
            </span>
            <input
              type={showPassword ? "text" : "password"}
              required
              placeholder="Ulangi kata sandi baru"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={formInputClass + " pl-10 pr-4"}
              disabled={loading}
            />
          </div>
        </div>

        <button type="submit" className="primary-button w-full cursor-pointer" disabled={loading}>
          {loading ? (
            <span className="flex items-center gap-1.5 justify-center">
              <Loader2 size={16} className="animate-spin" /> Memproses...
            </span>
          ) : hasPasswordProvider ? (
            "Ubah Kata Sandi"
          ) : (
            "Buat Kata Sandi Baru"
          )}
        </button>

        {status && (
          <div
            className={`mt-3 rounded-md border p-3 text-xs flex items-start gap-2 ${status.success
                ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                : "border-rose-400/25 bg-rose-400/10 text-rose-100"
              }`}
          >
            {status.success ? (
              <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
            ) : (
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
            )}
            <span>{status.message}</span>
          </div>
        )}
      </form>
    </SectionCard>
  );
}

function DeleteAccountCard({ userId }: { userId: string }) {
  const [confirmText, setConfirmText] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ success?: boolean; message?: string } | null>(null);
  const CONFIRM_PHRASE = "HAPUS AKUN";

  async function handleDelete(e: React.FormEvent) {
    e.preventDefault();
    if (confirmText !== CONFIRM_PHRASE) {
      setStatus({ success: false, message: `Ketik "${CONFIRM_PHRASE}" untuk mengkonfirmasi penghapusan.` });
      return;
    }

    setLoading(true);
    setStatus(null);

    try {
      await deleteAllUserData(userId);
      clearLocalStorageForUser(userId);
      setStatus({ success: true, message: "Seluruh data berhasil dihapus. Anda akan logout..." });
      setTimeout(() => {
        signOut(firebaseAuth);
      }, 1500);
    } catch (error) {
      console.error("Delete account failed:", error);
      setStatus({
        success: false,
        message: error instanceof Error ? error.message : "Gagal menghapus data akun.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="border-rose-500/20 p-5">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-400/20 bg-rose-400/10 text-rose-300">
          <Trash2 size={18} />
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-rose-400">Danger zone</p>
          <h3 className="font-semibold text-white">Hapus Akun</h3>
        </div>
      </div>

      <p className="mb-4 text-xs text-zinc-500 leading-relaxed">
        Tindakan ini akan menghapus <span className="text-rose-300 font-medium">seluruh data</span> Anda dari Aegis
        secara permanen, termasuk holdings, snapshots, master data, cashflow, dan semua konfigurasi. Data yang sudah
        dihapus tidak dapat dikembalikan.
      </p>

      <form onSubmit={handleDelete} className="space-y-4">
        <div>
          <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block mb-1.5">
            Ketik <span className="text-rose-300 font-bold">{CONFIRM_PHRASE}</span> untuk konfirmasi
          </label>
          <input
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            className={formInputClass + " border-rose-500/20 focus:border-rose-500/40"}
            placeholder={CONFIRM_PHRASE}
            disabled={loading}
            spellCheck={false}
            autoComplete="off"
          />
        </div>

        <button
          type="submit"
          className="w-full cursor-pointer rounded-md border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm font-semibold text-rose-300 transition hover:bg-rose-500/20 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={loading || confirmText !== CONFIRM_PHRASE}
        >
          {loading ? (
            <span className="flex items-center gap-1.5 justify-center">
              <Loader2 size={16} className="animate-spin" /> Menghapus data...
            </span>
          ) : (
            "Hapus Seluruh Data & Logout"
          )}
        </button>

        {status && (
          <div
            className={`mt-3 rounded-md border p-3 text-xs flex items-start gap-2 ${status.success
                ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                : "border-rose-400/25 bg-rose-400/10 text-rose-100"
              }`}
          >
            {status.success ? (
              <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
            ) : (
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
            )}
            <span>{status.message}</span>
          </div>
        )}
      </form>
    </Card>
  );
}
