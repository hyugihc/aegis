"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  Newspaper,
  RefreshCw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { formInputClass, formSelectClass } from "@/components/aegis/constants";
import type { CategoryRowMetric } from "@/components/aegis/dss/D3Charts";
import { AI_PROVIDERS, isAiProviderId } from "@/lib/ai-models";
import { firebaseAuth } from "@/lib/firebase";
import {
  DEFAULT_DSS_NEWS_SETTINGS,
  getHoldingLabels,
  normalizeDssNewsSettings,
  type DssNewsRegion,
  type PortfolioData,
} from "@/lib/portfolio";

type NewsProviderId = "finnhub" | "alphaVantage" | "marketaux" | "gnews";
type NewsKeyField = "finnhubApiKey" | "alphaVantageApiKey" | "marketauxApiKey" | "gnewsApiKey";

const NEWS_PROVIDER_CARDS: Array<{
  id: NewsProviderId;
  field: NewsKeyField;
  name: string;
  quotaBadge: string;
  desc: string;
  signupUrl: string;
}> = [
  {
    id: "finnhub",
    field: "finnhubApiKey",
    name: "Finnhub Market & Crypto News",
    quotaBadge: "Gratis 60 req/menit",
    desc: "Berita pasar saham global, makro, & kripto real-time.",
    signupUrl: "https://finnhub.io/register",
  },
  {
    id: "alphaVantage",
    field: "alphaVantageApiKey",
    name: "Alpha Vantage News & Sentiment",
    quotaBadge: "Gratis 25 req/hari",
    desc: "Dilengkapi skor sentimen AI bawaan per ticker & kripto.",
    signupUrl: "https://www.alphavantage.co/support/#api-key",
  },
  {
    id: "marketaux",
    field: "marketauxApiKey",
    name: "Marketaux Financial News",
    quotaBadge: "Gratis 100 req/hari",
    desc: "Berita terkurasi berbasis entitas & ticker saham global.",
    signupUrl: "https://www.marketaux.com/register",
  },
  {
    id: "gnews",
    field: "gnewsApiKey",
    name: "GNews Global & Indonesia",
    quotaBadge: "Gratis 100 req/hari",
    desc: "Mendukung pencarian berita bisnis berbahasa Indonesia & Inggris.",
    signupUrl: "https://gnews.io/",
  },
];

export function DssConfigPanel({
  data,
  rows,
  onChangePortfolio,
  onAutoNormalizeTargets,
  onNewsConfigSaved,
  isLight,
}: {
  data: PortfolioData;
  rows: CategoryRowMetric[];
  onChangePortfolio: (next: PortfolioData) => void;
  onAutoNormalizeTargets: () => void;
  onNewsConfigSaved?: () => void;
  isLight: boolean;
}) {
  const newsSettings = normalizeDssNewsSettings(data.settings.dss?.news);
  const [topicsInput, setTopicsInput] = useState(newsSettings.customTopics.join(", "));
  const [vaultStatus, setVaultStatus] = useState<{
    authenticated: boolean;
    configured: Record<NewsProviderId, boolean>;
    hints: Record<NewsProviderId, string>;
  }>({
    authenticated: false,
    configured: { finnhub: false, alphaVantage: false, marketaux: false, gnews: false },
    hints: { finnhub: "", alphaVantage: "", marketaux: "", gnews: "" },
  });
  const [draftKeys, setDraftKeys] = useState<Record<NewsKeyField, string>>({
    finnhubApiKey: "",
    alphaVantageApiKey: "",
    marketauxApiKey: "",
    gnewsApiKey: "",
  });
  const [savingVault, setSavingVault] = useState(false);
  const [vaultMsg, setVaultMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testResults, setTestResults] = useState<
    Record<NewsProviderId, { loading: boolean; ok?: boolean; message?: string }>
  >({
    finnhub: { loading: false },
    alphaVantage: { loading: false },
    marketaux: { loading: false },
    gnews: { loading: false },
  });

  useEffect(() => {
    let cancelled = false;
    async function loadVaultStatus() {
      try {
        const token = await firebaseAuth.currentUser?.getIdToken().catch(() => null);
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch("/api/dss/news/credentials", { headers });
        const json = await res.json();
        if (!cancelled && json) {
          setVaultStatus({
            authenticated: Boolean(json.authenticated),
            configured: json.configured ?? { finnhub: false, alphaVantage: false, marketaux: false, gnews: false },
            hints: json.hints ?? { finnhub: "", alphaVantage: "", marketaux: "", gnews: "" },
          });
        }
      } catch {
        // Ignore initial load error
      }
    }
    void loadVaultStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  const targetTotal = rows.reduce((sum, r) => sum + r.target, 0);
  const isBalanced = Math.abs(targetTotal - 100) < 0.05;

  function updateDssSetting(kind: "targetAllocations" | "rebalanceThresholds", name: string, value: number) {
    onChangePortfolio({
      ...data,
      settings: {
        ...data.settings,
        dss: {
          ...data.settings.dss,
          [kind]: {
            ...data.settings.dss[kind],
            [name]: value,
          },
        },
      },
    });
  }

  function updateNewsSettings(patch: Partial<ReturnType<typeof DEFAULT_DSS_NEWS_SETTINGS>>) {
    const next = normalizeDssNewsSettings({ ...newsSettings, ...patch });
    onChangePortfolio({
      ...data,
      settings: {
        ...data.settings,
        dss: {
          ...data.settings.dss,
          news: next,
        },
      },
    });
  }

  async function saveVaultCredentials(clearKeys: NewsKeyField[] = []) {
    setSavingVault(true);
    setVaultMsg(null);
    try {
      const token = await firebaseAuth.currentUser?.getIdToken();
      if (!token) {
        throw new Error("Login diperlukan untuk menyimpan kredensial terenkripsi di server.");
      }

      const res = await fetch("/api/dss/news/credentials", {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          action: "save",
          credentials: draftKeys,
          clearKeys,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Gagal menyimpan kredensial News API.");
      }

      setVaultStatus((prev) => ({
        ...prev,
        authenticated: true,
        configured: json.configured ?? prev.configured,
        hints: json.hints ?? prev.hints,
      }));
      setDraftKeys({
        finnhubApiKey: "",
        alphaVantageApiKey: "",
        marketauxApiKey: "",
        gnewsApiKey: "",
      });
      setVaultMsg({ ok: true, text: "API key News berhasil dienkripsi & disimpan di server." });
      onNewsConfigSaved?.();
    } catch (err) {
      setVaultMsg({
        ok: false,
        text: err instanceof Error ? err.message : "Gagal menyimpan News API key.",
      });
    } finally {
      setSavingVault(false);
    }
  }

  async function testNewsKey(provider: NewsProviderId, field: NewsKeyField) {
    setTestResults((prev) => ({ ...prev, [provider]: { loading: true } }));
    try {
      const token = await firebaseAuth.currentUser?.getIdToken();
      if (!token) {
        throw new Error("Login diperlukan untuk menguji kredensial server.");
      }
      const res = await fetch("/api/dss/news/credentials", {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          action: "test",
          provider,
          apiKey: draftKeys[field],
        }),
      });
      const json = await res.json();
      setTestResults((prev) => ({
        ...prev,
        [provider]: {
          loading: false,
          ok: Boolean(json.ok),
          message: json.message ?? "Selesai",
        },
      }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [provider]: {
          loading: false,
          ok: false,
          message: err instanceof Error ? err.message : "Gagal menguji API.",
        },
      }));
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
      className="space-y-6"
    >
      {/* AI Analyst Engine Shortcut -> /settings?tab=ai */}
      <Card className="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
              <Brain size={14} /> AI Analyst Engine
            </div>
            <h3 className={`mt-1 font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
              Model &amp; Kredensial AI Quant Lab
            </h3>
            <p className={`mt-1 text-xs ${isLight ? "text-stone-600" : "text-zinc-400"}`}>
              Provider aktif:{" "}
              <strong className={isLight ? "text-stone-900" : "text-white"}>
                {isAiProviderId(data.settings.ai.provider)
                  ? AI_PROVIDERS[data.settings.ai.provider].name
                  : "Disabled"}
              </strong>{" "}
              · Model:{" "}
              <span className="font-mono text-amber-400">{data.settings.ai.model || "-"}</span>
            </p>
          </div>
          <Link
            href="/settings?tab=ai"
            className="primary-button inline-flex shrink-0 items-center gap-1.5 text-xs"
          >
            Ubah Model &amp; API Key <ArrowRight size={14} />
          </Link>
        </div>
      </Card>

      {/* Section A: Portfolio Rebalancing & Risk Config */}
      <Card className="p-5">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
              <SlidersHorizontal size={14} /> Target Allocation &amp; Risk Thresholds
            </div>
            <p className={`mt-1 text-xs ${isLight ? "text-stone-600" : "text-zinc-400"}`}>
              Atur dimensi rebalancing, bobot target, batas toleransi drift, dan ambang peringatan risiko tinggi.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                isBalanced
                  ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-400/35 bg-amber-400/10 text-amber-200"
              }`}
            >
              Total Target: {targetTotal.toFixed(2)}%
            </span>
            {!isBalanced ? (
              <button type="button" onClick={onAutoNormalizeTargets} className="primary-button py-1.5 px-3 text-xs">
                Auto-Normalize 100%
              </button>
            ) : null}
          </div>
        </div>

        <div className="mb-5 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <label className={`text-xs font-medium ${isLight ? "text-stone-700" : "text-zinc-300"}`}>
              Dimensi Rebalancing
              <select
                value={data.settings.dss?.rebalanceDimension || "accountCategories"}
                onChange={(event) => {
                  onChangePortfolio({
                    ...data,
                    settings: {
                      ...data.settings,
                      dss: {
                        ...data.settings.dss,
                        rebalanceDimension: event.target.value,
                        targetAllocations: {},
                        rebalanceThresholds: {},
                      },
                    },
                  });
                }}
                className={formSelectClass}
              >
                {getHoldingLabels(data.settings).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <div className="flex items-center justify-between text-xs">
              <span className={isLight ? "text-stone-700" : "text-zinc-300"}>
                Batas Peringatan Aset Risiko Tinggi
              </span>
              <span className="font-mono font-semibold text-amber-400">
                {data.settings.dss.riskWarningThreshold}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={90}
              step={5}
              value={data.settings.dss.riskWarningThreshold}
              onChange={(e) =>
                onChangePortfolio({
                  ...data,
                  settings: {
                    ...data.settings,
                    dss: {
                      ...data.settings.dss,
                      riskWarningThreshold: Number(e.target.value),
                    },
                  },
                })
              }
              className="mt-4 w-full accent-amber-500 cursor-pointer"
            />
          </div>
        </div>

        {!isBalanced ? (
          <div className="mb-5 flex gap-3 rounded-xl border border-amber-400/25 bg-amber-400/10 p-3.5 text-xs text-amber-100">
            <AlertTriangle className="mt-0.5 shrink-0 text-amber-300" size={16} />
            <p>
              Total target alokasi harus 100% (saat ini {targetTotal.toFixed(2)}%). Gunakan Auto-Normalize atau sesuaikan angka tiap kategori.
            </p>
          </div>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2">
          {rows.map((row) => (
            <div
              key={row.name}
              className={`rounded-xl border p-4 ${
                isLight ? "border-amber-900/15 bg-white/75" : "border-white/10 bg-black/25"
              }`}
            >
              <div className="flex items-center justify-between">
                <p className={`font-medium flex items-center gap-2 ${isLight ? "text-stone-900" : "text-white"}`}>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: row.color }} />
                  {row.name}
                </p>
                <span className="text-xs text-zinc-400">Current: {row.current.toFixed(1)}%</span>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-zinc-400">
                  Target %
                  <input
                    className={formInputClass}
                    type="number"
                    value={row.target}
                    onChange={(event) => updateDssSetting("targetAllocations", row.name, Number(event.target.value))}
                  />
                </label>
                <label className="text-xs text-zinc-400">
                  Threshold %
                  <input
                    className={formInputClass}
                    type="number"
                    value={row.threshold}
                    onChange={(event) => updateDssSetting("rebalanceThresholds", row.name, Number(event.target.value))}
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 inline-flex items-center gap-2 text-xs text-emerald-400">
          <Save size={14} /> Target &amp; Threshold tersimpan otomatis ke profil Anda.
        </div>
      </Card>

      {/* Section B: Market Pulse & Server-Encrypted News API Vault */}
      <Card className="p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
              <Newspaper size={14} /> Market Pulse &amp; Server News API Vault
            </div>
            <h3 className={`mt-1 font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
              Sumber Berita RSS Gratis + Kredensial News API Terenkripsi di Server
            </h3>
            <p className={`mt-1 text-xs ${isLight ? "text-stone-600" : "text-zinc-400"}`}>
              RSS Global &amp; Indonesia aktif gratis tanpa API key dengan cache server (15–60 menit). API key opsional di bawah disimpan terenkripsi AES-256-GCM di server dan tidak pernah diekspos ke browser.
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
            <ShieldCheck size={13} /> Server Vault Active
          </span>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <label className="text-xs text-zinc-400">
            Cakupan Berita
            <select
              value={newsSettings.region}
              onChange={(e) => updateNewsSettings({ region: e.target.value as DssNewsRegion })}
              className={formSelectClass}
            >
              <option value="all">Semua (Global + Indonesia)</option>
              <option value="global">Global (EN)</option>
              <option value="id">Indonesia (ID)</option>
            </select>
          </label>

          <label className="text-xs text-zinc-400">
            Durasi Server Cache (ISR / TTL)
            <select
              value={newsSettings.cacheTtlMinutes}
              onChange={(e) =>
                updateNewsSettings({ cacheTtlMinutes: Number(e.target.value) as 15 | 30 | 60 })
              }
              className={formSelectClass}
            >
              <option value={15}>15 Menit (Default)</option>
              <option value={30}>30 Menit (Hemat Kuota API)</option>
              <option value={60}>60 Menit (Super Hemat)</option>
            </select>
          </label>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-xs text-zinc-300 cursor-pointer">
            <span>
              <span className="block font-semibold text-white">Built-in Free RSS Feeds</span>
              <span className="mt-0.5 block text-[11px] text-zinc-500">Yahoo, CNBC, CNBC ID, Google News</span>
            </span>
            <input
              type="checkbox"
              checked={newsSettings.enableRss}
              onChange={(e) => updateNewsSettings({ enableRss: e.target.checked })}
              className="h-4 w-4 accent-amber-500"
            />
          </label>
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="flex-1 text-xs text-zinc-400">
            Topik Tambahan / Watchlist (pisahkan dengan koma)
            <input
              value={topicsInput}
              onChange={(e) => setTopicsInput(e.target.value)}
              onBlur={() =>
                updateNewsSettings({
                  customTopics: topicsInput
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              placeholder="Contoh: Federal Reserve, Bank Indonesia, SBN, AI Chips"
              className={formInputClass}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              updateNewsSettings({
                customTopics: topicsInput
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              });
              onNewsConfigSaved?.();
            }}
            className="secondary-button h-10 shrink-0 text-xs"
          >
            Terapkan Topik
          </button>
        </div>

        {/* Free-Tier Optional News APIs */}
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {NEWS_PROVIDER_CARDS.map((card) => {
            const isEnabled = newsSettings.enabledProviders[card.id];
            const isConfigured = vaultStatus.configured[card.id];
            const hint = vaultStatus.hints[card.id];
            const testState = testResults[card.id];

            return (
              <div
                key={card.id}
                className={`rounded-xl border p-4 ${
                  isLight ? "border-amber-900/15 bg-white/75" : "border-white/10 bg-black/25"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-sm font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
                        {card.name}
                      </span>
                      <span className="rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        {card.quotaBadge}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-400">{card.desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={isEnabled}
                    onChange={(e) =>
                      updateNewsSettings({
                        enabledProviders: {
                          ...newsSettings.enabledProviders,
                          [card.id]: e.target.checked,
                        },
                      })
                    }
                    className="mt-1 h-4 w-4 accent-amber-500 cursor-pointer"
                    title={`Aktifkan ${card.name}`}
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className={isConfigured ? "text-emerald-400 font-medium" : "text-zinc-500"}>
                    {isConfigured ? `Tersimpan di Server Vault (${hint})` : "Belum ada key tersimpan"}
                  </span>
                  <a
                    href={card.signupUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200"
                  >
                    Daftar Gratis <ExternalLink size={10} />
                  </a>
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="password"
                    value={draftKeys[card.field]}
                    onChange={(e) =>
                      setDraftKeys((prev) => ({ ...prev, [card.field]: e.target.value }))
                    }
                    placeholder={isConfigured ? "Isi untuk mengganti key tersimpan..." : "Masukkan API key gratis..."}
                    className={`${formInputClass} mt-0 font-mono text-xs`}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    onClick={() => testNewsKey(card.id, card.field)}
                    disabled={testState.loading || (!draftKeys[card.field] && !isConfigured)}
                    className="secondary-button h-9 shrink-0 px-3 text-xs"
                  >
                    {testState.loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                    Test
                  </button>
                  {isConfigured ? (
                    <button
                      type="button"
                      onClick={() => saveVaultCredentials([card.field])}
                      disabled={savingVault}
                      className="icon-button h-9 w-9 shrink-0 text-rose-300 hover:text-rose-200"
                      title="Hapus key dari Server Vault"
                    >
                      <Trash2 size={14} />
                    </button>
                  ) : null}
                </div>

                {testState.message ? (
                  <p className={`mt-2 text-[11px] ${testState.ok ? "text-emerald-400" : "text-rose-400"}`}>
                    {testState.message}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => saveVaultCredentials()}
              disabled={savingVault}
              className="primary-button text-xs"
            >
              {savingVault ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
              {savingVault ? "Mengenkripsi & Menyimpan..." : "Simpan API Keys ke Server Vault"}
            </button>
            {vaultMsg ? (
              <span
                className={`inline-flex items-center gap-1.5 text-xs ${
                  vaultMsg.ok ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {vaultMsg.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                {vaultMsg.text}
              </span>
            ) : null}
          </div>
          {!vaultStatus.authenticated ? (
            <span className="text-[11px] text-amber-300/80">
              Login untuk menyimpan API key secara aman ke server vault Anda.
            </span>
          ) : null}
        </div>
      </Card>
    </motion.div>
  );
}
