"use client";

import { SetStateAction, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Database,
  Loader2,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { shouldShowSymbol } from "@/components/aegis/client-utils";
import {
  type Holding,
  type MasterItem,
  type MasterKey,
  type PortfolioData,
  type PriceSourceType,
  getHoldingLabels,
  holdingFieldByMasterKey,
} from "@/lib/portfolio";
import { usePortfolioContext } from "@/context/portfolio-context";
import { savePortfolioToFirestore } from "@/lib/firestore-portfolio";

type AssetFilter = "all" | "crypto" | "stock" | "fiat" | "metal" | "manual";

function renameDssSettingKey(values: Record<string, number>, previousName: string, nextName: string) {
  if (!(previousName in values) || previousName === nextName) return values;
  const { [previousName]: previousValue, ...rest } = values;
  return {
    ...rest,
    [nextName]: nextName in rest ? rest[nextName] : previousValue,
  };
}

function propagateMasterRename(
  data: PortfolioData,
  key: MasterKey,
  previousName: string,
  nextName: string,
): PortfolioData {
  if (!previousName || previousName === nextName) return data;
  const holdingField = holdingFieldByMasterKey[key] || key;
  if (!holdingField) return data;

  const nextData: PortfolioData = {
    ...data,
    holdings: data.holdings.map((holding) =>
      (holding as Record<string, unknown>)[holdingField] === previousName
        ? { ...holding, [holdingField]: nextName }
        : holding,
    ),
  };

  const rebalanceDimension = data.settings.dss?.rebalanceDimension || "accountCategories";
  if (key !== rebalanceDimension) return nextData;

  return {
    ...nextData,
    settings: {
      ...nextData.settings,
      dss: {
        ...nextData.settings.dss,
        targetAllocations: renameDssSettingKey(nextData.settings.dss.targetAllocations, previousName, nextName),
        rebalanceThresholds: renameDssSettingKey(nextData.settings.dss.rebalanceThresholds, previousName, nextName),
      },
    },
  };
}

const sourceBadgeLabel: Record<string, string> = {
  auto: "Auto",
  fiat_fx: "Fiat FX (Gratis)",
  manual: "Manual",
  coingecko: "CoinGecko",
  coinmarketcap: "CoinMarketCap",
  binance_public: "Binance Public",
  yahoo_finance: "Yahoo Finance",
  twelve_data: "Twelve Data",
  alpha_vantage: "Alpha Vantage",
  finnhub: "Finnhub",
  metals_dev: "Metals.dev",
};

const tickerPresetsBySource: Record<string, Array<{ label: string; value: string }>> = {
  fiat_fx: [
    { label: "USD", value: "USD" },
    { label: "IDR", value: "IDR" },
    { label: "SGD", value: "SGD" },
    { label: "EUR", value: "EUR" },
    { label: "JPY", value: "JPY" },
    { label: "GBP", value: "GBP" },
    { label: "AUD", value: "AUD" },
  ],
  coingecko: [
    { label: "bitcoin", value: "bitcoin" },
    { label: "ethereum", value: "ethereum" },
    { label: "solana", value: "solana" },
    { label: "pax-gold", value: "pax-gold" },
    { label: "tether", value: "tether" },
  ],
  binance_public: [
    { label: "BTC", value: "BTC" },
    { label: "ETH", value: "ETH" },
    { label: "SOL", value: "SOL" },
    { label: "PAXG", value: "PAXG" },
  ],
  yahoo_finance: [
    { label: "VWRA.L", value: "VWRA.L" },
    { label: "VOO", value: "VOO" },
    { label: "BBCA.JK", value: "BBCA.JK" },
    { label: "GC=F (Gold)", value: "GC=F" },
  ],
  metals_dev: [
    { label: "gold", value: "gold" },
    { label: "silver", value: "silver" },
    { label: "platinum", value: "platinum" },
  ],
};

function isGoldOrMetalAsset(item: MasterItem): boolean {
  if (item.priceSource === "metals_dev") return true;
  const text = `${item.name} ${item.symbol ?? ""} ${item.priceTicker ?? ""}`.toLowerCase();
  return /\b(paxg|pax-gold|paxgold|xaut|tether-gold|xau|gold|emas|antam|silver|platinum)\b/.test(text);
}

function classifyAssetFilter(item: MasterItem): AssetFilter {
  const src = item.priceSource ?? "auto";
  const text = `${item.name} ${item.symbol ?? ""} ${item.type ?? ""}`.toLowerCase();
  if (src === "manual") return "manual";
  if (src === "fiat_fx" || /\b(usd|usdollar|dollar|idr|rupiah|sgd|eur|gbp|jpy|cash|currency)\b/.test(text)) return "fiat";
  if (src === "metals_dev" || /\b(gold|emas|silver|platinum|paxg|xaut|antam)\b/.test(text)) return "metal";
  if (src === "coingecko" || src === "coinmarketcap" || src === "binance_public" || /\b(crypto|btc|eth|sol|usdt|usdc)\b/.test(text)) return "crypto";
  if (src === "yahoo_finance" || src === "finnhub" || src === "alpha_vantage" || src === "twelve_data" || /\b(stock|etf|saham|reksadana|vwra|voo)\b/.test(text)) return "stock";
  return "all";
}

function suggestAutoFixForAsset(item: MasterItem): Partial<MasterItem> | null {
  const raw = `${item.name} ${item.symbol ?? ""}`.toUpperCase();
  const clean = raw.replace(/[^A-Z0-9]/g, "");

  if (/\b(USDOLLAR|USDDOLLAR|USD|DOLLAR|DOLAR)\b/.test(clean) || item.name.toLowerCase().includes("usd dollar")) {
    return { symbol: "USD", type: item.type || "currency", priceSource: "fiat_fx", priceTicker: "USD" };
  }
  if (/\b(IDR|RUPIAH)\b/.test(clean)) {
    return { symbol: "IDR", type: item.type || "currency", priceSource: "fiat_fx", priceTicker: "IDR" };
  }
  if (/\b(SGD|SINGAPOREDOLLAR)\b/.test(clean)) {
    return { symbol: "SGD", type: item.type || "currency", priceSource: "fiat_fx", priceTicker: "SGD" };
  }
  if (/\b(EUR|EURO)\b/.test(clean)) {
    return { symbol: "EUR", type: item.type || "currency", priceSource: "fiat_fx", priceTicker: "EUR" };
  }
  if (/\b(BTC|BITCOIN)\b/.test(clean)) {
    return { symbol: "BTC", type: item.type || "crypto", priceSource: "coingecko", priceTicker: "bitcoin" };
  }
  if (/\b(ETH|ETHEREUM)\b/.test(clean)) {
    return { symbol: "ETH", type: item.type || "crypto", priceSource: "coingecko", priceTicker: "ethereum" };
  }
  if (/\b(PAXG|PAXGOLD)\b/.test(clean)) {
    return { symbol: "PAXG", type: item.type || "commodity", priceSource: "coingecko", priceTicker: "pax-gold" };
  }
  if (/\bVWRA\b/.test(clean)) {
    return { symbol: "VWRA", type: item.type || "etf", priceSource: "yahoo_finance", priceTicker: "VWRA.L" };
  }
  if (/\bVOO\b/.test(clean)) {
    return { symbol: "VOO", type: item.type || "etf", priceSource: "yahoo_finance", priceTicker: "VOO" };
  }
  if (/\bGLD\b/.test(clean)) {
    return { symbol: "GLD", type: item.type || "commodity", priceSource: "yahoo_finance", priceTicker: "GLD" };
  }
  return null;
}

export function MasterDataPage({
  data,
  onChange,
  onOpenMcpTab,
}: {
  data: PortfolioData;
  onChange: (next: SetStateAction<PortfolioData>) => void;
  onOpenMcpTab?: () => void;
}) {
  const { user } = usePortfolioContext();
  const [isSaving, setIsSaving] = useState(false);
  const [active, setActive] = useState<string>("assets");
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expandedAssetId, setExpandedAssetId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [assetFilter, setAssetFilter] = useState<AssetFilter>("all");
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [renamingCategoryId, setRenamingCategoryId] = useState<string | null>(null);
  const [renamingCategoryValue, setRenamingCategoryValue] = useState("");
  const [confirmDeleteCategoryId, setConfirmDeleteCategoryId] = useState<string | null>(null);
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<string | null>(null);

  const [testingId, setTestingId] = useState<string | null>(null);
  const [testingAll, setTestingAll] = useState(false);
  const [autoFixNotice, setAutoFixNotice] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [testResult, setTestResult] = useState<Record<string, { success: boolean; message: string }>>({});

  const items = useMemo(() => data.masters[active] || [], [data.masters, active]);
  const cleanName = name.trim();
  const nameExists = items.some((item) => item.name.toLowerCase() === cleanName.toLowerCase());

  const holdingLabels = getHoldingLabels(data.settings);
  const activeCategories = [
    { id: "assets", label: "Assets" },
    { id: "platforms", label: "Platforms" },
    ...holdingLabels.map((l) => ({ id: l.id, label: l.name })),
  ];
  const activeCategoryLabel = activeCategories.find((cat) => cat.id === active)?.label || active;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (active === "assets" && assetFilter !== "all") {
        if (classifyAssetFilter(item) !== assetFilter) return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.symbol ?? "").toLowerCase().includes(q) ||
        (item.priceTicker ?? "").toLowerCase().includes(q) ||
        (item.type ?? "").toLowerCase().includes(q)
      );
    });
  }, [active, assetFilter, items, searchQuery]);

  async function renameCategory(categoryId: string, nextName: string) {
    const labels = getHoldingLabels(data.settings);
    const labelItem = labels.find((l) => l.id === categoryId);
    const previousName = labelItem?.name || "";

    const nextData = propagateMasterRename(data, categoryId as MasterKey, previousName, nextName);
    const nextLabels = labels.map((l) => (l.id === categoryId ? { ...l, name: nextName } : l));

    const updated: PortfolioData = {
      ...nextData,
      settings: {
        ...nextData.settings,
        holdingLabels: nextLabels,
      },
    };

    onChange(updated);
    setRenamingCategoryId(null);

    if (user && user.uid) {
      setIsSaving(true);
      try {
        await savePortfolioToFirestore(user.uid, updated);
      } catch (err) {
        console.error("Failed to save renamed category to Firebase:", err);
      } finally {
        setIsSaving(false);
      }
    }
  }

  async function deleteCategory(categoryId: string) {
    const labels = getHoldingLabels(data.settings);
    const nextLabels = labels.filter((l) => l.id !== categoryId);

    const holdingField = holdingFieldByMasterKey[categoryId] || categoryId;
    const nextHoldings = data.holdings.map((holding) => {
      const copy = { ...(holding as Record<string, unknown>) };
      delete copy[holdingField];
      return copy as unknown as Holding;
    });

    const nextMasters = { ...data.masters };
    delete nextMasters[categoryId];

    const nextDss = { ...data.settings.dss };
    if (nextDss.rebalanceDimension === categoryId) {
      nextDss.rebalanceDimension = "accountCategories";
    }

    const updated: PortfolioData = {
      ...data,
      holdings: nextHoldings,
      masters: nextMasters,
      settings: {
        ...data.settings,
        dss: nextDss,
        holdingLabels: nextLabels,
      },
    };

    onChange(updated);
    setConfirmDeleteCategoryId(null);
    if (active === categoryId) {
      setActive("assets");
    }

    if (user && user.uid) {
      setIsSaving(true);
      try {
        await savePortfolioToFirestore(user.uid, updated);
      } catch (err) {
        console.error("Failed to save deleted category to Firebase:", err);
      } finally {
        setIsSaving(false);
      }
    }
  }

  async function addCategory(categoryName: string) {
    const slugId = categoryName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "custom";
    const uniqueId = `${slugId}-${Math.random().toString(36).substring(2, 7)}`;

    const labels = getHoldingLabels(data.settings);
    const nextLabels = [...labels, { id: uniqueId, name: categoryName }];

    const updated: PortfolioData = {
      ...data,
      masters: {
        ...data.masters,
        [uniqueId]: [],
      },
      settings: {
        ...data.settings,
        holdingLabels: nextLabels,
      },
    };

    onChange(updated);
    setActive(uniqueId);
    setAddingCategory(false);
    setNewCategoryName("");

    if (user && user.uid) {
      setIsSaving(true);
      try {
        await savePortfolioToFirestore(user.uid, updated);
      } catch (err) {
        console.error("Failed to save added category to Firebase:", err);
      } finally {
        setIsSaving(false);
      }
    }
  }

  async function testAssetPrice(item: MasterItem) {
    if (active !== "assets") return;
    if (item.priceSource === "manual") {
      setTestResult((prev) => ({
        ...prev,
        [item.id]: { success: true, message: "Manual mode: harga diinput manual di Snapshot." },
      }));
      return;
    }

    setTestingId(item.id);
    setTestResult((prev) => ({
      ...prev,
      [item.id]: { success: true, message: "Fetching price..." },
    }));
    try {
      const response = await fetch("/api/prices/live", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          holdings: [
            {
              id: item.id,
              assetSymbol: item.symbol || item.name,
              asset: item.name,
              priceSource: item.priceSource,
              priceTicker: item.priceTicker,
              priceUnit: item.priceUnit,
            },
          ],
          alphaVantageApiKey: data.settings.priceServices.alphaVantageApiKey,
          finnhubApiKey: data.settings.priceServices.finnhubApiKey,
          metalsDevApiKey: data.settings.priceServices.metalsDevApiKey,
          coinGeckoApiKey: data.settings.priceServices.coinGeckoApiKey,
          coinMarketCapApiKey: data.settings.priceServices.coinMarketCapApiKey,
          twelveDataApiKey: data.settings.priceServices.twelveDataApiKey,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const payload = await response.json();
      const symbol = (item.symbol || item.name).trim().toUpperCase();
      const price = payload.holdingPrices?.[item.id] ?? payload.prices?.[symbol];
      const source = payload.holdingSources?.[item.id] ?? payload.sources?.[symbol];
      const sourceTicker = payload.holdingSourceTickers?.[item.id] ?? payload.sourceTickers?.[symbol];

      if (Number.isFinite(price)) {
        setTestResult((prev) => ({
          ...prev,
          [item.id]: {
            success: true,
            message: `Rp ${new Intl.NumberFormat("id-ID").format(Math.round(Number(price)))} (${source}${sourceTicker ? `: ${sourceTicker}` : ""})`,
          },
        }));
      } else {
        setTestResult((prev) => ({
          ...prev,
          [item.id]: {
            success: false,
            message: "Harga tidak ditemukan. Cek Price Source & Price Ticker.",
          },
        }));
      }
    } catch (err) {
      setTestResult((prev) => ({
        ...prev,
        [item.id]: {
          success: false,
          message: `Error: ${err instanceof Error ? err.message : "Request failed"}`,
        },
      }));
    } finally {
      setTestingId(null);
    }
  }

  async function testAllVisibleAssets() {
    if (active !== "assets" || filteredItems.length === 0) return;
    setTestingAll(true);
    for (const item of filteredItems) {
      await testAssetPrice(item);
    }
    setTestingAll(false);
  }

  function runAutoFixAssets() {
    let fixedCount = 0;
    onChange((current) => {
      const nextAssets = (current.masters.assets ?? []).map((item) => {
        const suggestion = suggestAutoFixForAsset(item);
        if (!suggestion) return item;
        const needsFix =
          item.priceSource === "auto" ||
          !item.priceSource ||
          !item.priceTicker ||
          (suggestion.symbol && !item.symbol);
        if (!needsFix) return item;
        fixedCount += 1;
        return {
          ...item,
          ...suggestion,
        };
      });
      return {
        ...current,
        masters: {
          ...current.masters,
          assets: nextAssets,
        },
      };
    });
    setAutoFixNotice(
      fixedCount > 0
        ? `${fixedCount} asset berhasil diperbaiki otomatis (seperti USDOLLAR -> Fiat FX/USD, BTC, VWRA, dll). Klik "Test All" untuk verifikasi.`
        : "Semua asset umum sudah memiliki mapping yang sesuai.",
    );
  }

  function updateMasterItem(id: string, patch: Partial<MasterItem>) {
    onChange((current) => {
      const previousName = current.masters[active]?.find((item) => item.id === id)?.name ?? "";
      const nextName = typeof patch.name === "string" ? patch.name : previousName;
      const renamed = propagateMasterRename(current, active, previousName, nextName);

      return {
        ...renamed,
        masters: {
          ...renamed.masters,
          [active]: (renamed.masters[active] || []).map((item) => (item.id === id ? { ...item, ...patch } : item)),
        },
      };
    });
  }

  const aiPromptText = `Tolong audit seluruh Master Data (terutama Assets: symbol, priceSource, priceTicker) dan variabel klasifikasi Holdings saya di Aegis menggunakan tools MCP.
1. Jalankan aegis_create_backup terlebih dahulu sebagai safety restore point.
2. Periksa aegis_get_master_data dan perbaiki aset yang priceSource/priceTicker-nya belum tepat (contoh: USDOLLAR/USD -> fiat_fx + USD, IDR/Rupiah -> fiat_fx + IDR, ETF -> yahoo_finance, dll), lalu verifikasi dengan aegis_test_asset_price.
3. Periksa aegis_list_holdings dan berikan saran + rapikan variabel label, accountCategory, investmentType, assetMedium, riskFactor, dan liquidity agar konsisten.`;

  return (
    <div className="space-y-5">
      {/* Top Category Navigation Pills */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-300/80">
              Taxonomy & Price Mapping
            </p>
            <h3 className="mt-0.5 text-lg font-semibold text-white">Master Data</h3>
          </div>
          <div className="flex items-center gap-2">
            {isSaving ? (
              <span className="flex items-center gap-1.5 text-xs text-amber-300">
                <Loader2 className="animate-spin" size={13} />
                Saving...
              </span>
            ) : null}
            {!addingCategory ? (
              <button
                type="button"
                onClick={() => setAddingCategory(true)}
                className="secondary-button text-xs"
              >
                <Plus size={14} /> Kategori Baru
              </button>
            ) : null}
          </div>
        </div>

        {addingCategory ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-500/5 p-3">
            <input
              autoFocus
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newCategoryName.trim()) {
                  void addCategory(newCategoryName.trim());
                } else if (e.key === "Escape") {
                  setAddingCategory(false);
                }
              }}
              placeholder="Nama kategori label baru (contoh: Sektor, Horizon, Custodian)"
              className="flex-1 min-w-[200px] rounded-md border border-white/15 bg-black/30 px-3 py-1.5 text-sm text-white outline-none focus:border-amber-400"
            />
            <button
              className="primary-button text-xs"
              disabled={!newCategoryName.trim()}
              onClick={() => void addCategory(newCategoryName.trim())}
            >
              Simpan
            </button>
            <button className="ghost-button text-xs" onClick={() => setAddingCategory(false)}>
              Batal
            </button>
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
          {activeCategories.map(({ id, label }) => {
            const count = (data.masters[id] || []).length;
            const isSelected = active === id;
            const isCustom = id !== "assets" && id !== "platforms";

            return (
              <div key={id} className="inline-flex items-center">
                {renamingCategoryId === id ? (
                  <div className="flex items-center gap-1 rounded-md border border-amber-400/50 bg-black/40 px-2 py-1">
                    <input
                      autoFocus
                      value={renamingCategoryValue}
                      onChange={(e) => setRenamingCategoryValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && renamingCategoryValue.trim()) {
                          void renameCategory(id, renamingCategoryValue.trim());
                        } else if (e.key === "Escape") {
                          setRenamingCategoryId(null);
                        }
                      }}
                      className="w-32 bg-transparent text-xs text-white outline-none"
                    />
                    <button
                      className="text-emerald-400 hover:text-emerald-300"
                      onClick={() => renamingCategoryValue.trim() && void renameCategory(id, renamingCategoryValue.trim())}
                    >
                      <Check size={13} />
                    </button>
                    <button className="text-zinc-400 hover:text-white" onClick={() => setRenamingCategoryId(null)}>
                      <X size={13} />
                    </button>
                  </div>
                ) : (
                  <div
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      isSelected
                        ? "border-amber-400/40 bg-amber-400/15 text-amber-100"
                        : "border-white/10 bg-black/20 text-zinc-400 hover:border-white/20 hover:text-white"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActive(id);
                        setName("");
                        setEditingId(null);
                        setSearchQuery("");
                      }}
                      className="inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Database size={13} />
                      <span>{label}</span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] tabular-nums">{count}</span>
                    </button>
                    {isCustom && isSelected ? (
                      <span className="ml-1 inline-flex items-center gap-1 border-l border-white/15 pl-1.5">
                        <button
                          type="button"
                          title="Ubah Nama Kategori"
                          onClick={() => {
                            setRenamingCategoryId(id);
                            setRenamingCategoryValue(label);
                          }}
                          className="text-zinc-400 hover:text-amber-300"
                        >
                          <Pencil size={11} />
                        </button>
                        {confirmDeleteCategoryId === id ? (
                          <button
                            type="button"
                            onClick={() => void deleteCategory(id)}
                            className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-200 hover:bg-rose-500/40"
                          >
                            Hapus?
                          </button>
                        ) : (
                          <button
                            type="button"
                            title="Hapus Kategori"
                            onClick={() => setConfirmDeleteCategoryId(id)}
                            className="text-rose-400 hover:text-rose-300"
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </span>
                    ) : null}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* AI Copilot Helper Banner for Master Data & Holdings */}
      <Card className="border-amber-500/20 bg-amber-500/[0.04] p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-400/15 text-amber-300">
              <Sparkles size={17} />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-white">
                Kelola Master Data & Variabel Holdings dengan AI (Claude / Gemini / ChatGPT)
              </h4>
              <p className="mt-0.5 text-xs text-zinc-400">
                AI dapat mengaudit mapping API harga, menyarankan & mengisi variabel Holdings (Investment Types, Risk
                Factor, Labels, Liquidity), serta membuat Cloud Backup otomatis sebelum mengubah data.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              className="secondary-button text-xs"
              onClick={() => {
                navigator.clipboard.writeText(aiPromptText);
                setCopiedPrompt(true);
                setTimeout(() => setCopiedPrompt(false), 2500);
              }}
            >
              {copiedPrompt ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
              {copiedPrompt ? "Prompt Tersalin!" : "Salin Prompt Audit AI"}
            </button>
            {onOpenMcpTab ? (
              <button type="button" className="primary-button text-xs" onClick={onOpenMcpTab}>
                <Cpu size={14} /> Buka AI Connectors (MCP)
              </button>
            ) : null}
          </div>
        </div>
      </Card>

      {/* Main Content Card */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-semibold text-white">
            {activeCategoryLabel}{" "}
            <span className="ml-1 text-xs font-normal text-zinc-500">({filteredItems.length} item)</span>
          </h2>
          {active === "assets" ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="secondary-button text-xs" onClick={runAutoFixAssets}>
                <Wand2 size={14} /> Auto-Fix Mapping Umum
              </button>
              <button
                type="button"
                className="secondary-button text-xs"
                onClick={testAllVisibleAssets}
                disabled={testingAll || filteredItems.length === 0}
              >
                {testingAll ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                {testingAll ? "Testing..." : "Test All Prices"}
              </button>
            </div>
          ) : null}
        </div>

        {autoFixNotice ? (
          <div className="flex items-center justify-between rounded-md border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
            <span>{autoFixNotice}</span>
            <button onClick={() => setAutoFixNotice(null)} className="text-amber-300 hover:text-white">
              <X size={14} />
            </button>
          </div>
        ) : null}

        {/* Add New Item + Search/Filter */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="flex flex-1 gap-2">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={`Tambah ${activeCategoryLabel.toLowerCase()} baru...`}
              className="w-full rounded-md border border-white/10 bg-white/[0.04] px-3 py-2 text-sm outline-none focus:border-amber-400"
            />
            <button
              className="primary-button whitespace-nowrap"
              onClick={() => {
                if (!cleanName) return;
                onChange((current) => {
                  const currentItems = current.masters[active] || [];
                  const exists = currentItems.some((item) => item.name.toLowerCase() === cleanName.toLowerCase());
                  if (exists) return current;
                  const newId = crypto.randomUUID();
                  const newItem: MasterItem = {
                    id: newId,
                    name: cleanName,
                    symbol: "",
                    type: "",
                    priceSource: "auto",
                    priceTicker: "",
                    priceUnit: "toz",
                  };
                  if (active === "assets") setExpandedAssetId(newId);
                  return {
                    ...current,
                    masters: {
                      ...current.masters,
                      [active]: [newItem, ...currentItems],
                    },
                  };
                });
                setName("");
              }}
              disabled={!cleanName || nameExists}
            >
              <Plus size={16} /> Add
            </button>
          </div>

          <div className="relative lg:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Cari ${activeCategoryLabel.toLowerCase()}...`}
              className="w-full rounded-md border border-white/10 bg-black/20 pl-8 pr-3 py-2 text-sm outline-none focus:border-amber-400"
            />
          </div>
        </div>

        {active === "assets" ? (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "Semua" },
                { id: "fiat", label: "Fiat / Cash" },
                { id: "crypto", label: "Crypto" },
                { id: "stock", label: "Stock / ETF" },
                { id: "metal", label: "Metal / Gold" },
                { id: "manual", label: "Manual" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setAssetFilter(f.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  assetFilter === f.id
                    ? "bg-amber-400/20 text-amber-200 border border-amber-400/30"
                    : "bg-white/5 text-zinc-400 border border-white/5 hover:text-white"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        ) : null}

        {/* Items List */}
        <div className="grid gap-3">
          {filteredItems.length === 0 ? (
            <div className="rounded-lg border border-white/10 bg-black/20 p-6 text-center text-sm text-zinc-500">
              Tidak ada item yang cocok.
            </div>
          ) : null}

          {filteredItems.map((item, index) => {
            const isExpanded = active === "assets" && expandedAssetId === item.id;
            const showMetalUnit = active === "assets" && isGoldOrMetalAsset(item);
            const presets = tickerPresetsBySource[item.priceSource ?? "auto"] || [];

            return (
              <div
                key={`${active}:${item.id}:${index}`}
                className="rounded-lg border border-white/10 bg-black/20 px-4 py-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                    {editingId === item.id ? (
                      <input
                        autoFocus
                        value={item.name}
                        onChange={(event) => updateMasterItem(item.id, { name: event.target.value })}
                        className="flex-1 min-w-[160px] rounded border border-white/20 bg-zinc-900 px-2 py-1 text-sm text-white outline-none focus:border-amber-400"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") setEditingId(null);
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => active === "assets" && setExpandedAssetId(isExpanded ? null : item.id)}
                        className="flex flex-wrap items-center gap-2 text-left"
                      >
                        <span className="text-sm font-semibold text-zinc-100">{item.name}</span>
                        {shouldShowSymbol(item.name, item.symbol) ? (
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[11px] font-mono text-zinc-300">
                            {item.symbol}
                          </span>
                        ) : null}
                      </button>
                    )}

                    {active === "assets" ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="badge border-amber-400/25 bg-amber-400/10 text-amber-200">
                          {sourceBadgeLabel[item.priceSource ?? "auto"] ?? item.priceSource}
                        </span>
                        {item.priceTicker ? (
                          <span className="badge badge-muted font-mono">{item.priceTicker}</span>
                        ) : null}
                        {testResult[item.id] ? (
                          <span
                            className={`badge ${
                              testResult[item.id].success
                                ? "badge-green"
                                : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                            }`}
                          >
                            {testResult[item.id].message}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {active === "assets" ? (
                      <>
                        <button
                          type="button"
                          onClick={() => testAssetPrice(item)}
                          disabled={testingId === item.id}
                          className="rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20"
                        >
                          {testingId === item.id ? "Testing..." : "Test"}
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          title={isExpanded ? "Tutup detail" : "Konfigurasi API & Info"}
                          onClick={() => setExpandedAssetId(isExpanded ? null : item.id)}
                        >
                          {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        </button>
                      </>
                    ) : null}

                    <button
                      type="button"
                      className={`icon-button ${editingId === item.id ? "text-green-400" : "text-zinc-400"}`}
                      title={editingId === item.id ? "Simpan nama" : "Ubah nama"}
                      onClick={() => setEditingId(editingId === item.id ? null : item.id)}
                    >
                      {editingId === item.id ? <Check size={15} /> : <Pencil size={15} />}
                    </button>

                    {confirmDeleteItemId === item.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onChange({
                              ...data,
                              masters: {
                                ...data.masters,
                                [active]: items.filter((candidate) => candidate.id !== item.id),
                              },
                            });
                            setConfirmDeleteItemId(null);
                          }}
                          className="rounded bg-rose-500/25 px-2 py-1 text-xs font-semibold text-rose-200 hover:bg-rose-500/40"
                        >
                          Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteItemId(null)}
                          className="icon-button"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="icon-button text-rose-300"
                        title="Delete"
                        onClick={() => setConfirmDeleteItemId(item.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded Asset Editor */}
                {isExpanded ? (
                  <div className="mt-4 rounded-lg border border-white/10 bg-zinc-950/40 p-4 space-y-4">
                    <div className="grid gap-4 lg:grid-cols-2">
                      {/* Basic Info */}
                      <div className="space-y-3">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                          1. Identitas Aset
                        </h4>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="text-xs text-zinc-400">
                            <span className="flex items-center gap-1">
                              Symbol (Kode Pendek)
                              <span
                                className="text-zinc-500 cursor-help"
                                title="Kode singkat standar aset (misal: USD, IDR, BTC, VWRA, PAXG)."
                              >
                                ⓘ
                              </span>
                            </span>
                            <input
                              value={item.symbol ?? ""}
                              onChange={(event) =>
                                updateMasterItem(item.id, { symbol: event.target.value.toUpperCase() })
                              }
                              className="mt-1 w-full rounded border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-amber-400"
                              placeholder="USD / BTC / VWRA"
                            />
                          </label>
                          <label className="text-xs text-zinc-400">
                            <span className="flex items-center gap-1">
                              Type (Jenis Instrumen)
                              <span
                                className="text-zinc-500 cursor-help"
                                title="Kategori instrumen: currency, crypto, stock, etf, commodity, atau cash."
                              >
                                ⓘ
                              </span>
                            </span>
                            <input
                              value={item.type ?? ""}
                              onChange={(event) => updateMasterItem(item.id, { type: event.target.value })}
                              className="mt-1 w-full rounded border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-amber-400"
                              placeholder="currency / crypto / stock"
                            />
                          </label>
                        </div>
                      </div>

                      {/* Price API Config */}
                      <div className="space-y-3">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                          2. Sumber Harga Otomatis (API)
                        </h4>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="text-xs text-zinc-400">
                            Price Source (Provider)
                            <select
                              value={item.priceSource ?? "auto"}
                              onChange={(event) =>
                                updateMasterItem(item.id, {
                                  priceSource: event.target.value as PriceSourceType,
                                })
                              }
                              className="mt-1 w-full rounded border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-amber-400"
                            >
                              <option value="auto">Auto (Deteksi Otomatis)</option>
                              <option value="fiat_fx">Fiat FX / Kurs Mata Uang (Gratis)</option>
                              <option value="manual">Manual (Tanpa Auto-Price)</option>
                              <option value="coingecko">CoinGecko (Kripto & Token Emas)</option>
                              <option value="binance_public">Binance Public (Kripto Gratis)</option>
                              <option value="coinmarketcap">CoinMarketCap (Kripto)</option>
                              <option value="yahoo_finance">Yahoo Finance (ETF/IDX/Global Gratis)</option>
                              <option value="twelve_data">Twelve Data (Saham/ETF/FX)</option>
                              <option value="alpha_vantage">Alpha Vantage (Saham/ETF)</option>
                              <option value="finnhub">Finnhub (Saham US)</option>
                              <option value="metals_dev">Metals.dev (Logam Mulia Fisik)</option>
                            </select>
                          </label>

                          {item.priceSource !== "manual" ? (
                            <label className="text-xs text-zinc-400">
                              <span className="flex items-center gap-1">
                                {item.priceSource === "metals_dev"
                                  ? "Metal Code"
                                  : item.priceSource === "fiat_fx"
                                    ? "Kode Mata Uang (ISO)"
                                    : "Price Ticker / ID API"}
                                <span
                                  className="text-zinc-500 cursor-help"
                                  title="Kode spesifik yang dikenali oleh API sumber harga di samping."
                                >
                                  ⓘ
                                </span>
                              </span>
                              <input
                                value={item.priceTicker ?? ""}
                                onChange={(event) => updateMasterItem(item.id, { priceTicker: event.target.value })}
                                className="mt-1 w-full rounded border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-amber-400"
                                placeholder={
                                  item.priceSource === "fiat_fx"
                                    ? "USD / SGD / EUR / IDR"
                                    : item.priceSource === "coingecko"
                                      ? "bitcoin / pax-gold"
                                      : item.priceSource === "yahoo_finance"
                                        ? "VWRA.L / BBCA.JK"
                                        : item.priceSource === "metals_dev"
                                          ? "gold / silver"
                                          : "BTC / AAPL / USD"
                                }
                              />
                            </label>
                          ) : null}
                        </div>

                        {presets.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-[11px] text-zinc-500">Contoh cepat:</span>
                            {presets.map((p) => (
                              <button
                                key={p.value}
                                type="button"
                                onClick={() => updateMasterItem(item.id, { priceTicker: p.value })}
                                className="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-zinc-300 hover:border-amber-400/40 hover:text-amber-200"
                              >
                                {p.label}
                              </button>
                            ))}
                          </div>
                        ) : null}

                        {showMetalUnit ? (
                          <label className="block text-xs text-zinc-400">
                            <span className="flex items-center gap-1">
                              Satuan Emas / Logam Mulia
                              <span
                                className="text-zinc-500 cursor-help"
                                title="Pilih Gram jika jumlah kepemilikan dicatat dalam gram (misal Antam / PAXG gram)."
                              >
                                ⓘ
                              </span>
                            </span>
                            <select
                              value={item.priceUnit ?? "toz"}
                              onChange={(event) =>
                                updateMasterItem(item.id, { priceUnit: event.target.value as "toz" | "g" | "kg" })
                              }
                              className="mt-1 w-full rounded border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-amber-400"
                            >
                              <option value="toz">Troy ounce (toz)</option>
                              <option value="g">Gram (g)</option>
                              <option value="kg">Kilogram (kg)</option>
                            </select>
                          </label>
                        ) : null}
                      </div>
                    </div>

                    {/* Help description */}
                    <div className="rounded-lg border border-white/5 bg-white/[0.02] p-3 text-xs text-zinc-400">
                      {item.priceSource === "fiat_fx" && (
                        <p>
                          <strong className="text-amber-300">Fiat FX (Gratis Tanpa Key):</strong> Mengambil kurs real-time ke IDR via{" "}
                          <code>open.er-api.com</code> &amp; <code>frankfurter.dev</code>. Untuk <strong>USDOLLAR</strong>, isi Symbol <code>USD</code> dan Price Ticker <code>USD</code>.
                        </p>
                      )}
                      {item.priceSource === "manual" && (
                        <p>
                          <strong className="text-amber-300">Manual Mode:</strong> Tidak memanggil API eksternal. Cocok untuk aset privat seperti properti, deposito manual, atau P2P.
                        </p>
                      )}
                      {item.priceSource === "binance_public" && (
                        <p>
                          <strong className="text-amber-300">Binance Public (Gratis Tanpa Key):</strong> Mengambil harga spot pair <code>{`{TICKER}USDT`}</code> langsung dari Binance lalu dikonversi ke IDR.
                        </p>
                      )}
                      {item.priceSource === "twelve_data" && (
                        <p>
                          <strong className="text-amber-300">Twelve Data:</strong> Mendukung saham global, ETF, dan FX (800 request/hari gratis). Pastikan API key Twelve Data diisi di tab Price APIs.
                        </p>
                      )}
                      {item.priceSource === "coingecko" && (
                        <p>
                          <strong className="text-amber-300">CoinGecko:</strong> Isi Price Ticker dengan ID CoinGecko (contoh: <code>bitcoin</code>, <code>pax-gold</code>, <code>solana</code>).
                        </p>
                      )}
                      {item.priceSource === "coinmarketcap" && (
                        <p>
                          <strong className="text-amber-300">CoinMarketCap:</strong> Isi Price Ticker dengan simbol koin (<code>BTC</code>) atau ID numerik CMC (<code>1027</code>).
                        </p>
                      )}
                      {item.priceSource === "yahoo_finance" && (
                        <p>
                          <strong className="text-amber-300">Yahoo Finance (Gratis Tanpa Key):</strong> Mendukung ETF global (<code>VWRA.L</code>, <code>VOO</code>), saham Indonesia (<code>BBCA.JK</code>), maupun futures komoditas (<code>GC=F</code>).
                        </p>
                      )}
                      {item.priceSource === "alpha_vantage" && (
                        <p>
                          <strong className="text-amber-300">Alpha Vantage:</strong> Gunakan simbol saham/ETF reguler (<code>AAPL</code>, <code>VWRA.L</code>).
                        </p>
                      )}
                      {item.priceSource === "finnhub" && (
                        <p>
                          <strong className="text-amber-300">Finnhub:</strong> Khusus saham &amp; ETF pasar US (<code>AAPL</code>, <code>VOO</code>, <code>GLD</code>).
                        </p>
                      )}
                      {item.priceSource === "metals_dev" && (
                        <p>
                          <strong className="text-amber-300">Metals.dev:</strong> Untuk logam mulia fisik (<code>gold</code>, <code>silver</code>, <code>platinum</code>). Otomatis fallback ke Yahoo Finance jika kuota habis.
                        </p>
                      )}
                      {(item.priceSource === "auto" || !item.priceSource) && (
                        <p>
                          <strong className="text-amber-300">Auto Mode:</strong> Aegis otomatis mendeteksi fiat (USD, USDOLLAR, IDR, SGD, EUR), ETF yang terdaftar, atau kripto dari Symbol/Nama aset.
                        </p>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
