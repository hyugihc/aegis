import { createHash } from "crypto";

export type DssNewsProvider =
  | "rss_global"
  | "rss_id"
  | "rss_asset"
  | "finnhub"
  | "alpha_vantage"
  | "marketaux"
  | "gnews";

export type DssNewsSentiment = "bullish" | "bearish" | "neutral";

export type DssNewsArticle = {
  id: string;
  title: string;
  excerpt: string;
  url: string;
  source: string;
  provider: DssNewsProvider;
  publishedAt: string;
  matchedAssets: string[];
  region: "global" | "id";
  sentiment: DssNewsSentiment;
  imageUrl?: string;
};

export type DssNewsSecrets = {
  finnhubApiKey?: string;
  alphaVantageApiKey?: string;
  marketauxApiKey?: string;
  gnewsApiKey?: string;
};

export type FetchDssNewsParams = {
  assets: string[];
  topics: string[];
  region: "all" | "global" | "id";
  cacheTtlMinutes: 15 | 30 | 60;
  enableRss: boolean;
  enabledProviders: {
    finnhub: boolean;
    alphaVantage: boolean;
    marketaux: boolean;
    gnews: boolean;
  };
  secrets: DssNewsSecrets;
  forceRefresh?: boolean;
};

export type FetchDssNewsResult = {
  articles: DssNewsArticle[];
  cached: boolean;
  fetchedAt: string;
  expiresAt: string;
  ttlMinutes: number;
  sourcesUsed: string[];
  warnings: string[];
};

type CacheEntry = {
  articles: DssNewsArticle[];
  fetchedAt: number;
  expiresAt: number;
  lastManualRefreshAt: number;
  sourcesUsed: string[];
  warnings: string[];
};

function makeArticleId(prefix: string, seed: string): string {
  return `${prefix}-${createHash("sha1").update(seed).digest("hex").slice(0, 16)}`;
}

const GLOBAL_NEWS_CACHE_KEY = "__aegisDssNewsCache_v2__";
const MANUAL_REFRESH_COOLDOWN_MS = 60_000;
const FETCH_TIMEOUT_MS = 6_500;
const MAX_EXCERPT_LEN = 200;

function getNewsCacheStore(): Map<string, CacheEntry> {
  const g = globalThis as typeof globalThis & {
    [GLOBAL_NEWS_CACHE_KEY]?: Map<string, CacheEntry>;
  };
  if (!g[GLOBAL_NEWS_CACHE_KEY]) {
    g[GLOBAL_NEWS_CACHE_KEY] = new Map<string, CacheEntry>();
  }
  return g[GLOBAL_NEWS_CACHE_KEY];
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCodePoint(code) : " ";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : " ";
    })
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function cleanPlainText(raw: string): string {
  const decoded = decodeHtmlEntities(raw);
  return decoded
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function makeExcerpt(raw: string, fallbackTitle = ""): string {
  const cleaned = cleanPlainText(raw);
  if (!cleaned) {
    return fallbackTitle
      ? `Ringkasan berita tersedia di tautan sumber asli: ${fallbackTitle.slice(0, 130)}.`
      : "Baca cuplikan dan laporan lengkap melalui tautan sumber resmi.";
  }
  if (cleaned.length <= MAX_EXCERPT_LEN) return cleaned;
  const sliced = cleaned.slice(0, MAX_EXCERPT_LEN).replace(/\s+\S*$/, "").trim();
  return `${sliced || cleaned.slice(0, MAX_EXCERPT_LEN)}…`;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function safeIsoDate(raw: string | number | undefined): string {
  if (typeof raw === "number") {
    const ms = raw > 1e12 ? raw : raw * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }
  if (typeof raw === "string" && raw.trim()) {
    const d = new Date(raw.trim());
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}

const BULLISH_TERMS = [
  "surge", "rally", "soar", "gain", "gains", "bull", "bullish", "record high", "all-time high",
  "beat", "beats", "upgrade", "growth", "inflow", "rebound", "breakout", "optimis", "menguat",
  "naik", "rekor", "tumbuh", "cuan", "laba meningkat", "positif",
];

const BEARISH_TERMS = [
  "drop", "plunge", "crash", "fall", "falls", "slump", "bear", "bearish", "sell-off", "selloff",
  "downgrade", "recession", "inflation", "hawkish", "risk", "hack", "outflow", "loss", "losses",
  "anjlok", "turun", "melemah", "koreksi", "tekanan", "defisit", "gagal",
];

function inferSentiment(text: string): DssNewsSentiment {
  const lower = text.toLowerCase();
  let score = 0;
  for (const term of BULLISH_TERMS) {
    if (lower.includes(term)) score += 1;
  }
  for (const term of BEARISH_TERMS) {
    if (lower.includes(term)) score -= 1;
  }
  if (score >= 1) return "bullish";
  if (score <= -1) return "bearish";
  return "neutral";
}

const ASSET_ALIASES: Record<string, string[]> = {
  BTC: ["bitcoin", "btc"],
  ETH: ["ethereum", "ether", "eth"],
  SOL: ["solana", "sol"],
  PAXG: ["gold", "emas", "paxg", "bullion", "xau"],
  GLD: ["gold", "emas", "gld", "bullion", "xau"],
  XAU: ["gold", "emas", "xau", "antam"],
  VWRA: ["vwra", "ftse all-world", "vanguard", "global equity", "etf"],
  IWDA: ["iwda", "msci world", "ishares", "etf"],
  VOO: ["voo", "s&p 500", "sp500", "vanguard"],
  QQQ: ["qqq", "nasdaq"],
  BBCA: ["bbca", "bca", "bank central asia"],
  BBRI: ["bbri", "bri", "bank rakyat indonesia"],
  BMRI: ["bmri", "mandiri", "bank mandiri"],
  TLKM: ["tlkm", "telkom"],
  USDT: ["usdt", "tether", "stablecoin"],
  USDC: ["usdc", "circle", "stablecoin"],
};

function detectMatchedAssets(text: string, userAssets: string[]): string[] {
  const lower = text.toLowerCase();
  const matched: string[] = [];
  for (const rawAsset of userAssets) {
    const asset = rawAsset.trim().toUpperCase();
    if (!asset) continue;
    const cleanSymbol = asset.replace(/\.(JK|L|US|SI)$/i, "");
    const aliases = new Set<string>([
      asset.toLowerCase(),
      cleanSymbol.toLowerCase(),
      ...(ASSET_ALIASES[cleanSymbol] ?? []),
    ]);

    const hit = Array.from(aliases).some((alias) => {
      if (alias.length <= 2) return false;
      if (/^[a-z0-9]{2,5}$/.test(alias)) {
        const re = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
        return re.test(lower);
      }
      return lower.includes(alias);
    });

    if (hit && !matched.includes(cleanSymbol)) {
      matched.push(cleanSymbol);
    }
  }
  return matched;
}

function extractTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const m = block.match(re);
  return m ? m[1] : "";
}

function extractAtomLink(block: string): string {
  const alt = block.match(/<link[^>]+rel=["']alternate["'][^>]+href=["']([^"']+)["'][^>]*\/?>/i);
  if (alt?.[1]) return alt[1];
  const anyHref = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*\/?>/i);
  if (anyHref?.[1]) return anyHref[1];
  return cleanPlainText(extractTag(block, "link"));
}

function extractRssSourceName(block: string, fallbackSource: string): string {
  const sourceTag = cleanPlainText(extractTag(block, "source"));
  if (sourceTag) return sourceTag;
  return fallbackSource;
}

export function parseRssOrAtomXml(
  xml: string,
  options: {
    defaultSource: string;
    provider: DssNewsProvider;
    region: "global" | "id";
    userAssets: string[];
    forcedAsset?: string;
    limit?: number;
  },
): DssNewsArticle[] {
  const items: DssNewsArticle[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  const entryMatches = itemMatches.length > 0 ? [] : (xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? []);
  const blocks = (itemMatches.length > 0 ? itemMatches : entryMatches).slice(0, options.limit ?? 12);

  for (const block of blocks) {
    const rawTitle = cleanPlainText(extractTag(block, "title"));
    if (!rawTitle) continue;

    // Strip Google News trailing " - Source Name" when <source> exists
    const source = extractRssSourceName(block, options.defaultSource);
    const title = rawTitle.replace(new RegExp(`\\s*-\\s*${source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), "").trim() || rawTitle;

    const rawUrl = decodeHtmlEntities(
      itemMatches.length > 0 ? cleanPlainText(extractTag(block, "link")) : extractAtomLink(block),
    ).trim();
    if (!isValidHttpUrl(rawUrl)) continue;

    const rawDesc =
      extractTag(block, "description") ||
      extractTag(block, "summary") ||
      extractTag(block, "content:encoded") ||
      extractTag(block, "content");
    const excerpt = makeExcerpt(rawDesc, title);

    const rawDate =
      cleanPlainText(extractTag(block, "pubDate")) ||
      cleanPlainText(extractTag(block, "published")) ||
      cleanPlainText(extractTag(block, "updated")) ||
      cleanPlainText(extractTag(block, "dc:date"));
    const publishedAt = safeIsoDate(rawDate);

    const combinedText = `${title} ${excerpt}`;
    const detected = detectMatchedAssets(combinedText, options.userAssets);
    if (options.forcedAsset && !detected.includes(options.forcedAsset)) {
      detected.unshift(options.forcedAsset);
    }

    const mediaMatch = block.match(/<(?:media:content|enclosure)[^>]+url=["']([^"']+)["']/i);
    const imageUrl = mediaMatch?.[1] && isValidHttpUrl(mediaMatch[1]) ? mediaMatch[1] : undefined;

    items.push({
      id: makeArticleId(options.provider, rawUrl),
      title,
      excerpt,
      url: rawUrl,
      source,
      provider: options.provider,
      publishedAt,
      matchedAssets: detected,
      region: options.region,
      sentiment: inferSentiment(combinedText),
      ...(imageUrl ? { imageUrl } : {}),
    });
  }

  return items;
}

async function fetchTextWithRevalidate(url: string, revalidateSeconds: number, forceRefresh: boolean): Promise<string> {
  const res = await fetch(url, {
    headers: {
      "user-agent": "AegisPortfolioDSS/2.1 (+https://aegis.local)",
      accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
    },
    ...(forceRefresh ? { cache: "no-store" as const } : { next: { revalidate: revalidateSeconds } }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return await res.text();
}

async function fetchJsonWithRevalidate<T>(url: string, revalidateSeconds: number, forceRefresh: boolean): Promise<T> {
  const res = await fetch(url, {
    headers: { accept: "application/json" },
    ...(forceRefresh ? { cache: "no-store" as const } : { next: { revalidate: revalidateSeconds } }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

function buildAssetSearchTerm(symbol: string): string {
  const clean = symbol.trim().toUpperCase().replace(/\.(JK|L|US|SI)$/i, "");
  switch (clean) {
    case "BTC":
      return "Bitcoin BTC crypto";
    case "ETH":
      return "Ethereum ETH crypto";
    case "SOL":
      return "Solana SOL crypto";
    case "PAXG":
    case "GLD":
    case "XAU":
      return "Gold price XAU";
    case "VWRA":
      return "VWRA Vanguard FTSE All-World ETF";
    case "IWDA":
      return "IWDA MSCI World ETF";
    case "VOO":
      return "VOO S&P 500 ETF";
    case "BBCA":
      return "BBCA Bank Central Asia saham";
    case "BBRI":
      return "BBRI Bank Rakyat Indonesia saham";
    case "BMRI":
      return "BMRI Bank Mandiri saham";
    default:
      return `${clean} market finance`;
  }
}

async function fetchRssBundle(
  params: FetchDssNewsParams,
  revalidateSeconds: number,
): Promise<{ articles: DssNewsArticle[]; sourcesUsed: string[]; warnings: string[] }> {
  const force = Boolean(params.forceRefresh);
  const feedTasks: Array<{
    label: string;
    run: () => Promise<DssNewsArticle[]>;
  }> = [];

  if (params.region === "all" || params.region === "global") {
    feedTasks.push(
      {
        label: "Yahoo Finance RSS",
        run: async () => {
          const xml = await fetchTextWithRevalidate("https://finance.yahoo.com/news/rssindex", revalidateSeconds, force);
          return parseRssOrAtomXml(xml, {
            defaultSource: "Yahoo Finance",
            provider: "rss_global",
            region: "global",
            userAssets: params.assets,
            limit: 12,
          });
        },
      },
      {
        label: "CNBC Markets RSS",
        run: async () => {
          const xml = await fetchTextWithRevalidate(
            "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664",
            revalidateSeconds,
            force,
          );
          return parseRssOrAtomXml(xml, {
            defaultSource: "CNBC",
            provider: "rss_global",
            region: "global",
            userAssets: params.assets,
            limit: 10,
          });
        },
      },
      {
        label: "Google News Business",
        run: async () => {
          const xml = await fetchTextWithRevalidate(
            "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-US&gl=US&ceid=US:en",
            revalidateSeconds,
            force,
          );
          return parseRssOrAtomXml(xml, {
            defaultSource: "Google News",
            provider: "rss_global",
            region: "global",
            userAssets: params.assets,
            limit: 10,
          });
        },
      },
    );
  }

  if (params.region === "all" || params.region === "id") {
    feedTasks.push(
      {
        label: "CNBC Indonesia Market RSS",
        run: async () => {
          const xml = await fetchTextWithRevalidate("https://www.cnbcindonesia.com/market/rss", revalidateSeconds, force);
          return parseRssOrAtomXml(xml, {
            defaultSource: "CNBC Indonesia",
            provider: "rss_id",
            region: "id",
            userAssets: params.assets,
            limit: 12,
          });
        },
      },
      {
        label: "Google News Bisnis ID",
        run: async () => {
          const xml = await fetchTextWithRevalidate(
            "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=id&gl=ID&ceid=ID:id",
            revalidateSeconds,
            force,
          );
          return parseRssOrAtomXml(xml, {
            defaultSource: "Google News ID",
            provider: "rss_id",
            region: "id",
            userAssets: params.assets,
            limit: 10,
          });
        },
      },
    );
  }

  // Targeted RSS feeds for top user-owned assets & custom topics
  const topAssets = params.assets.slice(0, 5);
  for (const asset of topAssets) {
    const cleanSymbol = asset.trim().toUpperCase().replace(/\.(JK|L|US|SI)$/i, "");
    if (!cleanSymbol) continue;
    const query = encodeURIComponent(buildAssetSearchTerm(asset));
    const isIdTicker = /\.JK$/i.test(asset) || params.region === "id";
    feedTasks.push({
      label: `Asset RSS (${cleanSymbol})`,
      run: async () => {
        const url = isIdTicker
          ? `https://news.google.com/rss/search?q=${query}&hl=id&gl=ID&ceid=ID:id`
          : `https://news.google.com/rss/search?q=${query}&hl=en-US&gl=US&ceid=US:en`;
        const xml = await fetchTextWithRevalidate(url, revalidateSeconds, force);
        return parseRssOrAtomXml(xml, {
          defaultSource: "Asset Wire",
          provider: "rss_asset",
          region: isIdTicker ? "id" : "global",
          userAssets: params.assets,
          forcedAsset: cleanSymbol,
          limit: 6,
        });
      },
    });
  }

  for (const topic of params.topics.slice(0, 3)) {
    const q = encodeURIComponent(topic);
    feedTasks.push({
      label: `Topic RSS (${topic})`,
      run: async () => {
        const xml = await fetchTextWithRevalidate(
          `https://news.google.com/rss/search?q=${q}&hl=en-US&gl=US&ceid=US:en`,
          revalidateSeconds,
          force,
        );
        return parseRssOrAtomXml(xml, {
          defaultSource: "Topic Wire",
          provider: "rss_asset",
          region: "global",
          userAssets: params.assets,
          limit: 5,
        });
      },
    });
  }

  const settled = await Promise.allSettled(feedTasks.map((t) => t.run()));
  const articles: DssNewsArticle[] = [];
  const sourcesUsed: string[] = [];
  const warnings: string[] = [];

  settled.forEach((result, idx) => {
    const label = feedTasks[idx].label;
    if (result.status === "fulfilled" && result.value.length > 0) {
      articles.push(...result.value);
      sourcesUsed.push(label);
    } else if (result.status === "rejected") {
      warnings.push(`${label}: tidak merespons (${result.reason instanceof Error ? result.reason.message : "timeout"})`);
    }
  });

  return { articles, sourcesUsed, warnings };
}

async function fetchFinnhubNews(
  apiKey: string,
  userAssets: string[],
  revalidateSeconds: number,
  force: boolean,
): Promise<DssNewsArticle[]> {
  const hasCrypto = userAssets.some((a) => /^(BTC|ETH|SOL|BNB|XRP|DOGE|ADA|PAXG)/i.test(a));
  const categories = hasCrypto ? ["general", "crypto"] : ["general"];
  const responses = await Promise.allSettled(
    categories.map((cat) =>
      fetchJsonWithRevalidate<
        Array<{
          id?: number;
          headline?: string;
          summary?: string;
          url?: string;
          source?: string;
          datetime?: number;
          image?: string;
        }>
      >(
        `https://finnhub.io/api/v1/news?category=${cat}&token=${encodeURIComponent(apiKey)}`,
        revalidateSeconds,
        force,
      ),
    ),
  );

  const out: DssNewsArticle[] = [];
  for (const res of responses) {
    if (res.status !== "fulfilled" || !Array.isArray(res.value)) continue;
    for (const item of res.value.slice(0, 12)) {
      if (!item.headline || !item.url || !isValidHttpUrl(item.url)) continue;
      const excerpt = makeExcerpt(item.summary ?? "", item.headline);
      const combined = `${item.headline} ${excerpt}`;
      out.push({
        id: item.id !== undefined ? `finnhub-${item.id}` : makeArticleId("finnhub", item.url),
        title: item.headline.trim(),
        excerpt,
        url: item.url.trim(),
        source: item.source?.trim() || "Finnhub",
        provider: "finnhub",
        publishedAt: safeIsoDate(item.datetime),
        matchedAssets: detectMatchedAssets(combined, userAssets),
        region: "global",
        sentiment: inferSentiment(combined),
        ...(item.image && isValidHttpUrl(item.image) ? { imageUrl: item.image } : {}),
      });
    }
  }
  return out;
}

async function fetchAlphaVantageNews(
  apiKey: string,
  userAssets: string[],
  revalidateSeconds: number,
  force: boolean,
): Promise<DssNewsArticle[]> {
  const tickers = userAssets
    .map((s) => s.trim().toUpperCase().replace(/\.(JK|L)$/i, ""))
    .filter((s) => /^[A-Z0-9]{2,6}$/.test(s) && s !== "USD" && s !== "IDR")
    .slice(0, 4)
    .map((s) => (["BTC", "ETH", "SOL"].includes(s) ? `CRYPTO:${s}` : s));

  const url = new URL("https://www.alphavantage.co/query");
  url.searchParams.set("function", "NEWS_SENTIMENT");
  if (tickers.length > 0) url.searchParams.set("tickers", tickers.join(","));
  url.searchParams.set("limit", "15");
  url.searchParams.set("apikey", apiKey);

  const json = await fetchJsonWithRevalidate<{
    Information?: string;
    Note?: string;
    feed?: Array<{
      title?: string;
      url?: string;
      summary?: string;
      source?: string;
      time_published?: string;
      banner_image?: string;
      overall_sentiment_label?: string;
    }>;
  }>(url.toString(), revalidateSeconds, force);

  if (json.Information || json.Note) {
    throw new Error(json.Information || json.Note);
  }

  return (json.feed ?? [])
    .filter((item) => item.title && item.url && isValidHttpUrl(item.url))
    .slice(0, 14)
    .map((item) => {
      const avTime = item.time_published?.replace(
        /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/,
        "$1-$2-$3T$4:$5:$6Z",
      );
      const label = (item.overall_sentiment_label ?? "").toLowerCase();
      const sentiment: DssNewsSentiment = label.includes("bullish")
        ? "bullish"
        : label.includes("bearish")
          ? "bearish"
          : inferSentiment(`${item.title} ${item.summary ?? ""}`);
      const excerpt = makeExcerpt(item.summary ?? "", item.title);
      return {
        id: makeArticleId("av", item.url!),
        title: item.title!.trim(),
        excerpt,
        url: item.url!.trim(),
        source: item.source?.trim() || "Alpha Vantage",
        provider: "alpha_vantage" as const,
        publishedAt: safeIsoDate(avTime),
        matchedAssets: detectMatchedAssets(`${item.title} ${excerpt}`, userAssets),
        region: "global" as const,
        sentiment,
        ...(item.banner_image && isValidHttpUrl(item.banner_image) ? { imageUrl: item.banner_image } : {}),
      };
    });
}

async function fetchMarketauxNews(
  apiKey: string,
  userAssets: string[],
  revalidateSeconds: number,
  force: boolean,
): Promise<DssNewsArticle[]> {
  const symbols = userAssets
    .map((s) => s.trim().toUpperCase().replace(/\.(JK|L)$/i, ""))
    .filter((s) => /^[A-Z]{2,5}$/.test(s))
    .slice(0, 5);

  const url = new URL("https://api.marketaux.com/v1/news/all");
  if (symbols.length > 0) url.searchParams.set("symbols", symbols.join(","));
  url.searchParams.set("filter_entities", "true");
  url.searchParams.set("language", "en");
  url.searchParams.set("limit", "10");
  url.searchParams.set("api_token", apiKey);

  const json = await fetchJsonWithRevalidate<{
    error?: { message?: string };
    data?: Array<{
      uuid?: string;
      title?: string;
      description?: string;
      snippet?: string;
      url?: string;
      source?: string;
      published_at?: string;
      image_url?: string;
    }>;
  }>(url.toString(), revalidateSeconds, force);

  if (json.error?.message) throw new Error(json.error.message);

  return (json.data ?? [])
    .filter((item) => item.title && item.url && isValidHttpUrl(item.url))
    .map((item) => {
      const excerpt = makeExcerpt(item.snippet || item.description || "", item.title);
      const combined = `${item.title} ${excerpt}`;
      return {
        id: item.uuid ? `maux-${item.uuid}` : makeArticleId("maux", item.url!),
        title: item.title!.trim(),
        excerpt,
        url: item.url!.trim(),
        source: item.source?.trim() || "Marketaux",
        provider: "marketaux" as const,
        publishedAt: safeIsoDate(item.published_at),
        matchedAssets: detectMatchedAssets(combined, userAssets),
        region: "global" as const,
        sentiment: inferSentiment(combined),
        ...(item.image_url && isValidHttpUrl(item.image_url) ? { imageUrl: item.image_url } : {}),
      };
    });
}

async function fetchGnewsNews(
  apiKey: string,
  userAssets: string[],
  region: "all" | "global" | "id",
  revalidateSeconds: number,
  force: boolean,
): Promise<DssNewsArticle[]> {
  const queryAssets = userAssets
    .map((a) => a.trim().replace(/\.(JK|L)$/i, ""))
    .filter(Boolean)
    .slice(0, 3);
  const q = queryAssets.length > 0 ? `${queryAssets.join(" OR ")} OR market` : "finance investing market";
  const lang = region === "id" ? "id" : "en";

  const url = new URL("https://gnews.io/api/v4/search");
  url.searchParams.set("q", q);
  url.searchParams.set("lang", lang);
  url.searchParams.set("max", "10");
  url.searchParams.set("apikey", apiKey);

  const json = await fetchJsonWithRevalidate<{
    errors?: string[];
    articles?: Array<{
      title?: string;
      description?: string;
      url?: string;
      image?: string;
      publishedAt?: string;
      source?: { name?: string };
    }>;
  }>(url.toString(), revalidateSeconds, force);

  if (Array.isArray(json.errors) && json.errors.length > 0) {
    throw new Error(json.errors.join("; "));
  }

  return (json.articles ?? [])
    .filter((item) => item.title && item.url && isValidHttpUrl(item.url))
    .map((item) => {
      const excerpt = makeExcerpt(item.description ?? "", item.title);
      const combined = `${item.title} ${excerpt}`;
      return {
        id: makeArticleId("gnews", item.url!),
        title: item.title!.trim(),
        excerpt,
        url: item.url!.trim(),
        source: item.source?.name?.trim() || "GNews",
        provider: "gnews" as const,
        publishedAt: safeIsoDate(item.publishedAt),
        matchedAssets: detectMatchedAssets(combined, userAssets),
        region: lang === "id" ? ("id" as const) : ("global" as const),
        sentiment: inferSentiment(combined),
        ...(item.image && isValidHttpUrl(item.image) ? { imageUrl: item.image } : {}),
      };
    });
}

function deduplicateAndSort(articles: DssNewsArticle[]): DssNewsArticle[] {
  const seenId = new Set<string>();
  const seenUrl = new Set<string>();
  const seenTitle = new Set<string>();
  const out: DssNewsArticle[] = [];

  for (const item of articles) {
    const cleanUrl = item.url.split("#")[0].trim();
    const normTitle = item.title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 72);

    if (seenId.has(item.id) || seenUrl.has(cleanUrl) || (normTitle.length > 16 && seenTitle.has(normTitle))) {
      continue;
    }
    seenId.add(item.id);
    seenUrl.add(cleanUrl);
    if (normTitle) seenTitle.add(normTitle);
    out.push(item);
  }

  return out
    .sort((a, b) => {
      // Prioritize owned-asset matches slightly while keeping newest first
      const aTime = new Date(a.publishedAt).getTime();
      const bTime = new Date(b.publishedAt).getTime();
      const aScore = aTime + (a.matchedAssets.length > 0 ? 3 * 3600_000 : 0);
      const bScore = bTime + (b.matchedAssets.length > 0 ? 3 * 3600_000 : 0);
      return bScore - aScore;
    })
    .slice(0, 48);
}

export async function fetchCachedDssNews(params: FetchDssNewsParams): Promise<FetchDssNewsResult> {
  const ttlMinutes = params.cacheTtlMinutes === 30 || params.cacheTtlMinutes === 60 ? params.cacheTtlMinutes : 15;
  const ttlMs = ttlMinutes * 60_000;
  const revalidateSeconds = ttlMinutes * 60;

  const sortedAssets = Array.from(new Set(params.assets.map((a) => a.trim().toUpperCase()).filter(Boolean))).sort();
  const sortedTopics = Array.from(new Set(params.topics.map((t) => t.trim().toLowerCase()).filter(Boolean))).sort();
  const activeApiSig = [
    params.enabledProviders.finnhub && params.secrets.finnhubApiKey ? "fh" : "",
    params.enabledProviders.alphaVantage && params.secrets.alphaVantageApiKey ? "av" : "",
    params.enabledProviders.marketaux && params.secrets.marketauxApiKey ? "mx" : "",
    params.enabledProviders.gnews && params.secrets.gnewsApiKey ? "gn" : "",
  ]
    .filter(Boolean)
    .join(",");

  const cacheKey = `${params.region}|${params.enableRss ? "rss1" : "rss0"}|${ttlMinutes}|${sortedAssets.join(",")}|${sortedTopics.join(",")}|${activeApiSig}`;
  const store = getNewsCacheStore();
  const now = Date.now();
  const existing = store.get(cacheKey);

  const bypassCooldownAllowed =
    params.forceRefresh && (!existing || now - existing.lastManualRefreshAt >= MANUAL_REFRESH_COOLDOWN_MS);

  const hasUniqueCachedIds =
    existing !== undefined &&
    new Set(existing.articles.map((a) => a.id)).size === existing.articles.length;

  if (existing && hasUniqueCachedIds && now < existing.expiresAt && !bypassCooldownAllowed) {
    return {
      articles: existing.articles,
      cached: true,
      fetchedAt: new Date(existing.fetchedAt).toISOString(),
      expiresAt: new Date(existing.expiresAt).toISOString(),
      ttlMinutes,
      sourcesUsed: existing.sourcesUsed,
      warnings: params.forceRefresh
        ? [...existing.warnings, "Cooldown refresh 60 detik aktif — menampilkan hasil cache server."]
        : existing.warnings,
    };
  }

  const allArticles: DssNewsArticle[] = [];
  const sourcesUsed: string[] = [];
  const warnings: string[] = [];

  const tasks: Array<Promise<void>> = [];

  if (params.enableRss) {
    tasks.push(
      fetchRssBundle(params, revalidateSeconds).then((rssRes) => {
        allArticles.push(...rssRes.articles);
        sourcesUsed.push(...rssRes.sourcesUsed);
        warnings.push(...rssRes.warnings);
      }),
    );
  }

  if (params.enabledProviders.finnhub && params.secrets.finnhubApiKey) {
    tasks.push(
      fetchFinnhubNews(params.secrets.finnhubApiKey, sortedAssets, revalidateSeconds, Boolean(params.forceRefresh))
        .then((items) => {
          if (items.length > 0) {
            allArticles.push(...items);
            sourcesUsed.push("Finnhub News API");
          }
        })
        .catch((err) => {
          warnings.push(`Finnhub: ${err instanceof Error ? err.message : "gagal memuat"}`);
        }),
    );
  }

  if (params.enabledProviders.alphaVantage && params.secrets.alphaVantageApiKey) {
    tasks.push(
      fetchAlphaVantageNews(
        params.secrets.alphaVantageApiKey,
        sortedAssets,
        revalidateSeconds,
        Boolean(params.forceRefresh),
      )
        .then((items) => {
          if (items.length > 0) {
            allArticles.push(...items);
            sourcesUsed.push("Alpha Vantage Sentiment");
          }
        })
        .catch((err) => {
          warnings.push(`Alpha Vantage: ${err instanceof Error ? err.message : "gagal memuat"}`);
        }),
    );
  }

  if (params.enabledProviders.marketaux && params.secrets.marketauxApiKey) {
    tasks.push(
      fetchMarketauxNews(params.secrets.marketauxApiKey, sortedAssets, revalidateSeconds, Boolean(params.forceRefresh))
        .then((items) => {
          if (items.length > 0) {
            allArticles.push(...items);
            sourcesUsed.push("Marketaux API");
          }
        })
        .catch((err) => {
          warnings.push(`Marketaux: ${err instanceof Error ? err.message : "gagal memuat"}`);
        }),
    );
  }

  if (params.enabledProviders.gnews && params.secrets.gnewsApiKey) {
    tasks.push(
      fetchGnewsNews(
        params.secrets.gnewsApiKey,
        sortedAssets,
        params.region,
        revalidateSeconds,
        Boolean(params.forceRefresh),
      )
        .then((items) => {
          if (items.length > 0) {
            allArticles.push(...items);
            sourcesUsed.push("GNews API");
          }
        })
        .catch((err) => {
          warnings.push(`GNews: ${err instanceof Error ? err.message : "gagal memuat"}`);
        }),
    );
  }

  await Promise.allSettled(tasks);

  const merged = deduplicateAndSort(allArticles);
  const fetchedAt = Date.now();
  const expiresAt = fetchedAt + ttlMs;

  if (merged.length > 0 || !existing) {
    store.set(cacheKey, {
      articles: merged,
      fetchedAt,
      expiresAt,
      lastManualRefreshAt: fetchedAt,
      sourcesUsed,
      warnings,
    });
  }

  return {
    articles: merged.length > 0 ? merged : (existing?.articles ?? []),
    cached: false,
    fetchedAt: new Date(fetchedAt).toISOString(),
    expiresAt: new Date(expiresAt).toISOString(),
    ttlMinutes,
    sourcesUsed,
    warnings,
  };
}
