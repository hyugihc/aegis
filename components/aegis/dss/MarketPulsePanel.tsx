"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  AlertCircle,
  Clock,
  ExternalLink,
  Newspaper,
  RefreshCw,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { formInputClass } from "@/components/aegis/constants";
import type { DssNewsArticle } from "@/lib/dss-news";

export type NewsFeedPayload = {
  articles: DssNewsArticle[];
  cached: boolean;
  fetchedAt: string;
  expiresAt: string;
  ttlMinutes: number;
  sourcesUsed: string[];
  warnings: string[];
};

function relativeTimeLabel(isoDate: string, nowMs: number | null): string {
  if (nowMs === null) return isoDate.slice(0, 10);
  const diffMs = nowMs - new Date(isoDate).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return "Baru saja";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Baru saja";
  if (mins < 60) return `${mins} mnt lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  return `${days} hari lalu`;
}

export function MarketPulsePanel({
  feed,
  loading,
  error,
  ownedAssets,
  onRefresh,
  onOpenSettings,
  onOpenFullTab,
  compact = false,
  isLight,
}: {
  feed: NewsFeedPayload | null;
  loading: boolean;
  error: string;
  ownedAssets: Array<{ symbol: string; name: string; share: number }>;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onOpenFullTab?: () => void;
  compact?: boolean;
  isLight: boolean;
}) {
  const [scope, setScope] = useState<"all" | "owned" | "global" | "id">("all");
  const [selectedAsset, setSelectedAsset] = useState<string>("ALL");
  const [sentimentFilter, setSentimentFilter] = useState<"all" | "bullish" | "bearish" | "neutral">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setNowMs(Date.now()), 0);
    return () => window.clearTimeout(t);
  }, [feed?.fetchedAt]);

  const filteredArticles = useMemo(() => {
    const items = feed?.articles ?? [];
    return items.filter((item) => {
      if (scope === "owned" && item.matchedAssets.length === 0) return false;
      if (scope === "global" && item.region !== "global") return false;
      if (scope === "id" && item.region !== "id") return false;
      if (selectedAsset !== "ALL" && !item.matchedAssets.includes(selectedAsset)) return false;
      if (sentimentFilter !== "all" && item.sentiment !== sentimentFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const text = `${item.title} ${item.excerpt} ${item.source} ${item.matchedAssets.join(" ")}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [feed?.articles, scope, searchQuery, selectedAsset, sentimentFilter]);

  const visibleArticles = compact ? filteredArticles.slice(0, 4) : filteredArticles;

  const sentimentBadge = (s: DssNewsArticle["sentiment"]) => {
    if (s === "bullish") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
          <TrendingUp size={10} /> Bullish
        </span>
      );
    }
    if (s === "bearish") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-400">
          <TrendingDown size={10} /> Bearish
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
          isLight
            ? "border-stone-300 bg-stone-100 text-stone-600"
            : "border-white/10 bg-white/5 text-zinc-400"
        }`}
      >
        Neutral
      </span>
    );
  };

  return (
    <Card className="p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
            <Newspaper size={14} /> Market Pulse &amp; Asset Intelligence
          </div>
          <h3 className={`mt-1 font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
            {compact ? "Berita Finansial & Aset Portofolio Terkini" : "Live Aggregated Financial & Portfolio News"}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {feed ? (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                feed.cached
                  ? "border-sky-400/30 bg-sky-500/10 text-sky-300"
                  : "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
              }`}
              title={`Cache TTL ${feed.ttlMinutes} menit · Diambil ${relativeTimeLabel(feed.fetchedAt, nowMs)}`}
            >
              <Clock size={11} />
              {feed.cached ? "Server Cache" : "Fresh"} · {relativeTimeLabel(feed.fetchedAt, nowMs)}
            </span>
          ) : null}

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="secondary-button py-1.5 px-3 text-xs"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            {loading ? "Memuat..." : "Refresh"}
          </button>

          {compact && onOpenFullTab ? (
            <button type="button" onClick={onOpenFullTab} className="primary-button py-1.5 px-3 text-xs">
              Semua Berita →
            </button>
          ) : (
            <button type="button" onClick={onOpenSettings} className="ghost-button py-1.5 px-3 text-xs">
              Atur News API
            </button>
          )}
        </div>
      </div>

      {!compact ? (
        <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: "Semua" },
                  { id: "owned", label: "Aset Dimiliki" },
                  { id: "global", label: "Pasar Global" },
                  { id: "id", label: "Ekonomi ID" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScope(item.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    scope === item.id
                      ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                      : isLight
                        ? "border-amber-900/15 bg-white/70 text-stone-700 hover:border-amber-400/40"
                        : "border-white/10 bg-white/5 text-zinc-400 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(["all", "bullish", "bearish", "neutral"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSentimentFilter(s)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize transition cursor-pointer ${
                    sentimentFilter === s
                      ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                      : "border-white/10 bg-black/20 text-zinc-400 hover:text-white"
                  }`}
                >
                  {s === "all" ? "Semua Sentimen" : s}
                </button>
              ))}
              <label className="relative min-w-[13rem]">
                <Search size={14} className="absolute left-3 top-2.5 text-zinc-500" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari ticker atau topik..."
                  className={`${formInputClass} mt-0 py-1.5 pl-8 text-xs`}
                />
              </label>
            </div>
          </div>

          {ownedAssets.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                <Sparkles size={11} className="text-amber-400" /> Filter Aset Anda:
              </span>
              <button
                type="button"
                onClick={() => setSelectedAsset("ALL")}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                  selectedAsset === "ALL"
                    ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                    : "border-white/10 bg-black/20 text-zinc-400"
                }`}
              >
                Semua
              </button>
              {ownedAssets.map((a) => (
                <button
                  key={a.symbol}
                  type="button"
                  onClick={() => setSelectedAsset(a.symbol)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                    selectedAsset === a.symbol
                      ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                      : "border-white/10 bg-black/20 text-zinc-400 hover:text-white"
                  }`}
                >
                  {a.symbol}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          <AlertCircle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {loading && (!feed || feed.articles.length === 0) ? (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-xl border border-white/10 bg-white/[0.04]"
            />
          ))}
        </div>
      ) : visibleArticles.length === 0 ? (
        <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-6 text-center text-xs text-zinc-400">
          Tidak ada cuplikan berita yang cocok dengan filter saat ini.
        </div>
      ) : (
        <div className={`mt-4 grid gap-3 ${compact ? "md:grid-cols-2" : "md:grid-cols-2 xl:grid-cols-3"}`}>
          {visibleArticles.map((article, idx) => (
            <motion.article
              key={`${article.id}-${idx}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: Math.min(idx * 0.03, 0.3) }}
              className={`group flex flex-col justify-between rounded-xl border p-4 transition ${
                isLight
                  ? "border-amber-900/15 bg-white/80 hover:border-amber-500/45"
                  : "border-white/10 bg-black/25 hover:border-amber-400/35"
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-amber-400 truncate max-w-[11rem]">
                    {article.source}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {sentimentBadge(article.sentiment)}
                    <span className={isLight ? "text-stone-500" : "text-zinc-500"}>
                      {relativeTimeLabel(article.publishedAt, nowMs)}
                    </span>
                  </div>
                </div>

                <h4
                  className={`mt-2 line-clamp-2 text-sm font-semibold leading-snug ${
                    isLight ? "text-stone-900" : "text-white"
                  }`}
                >
                  {article.title}
                </h4>

                <p
                  className={`mt-2 line-clamp-3 text-xs leading-relaxed ${
                    isLight ? "text-stone-600" : "text-zinc-400"
                  }`}
                >
                  {article.excerpt}
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                <div className="flex flex-wrap gap-1">
                  {article.matchedAssets.slice(0, 3).map((sym, mIdx) => (
                    <span
                      key={`${article.id}-${sym}-${mIdx}`}
                      className="rounded border border-sky-400/30 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-sky-300"
                    >
                      {sym}
                    </span>
                  ))}
                  {article.matchedAssets.length === 0 ? (
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                      {article.region === "id" ? "Makro ID" : "Makro Global"}
                    </span>
                  ) : null}
                </div>

                <a
                  href={article.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 transition hover:bg-amber-400/20"
                >
                  Baca selengkapnya <ExternalLink size={11} />
                </a>
              </div>
            </motion.article>
          ))}
        </div>
      )}

      {!compact && feed?.sourcesUsed && feed.sourcesUsed.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-3 text-[11px] text-zinc-500">
          <span>Sumber aktif ({feed.sourcesUsed.length}):</span>
          {feed.sourcesUsed.map((s, idx) => (
            <span key={`${s}-${idx}`} className="rounded border border-white/10 bg-black/20 px-2 py-0.5 text-zinc-400">
              {s}
            </span>
          ))}
        </div>
      ) : null}
    </Card>
  );
}
