import {
  DEFAULT_ALPHA_VANTAGE_API_KEY,
  DEFAULT_FINNHUB_API_KEY,
  DEFAULT_METALS_DEV_API_KEY,
  DEFAULT_COINGECKO_API_KEY,
  DEFAULT_COINMARKETCAP_API_KEY,
} from "@/lib/portfolio";

const CACHE_TTL_MS = 5 * 60 * 1000;
const ALPHA_BASE_URL = "https://www.alphavantage.co/query";
const FINNHUB_BASE_URL = "https://finnhub.io/api/v1";
const METALS_DEV_BASE_URL = "https://api.metals.dev/v1/latest";
const TWELVE_DATA_BASE_URL = "https://api.twelvedata.com";
const TROY_OUNCE_GRAMS = 31.1034768;

export type PriceSource =
  | "fiat"
  | "fiat_fx"
  | "manual"
  | "coingecko"
  | "coinmarketcap"
  | "binance_public"
  | "twelve_data"
  | "alpha_vantage"
  | "finnhub"
  | "metals_dev"
  | "yahoo_finance";

type PriceCacheEntry = {
  price: number;
  source: PriceSource;
  sourceTicker: string;
  cachedAt: number;
};

export type PriceRequestHolding = {
  id?: unknown;
  asset?: unknown;
  assetSymbol?: unknown;
  assetType?: unknown;
  investmentType?: unknown;
  assetMedium?: unknown;
  priceSource?: unknown;
  priceTicker?: unknown;
  priceUnit?: unknown;
};

export type LivePriceResult = {
  prices: Record<string, number>;
  sources: Record<string, PriceSource>;
  sourceTickers: Record<string, string>;
  cachedAt: Record<string, string>;
  holdingPrices: Record<string, number>;
  holdingSources: Record<string, PriceSource>;
  holdingSourceTickers: Record<string, string>;
  holdingCachedAt: Record<string, string>;
  usdIdrRate?: number;
};

export type LivePriceRequestBody = {
  holdings?: unknown;
  symbols?: unknown;
  alphaVantageApiKey?: unknown;
  finnhubApiKey?: unknown;
  metalsDevApiKey?: unknown;
  coinGeckoApiKey?: unknown;
  coinMarketCapApiKey?: unknown;
  twelveDataApiKey?: unknown;
};

const priceCache = new Map<string, PriceCacheEntry>();
const fiatFxCache = new Map<string, PriceCacheEntry>();

const fiatAliasMap: Record<string, string> = {
  idr: "IDR",
  rupiah: "IDR",
  rp: "IDR",
  cashidr: "IDR",
  idrcash: "IDR",
  usd: "USD",
  usdollar: "USD",
  dollar: "USD",
  dolar: "USD",
  dolaras: "USD",
  usdcash: "USD",
  cashusd: "USD",
  eur: "EUR",
  euro: "EUR",
  sgd: "SGD",
  singaporedollar: "SGD",
  sgdcash: "SGD",
  gbp: "GBP",
  pound: "GBP",
  poundsterling: "GBP",
  jpy: "JPY",
  yen: "JPY",
  aud: "AUD",
  australiandollar: "AUD",
  myr: "MYR",
  ringgit: "MYR",
  chf: "CHF",
  cny: "CNY",
  yuan: "CNY",
  rmb: "CNY",
  hkd: "HKD",
  cad: "CAD",
  nzd: "NZD",
  krw: "KRW",
  thb: "THB",
};

const coinGeckoIdAliases: Record<string, string> = {
  ada: "cardano",
  arb: "arbitrum",
  avax: "avalanche-2",
  bnb: "binancecoin",
  btc: "bitcoin",
  doge: "dogecoin",
  dot: "polkadot",
  eth: "ethereum",
  ldbtc: "bitcoin",
  ldeth: "ethereum",
  ldfdusd: "first-digital-usd",
  ldpepe: "pepe",
  ldpaxg: "pax-gold",
  ldsol: "solana",
  ldstrk: "strike",
  ldsxt: "stakestone",
  ldusdc: "usd-coin",
  ldusdt: "tether",
  ldwbeth: "wrapped-beacon-eth",
  matic: "matic-network",
  paxg: "pax-gold",
  paxgold: "pax-gold",
  pol: "polygon-ecosystem-token",
  sol: "solana",
  usdc: "usd-coin",
  usdt: "tether",
  xau: "pax-gold",
  xaut: "tether-gold",
  xrp: "ripple",
};

const alphaVantageSymbolMap: Record<string, string> = {
  vwra: "VWRA.L",
  "vwra.l": "VWRA.L",
};

const finnhubSymbolMap: Record<string, string> = {
  gld: "GLD",
  icln: "ICLN",
  voo: "VOO",
  vwra: "VWRA.L",
  "vwra.l": "VWRA.L",
};

const yahooSymbolMap: Record<string, string> = {
  vwra: "VWRA.L",
  "vwra.l": "VWRA.L",
};

const metalYahooFutureMap: Record<string, string> = {
  gold: "GC=F",
  silver: "SI=F",
  platinum: "PL=F",
  palladium: "PA=F",
};

export function normalizeFiatCode(raw?: unknown): string | null {
  const clean = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  if (!clean) return null;
  return fiatAliasMap[clean] ?? null;
}

function isFresh(entry?: PriceCacheEntry | null) {
  return Boolean(entry && Date.now() - entry.cachedAt < CACHE_TTL_MS);
}

function holdingSymbol(holding: PriceRequestHolding) {
  return String(holding.assetSymbol || holding.asset || "").trim().toUpperCase();
}

function holdingId(holding: PriceRequestHolding & { symbol: string }) {
  return String(holding.id ?? "").trim() || holding.symbol;
}

function priceCacheKeyForHolding(holding: PriceRequestHolding & { symbol: string }) {
  const source = String(holding.priceSource ?? "auto").trim() || "auto";
  const ticker = String(holding.priceTicker ?? "").trim().toUpperCase();
  const unit = coinGeckoUnit(holding);
  return `${holding.symbol.trim().toUpperCase()}:${source}:${ticker}:${unit}`;
}

function uniquePriceRequestHoldings(holdings: Array<PriceRequestHolding & { symbol: string }>) {
  const byKey = new Map<string, PriceRequestHolding & { symbol: string }>();
  holdings.forEach((holding) => {
    const key = [
      holdingId(holding),
      holding.symbol,
      String(holding.priceSource ?? "").trim(),
      String(holding.priceTicker ?? "").trim(),
      String(holding.priceUnit ?? "").trim(),
    ].join(":");
    if (!byKey.has(key)) byKey.set(key, holding);
  });
  return Array.from(byKey.values());
}

function normalizeCoinGeckoId(value: string) {
  const clean = value.trim().toLowerCase();
  return coinGeckoIdAliases[clean] ?? clean;
}

function isTokenizedGoldCoinGeckoId(id: string) {
  return id === "pax-gold" || id === "tether-gold";
}

function coinGeckoUnit(holding: PriceRequestHolding) {
  const unit = String(holding.priceUnit ?? "").trim().toLowerCase();
  return unit === "g" || unit === "kg" ? unit : "toz";
}

function isTokenizedGoldHolding(holding: PriceRequestHolding & { symbol: string }) {
  const symbol = holding.symbol.trim().toLowerCase();
  const ticker = String(holding.priceTicker ?? "").trim().toLowerCase();
  return (
    isTokenizedGoldCoinGeckoId(coinGeckoId(holding.symbol, holding)) ||
    ["paxg", "paxgold", "ldpaxg", "xaut"].includes(symbol) ||
    ["paxg", "paxgold", "ldpaxg", "xaut"].includes(ticker)
  );
}

function convertTokenizedGoldPrice(price: number, holding: PriceRequestHolding & { symbol: string }) {
  if (!isTokenizedGoldHolding(holding)) return price;
  const unit = coinGeckoUnit(holding);
  if (unit === "g") return price / TROY_OUNCE_GRAMS;
  if (unit === "kg") return (price / TROY_OUNCE_GRAMS) * 1000;
  return price;
}

function convertMetalPriceFromTroyOunce(pricePerToz: number, unit: string) {
  if (unit === "g") return pricePerToz / TROY_OUNCE_GRAMS;
  if (unit === "kg") return (pricePerToz / TROY_OUNCE_GRAMS) * 1000;
  return pricePerToz;
}

function convertCoinGeckoPrice(price: number, holding: PriceRequestHolding & { symbol: string }, id: string) {
  if (!isTokenizedGoldCoinGeckoId(id)) return price;
  return convertTokenizedGoldPrice(price, holding);
}

function coinGeckoSourceTicker(id: string, holding: PriceRequestHolding) {
  return isTokenizedGoldCoinGeckoId(id) ? `${id}/${coinGeckoUnit(holding)}` : id;
}

function coinGeckoId(symbol: string, holding?: PriceRequestHolding) {
  const ticker = String(holding?.priceTicker ?? "").trim();
  if (ticker && String(holding?.priceSource ?? "") === "coingecko") return normalizeCoinGeckoId(ticker);
  const cleanSymbol = symbol.trim().toLowerCase();
  if (coinGeckoIdAliases[cleanSymbol]) return coinGeckoIdAliases[cleanSymbol];
  return String(holding?.asset ?? symbol)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function resolveFiatTarget(holding: PriceRequestHolding & { symbol: string }): string | null {
  const source = String(holding.priceSource ?? "auto");
  if (source === "fiat_fx") {
    return (
      normalizeFiatCode(holding.priceTicker) ??
      normalizeFiatCode(holding.symbol) ??
      normalizeFiatCode(holding.asset) ??
      (String(holding.priceTicker || holding.symbol).trim().toUpperCase().slice(0, 3) || null)
    );
  }
  if (source === "auto" || source === "") {
    return (
      normalizeFiatCode(holding.priceTicker) ??
      normalizeFiatCode(holding.symbol) ??
      normalizeFiatCode(holding.asset)
    );
  }
  return null;
}

function shouldSkipCoinGecko(symbol: string, holding?: PriceRequestHolding) {
  const cleanSymbol = symbol.trim().toLowerCase();
  if (cleanSymbol === "vwra" || cleanSymbol === "vwra.l") return true;

  const source = String(holding?.priceSource ?? "");
  if (source === "coingecko") return false;
  if (
    source === "manual" ||
    source === "fiat_fx" ||
    source === "binance_public" ||
    source === "twelve_data" ||
    source === "alpha_vantage" ||
    source === "finnhub" ||
    source === "metals_dev" ||
    source === "yahoo_finance" ||
    source === "coinmarketcap"
  ) {
    return true;
  }
  if (holding && resolveFiatTarget({ ...holding, symbol })) return true;
  const haystack = `${symbol} ${holding?.asset ?? ""} ${holding?.assetType ?? ""} ${holding?.investmentType ?? ""} ${holding?.assetMedium ?? ""}`.toLowerCase();
  return haystack.includes("cash") || haystack.includes("rupiah") || symbol.toUpperCase() === "IDR";
}

function metalCode(holding: PriceRequestHolding) {
  const ticker = String(holding.priceTicker ?? "").trim().toLowerCase();
  if (ticker) return ticker;
  const haystack = `${holding.asset ?? ""} ${holding.assetSymbol ?? ""}`.toLowerCase();
  if (haystack.includes("silver")) return "silver";
  if (haystack.includes("platinum")) return "platinum";
  if (haystack.includes("palladium")) return "palladium";
  return "gold";
}

function metalUnit(holding: PriceRequestHolding) {
  const unit = String(holding.priceUnit ?? "").trim().toLowerCase();
  return unit === "g" || unit === "kg" ? unit : "toz";
}

function alphaSymbol(symbol: string, holding?: PriceRequestHolding) {
  const ticker = String(holding?.priceTicker ?? "").trim();
  if (ticker && String(holding?.priceSource ?? "") === "alpha_vantage") return ticker.toUpperCase();
  return alphaVantageSymbolMap[symbol.toLowerCase()] ?? null;
}

function finnhubSymbol(symbol: string, holding?: PriceRequestHolding) {
  const ticker = String(holding?.priceTicker ?? "").trim();
  if (ticker && String(holding?.priceSource ?? "") === "finnhub") return ticker.toUpperCase();
  return finnhubSymbolMap[symbol.toLowerCase()] ?? null;
}

function yahooSymbol(symbol: string, holding?: PriceRequestHolding) {
  const ticker = String(holding?.priceTicker ?? "").trim();
  if (ticker && String(holding?.priceSource ?? "") === "yahoo_finance") return ticker.toUpperCase();
  return yahooSymbolMap[symbol.toLowerCase()] ?? null;
}

function twelveDataSymbol(symbol: string, holding?: PriceRequestHolding) {
  const ticker = String(holding?.priceTicker ?? "").trim();
  if (String(holding?.priceSource ?? "") === "twelve_data") {
    return (ticker || symbol).toUpperCase();
  }
  return null;
}

function alphaError(payload: Record<string, unknown>) {
  return String(payload["Error Message"] ?? payload.Note ?? payload.Information ?? "");
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchAlphaVantage<T>(params: Record<string, string>): Promise<T> {
  const url = new URL(ALPHA_BASE_URL);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error("Alpha Vantage request failed.");
  return (await response.json()) as T;
}

async function fetchOpenExchangeRatesToIdr(currency: string): Promise<number | null> {
  const code = currency.trim().toUpperCase();
  const response = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(code)}`, {
    cache: "no-store",
  });
  if (!response.ok) return null;
  const payload = (await response.json()) as { result?: string; rates?: Record<string, number> };
  if (payload.result !== "success") return null;
  const idr = Number(payload.rates?.IDR);
  return Number.isFinite(idr) && idr > 0 ? idr : null;
}

async function fetchFrankfurterToIdr(currency: string): Promise<number | null> {
  const code = currency.trim().toUpperCase();
  const response = await fetch(`https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(code)}&symbols=IDR`, {
    cache: "no-store",
  });
  if (!response.ok) return null;
  const payload = (await response.json()) as { rates?: Record<string, number> };
  const idr = Number(payload.rates?.IDR);
  return Number.isFinite(idr) && idr > 0 ? idr : null;
}

async function fetchYahooFxToIdr(currency: string): Promise<number | null> {
  const code = currency.trim().toUpperCase();
  const pair = code === "USD" ? "IDR=X" : `${code}IDR=X`;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(pair)}`;
  const response = await fetch(url, {
    cache: "no-store",
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    },
  });
  if (!response.ok) return null;
  const payload = await response.json();
  const price = Number(payload.chart?.result?.[0]?.meta?.regularMarketPrice);
  return Number.isFinite(price) && price > 0 ? price : null;
}

export async function fetchFiatFxRateToIdr(
  currency: string,
  alphaKey?: string,
  coinGeckoKey?: string,
): Promise<{ price: number; sourceTicker: string } | null> {
  const code = currency.trim().toUpperCase();
  if (!code) return null;
  if (code === "IDR") return { price: 1, sourceTicker: "IDR" };

  const cached = fiatFxCache.get(code);
  if (isFresh(cached)) {
    return { price: cached!.price, sourceTicker: cached!.sourceTicker };
  }

  const openErRate = await fetchOpenExchangeRatesToIdr(code).catch(() => null);
  if (openErRate) {
    fiatFxCache.set(code, { price: openErRate, source: "fiat_fx", sourceTicker: `${code}/IDR`, cachedAt: Date.now() });
    return { price: openErRate, sourceTicker: `${code}/IDR` };
  }

  const frankfurterRate = await fetchFrankfurterToIdr(code).catch(() => null);
  if (frankfurterRate) {
    fiatFxCache.set(code, { price: frankfurterRate, source: "fiat_fx", sourceTicker: `${code}/IDR (ECB)`, cachedAt: Date.now() });
    return { price: frankfurterRate, sourceTicker: `${code}/IDR (ECB)` };
  }

  const yahooRate = await fetchYahooFxToIdr(code).catch(() => null);
  if (yahooRate) {
    fiatFxCache.set(code, { price: yahooRate, source: "fiat_fx", sourceTicker: `${code}IDR=X`, cachedAt: Date.now() });
    return { price: yahooRate, sourceTicker: `${code}IDR=X` };
  }

  if (code === "USD") {
    const cgRate = await fetchCoinGeckoUsdToIdrRate(coinGeckoKey).catch(() => null);
    if (cgRate) {
      fiatFxCache.set(code, { price: cgRate, source: "fiat_fx", sourceTicker: "USD/IDR (USDT)", cachedAt: Date.now() });
      return { price: cgRate, sourceTicker: "USD/IDR (USDT)" };
    }
    if (alphaKey) {
      const payload = await fetchAlphaVantage<Record<string, unknown>>({
        function: "CURRENCY_EXCHANGE_RATE",
        from_currency: "USD",
        to_currency: "IDR",
        apikey: alphaKey,
      }).catch(() => null);
      const exchange = payload?.["Realtime Currency Exchange Rate"] as Record<string, unknown> | undefined;
      const alphaRate = Number(exchange?.["5. Exchange Rate"]);
      if (Number.isFinite(alphaRate) && alphaRate > 0) {
        fiatFxCache.set(code, { price: alphaRate, source: "fiat_fx", sourceTicker: "USD/IDR", cachedAt: Date.now() });
        return { price: alphaRate, sourceTicker: "USD/IDR" };
      }
    }
  }

  return null;
}

export async function getUsdIdrRate(alphaKey = "", coinGeckoApiKey = ""): Promise<number | null> {
  const fx = await fetchFiatFxRateToIdr("USD", alphaKey, coinGeckoApiKey);
  return fx?.price ?? null;
}

async function usdToIdrRate(apiKey: string, coinGeckoApiKey?: string) {
  const fx = await fetchFiatFxRateToIdr("USD", apiKey, coinGeckoApiKey);
  if (fx?.price) return fx.price;
  throw new Error("USD/IDR rate tidak tersedia.");
}

async function quoteAlphaVantagePrice(symbol: string, apiKey: string, rate: number, holding?: PriceRequestHolding) {
  const mappedSymbol = alphaSymbol(symbol, holding);
  if (!mappedSymbol) return null;
  const payload = await fetchAlphaVantage<Record<string, unknown>>({
    function: "GLOBAL_QUOTE",
    symbol: mappedSymbol,
    apikey: apiKey,
  });
  const message = alphaError(payload);
  if (message) throw new Error(message);
  const quote = payload["Global Quote"] as Record<string, unknown> | undefined;
  const usdPrice = Number(quote?.["05. price"]);
  return Number.isFinite(usdPrice) && usdPrice > 0 ? { price: usdPrice * rate, sourceTicker: mappedSymbol } : null;
}

async function fetchCoinGeckoUsdToIdrRate(apiKey?: string) {
  const headers: Record<string, string> = {};
  if (apiKey) {
    headers["x-cg-demo-api-key"] = apiKey;
  }
  const response = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=idr", {
    cache: "no-store",
    headers,
  });
  if (!response.ok) throw new Error("CoinGecko USD/IDR request failed.");
  const payload = (await response.json()) as { tether?: { idr?: number } };
  const rate = payload.tether?.idr;
  return Number.isFinite(rate) && Number(rate) > 0 ? Number(rate) : null;
}

async function fetchCoinGeckoPrices(holdings: Array<PriceRequestHolding & { symbol: string }>, apiKey: string) {
  const ids = [...new Set(holdings.map((holding) => coinGeckoId(holding.symbol, holding)).filter(Boolean))];
  const prices = new Map<string, { price: number; sourceTicker: string; holding: PriceRequestHolding & { symbol: string } }>();
  if (ids.length === 0) return prices;

  const response = await fetch(
    `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids.join(","))}&vs_currencies=idr`,
    {
      cache: "no-store",
      headers: {
        "x-cg-demo-api-key": apiKey,
      },
    },
  );
  if (!response.ok) throw new Error("CoinGecko price request failed.");
  const payload = (await response.json()) as Record<string, { idr?: number }>;
  holdings.forEach((holding) => {
    const id = coinGeckoId(holding.symbol, holding);
    const price = payload[id]?.idr;
    if (Number.isFinite(price)) {
      prices.set(priceCacheKeyForHolding(holding), {
        price: convertCoinGeckoPrice(Number(price), holding, id),
        sourceTicker: coinGeckoSourceTicker(id, holding),
        holding,
      });
    }
  });
  return prices;
}

async function fetchBinancePublicPrices(holdings: Array<PriceRequestHolding & { symbol: string }>, rate: number) {
  const prices = new Map<string, { price: number; sourceTicker: string; holding: PriceRequestHolding & { symbol: string } }>();
  if (holdings.length === 0 || !Number.isFinite(rate) || rate <= 0) return prices;

  const response = await fetch("https://api.binance.com/api/v3/ticker/price", { cache: "no-store" });
  if (!response.ok) throw new Error(`Binance Public request failed (${response.status})`);
  const payload = (await response.json()) as Array<{ symbol?: string; price?: string }>;
  const map = new Map<string, number>([
    ["USDT", 1],
    ["USDC", 1],
    ["FDUSD", 1],
    ["BUSD", 1],
  ]);

  payload.forEach((item) => {
    const sym = String(item.symbol ?? "").toUpperCase();
    const p = Number(item.price);
    if (!Number.isFinite(p) || p <= 0) return;
    if (sym.endsWith("USDT")) {
      map.set(sym.replace(/USDT$/, ""), p);
    }
  });

  holdings.forEach((holding) => {
    const rawTicker = String(holding.priceTicker ?? "").trim().toUpperCase() || holding.symbol.toUpperCase();
    const cleanTicker = rawTicker.replace(/USDT$/i, "").replace(/^LD/, "");
    const usdPrice = map.get(rawTicker) ?? map.get(cleanTicker);
    if (Number.isFinite(usdPrice) && Number(usdPrice) > 0) {
      const idrPrice = convertTokenizedGoldPrice(Number(usdPrice) * rate, holding);
      prices.set(priceCacheKeyForHolding(holding), {
        price: idrPrice,
        sourceTicker: cleanTicker === "USDT" || cleanTicker === "USDC" ? `${cleanTicker}/IDR` : `${cleanTicker}USDT`,
        holding,
      });
    }
  });

  return prices;
}

async function fetchMetalsDevPrice(holding: PriceRequestHolding & { symbol: string }, apiKey: string) {
  const url = new URL(METALS_DEV_BASE_URL);
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("currency", "IDR");
  url.searchParams.set("unit", metalUnit(holding));

  const response = await fetch(url, {
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error("Metals.dev price request failed.");

  const payload = (await response.json()) as {
    status?: string;
    error_message?: string;
    metals?: Record<string, number>;
  };
  if (payload.status === "failure") throw new Error(payload.error_message ?? "Metals.dev price request failed.");

  const price = payload.metals?.[metalCode(holding)];
  return Number.isFinite(price) && Number(price) > 0
    ? { price: Number(price), sourceTicker: `${metalCode(holding)}/${metalUnit(holding)}` }
    : null;
}

async function fetchMetalFallbackFromYahoo(holding: PriceRequestHolding & { symbol: string }, usdRate: number) {
  const code = metalCode(holding);
  const ticker = metalYahooFutureMap[code] ?? "GC=F";
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}`;
  const response = await fetch(url, {
    cache: "no-store",
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    },
  });
  if (!response.ok) return null;
  const payload = await response.json();
  const usdPerToz = Number(payload.chart?.result?.[0]?.meta?.regularMarketPrice);
  if (!Number.isFinite(usdPerToz) || usdPerToz <= 0) return null;
  const unit = metalUnit(holding);
  const idrPrice = convertMetalPriceFromTroyOunce(usdPerToz * usdRate, unit);
  return { price: idrPrice, sourceTicker: `${ticker}/${unit}` };
}

async function fetchFinnhubPrice(symbol: string, apiKey: string, rate: number, holding?: PriceRequestHolding) {
  const mappedSymbol = finnhubSymbol(symbol, holding);
  if (!mappedSymbol) return null;

  const url = new URL(`${FINNHUB_BASE_URL}/quote`);
  url.searchParams.set("symbol", mappedSymbol);
  url.searchParams.set("token", apiKey);

  const response = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Finnhub quote request failed.");

  const payload = (await response.json()) as { c?: number; error?: string };
  if (payload.error) throw new Error(payload.error);
  const price = Number(payload.c);
  return Number.isFinite(price) && price > 0 ? { price: price * rate, sourceTicker: mappedSymbol } : null;
}

async function fetchYahooFinancePrice(
  symbol: string,
  usdRate: number,
  holding?: PriceRequestHolding,
  alphaKey?: string,
  coinGeckoKey?: string,
) {
  const mappedSymbol = yahooSymbol(symbol, holding);
  if (!mappedSymbol) return null;

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(mappedSymbol)}`;
  const response = await fetch(url, {
    cache: "no-store",
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });
  if (!response.ok) return null;

  const payload = await response.json();
  const result = payload.chart?.result?.[0];
  if (!result) return null;

  const price = Number(result.meta?.regularMarketPrice);
  const currency = String(result.meta?.currency ?? "USD");

  if (!Number.isFinite(price) || price <= 0) return null;

  if (currency === "IDR") {
    return { price, sourceTicker: mappedSymbol };
  }

  if (currency === "GBp" || currency === "GBX") {
    const gbpRate = await fetchFiatFxRateToIdr("GBP", alphaKey, coinGeckoKey);
    const multiplier = gbpRate?.price ?? usdRate;
    return { price: (price / 100) * multiplier, sourceTicker: mappedSymbol };
  }

  if (currency.toUpperCase() === "USD") {
    return { price: price * usdRate, sourceTicker: mappedSymbol };
  }

  const fx = await fetchFiatFxRateToIdr(currency.toUpperCase(), alphaKey, coinGeckoKey);
  return { price: price * (fx?.price ?? usdRate), sourceTicker: mappedSymbol };
}

async function fetchTwelveDataPrice(
  symbol: string,
  apiKey: string,
  usdRate: number,
  holding?: PriceRequestHolding,
  alphaKey?: string,
  coinGeckoKey?: string,
) {
  const mappedSymbol = twelveDataSymbol(symbol, holding);
  if (!mappedSymbol || !apiKey) return null;

  const quoteUrl = new URL(`${TWELVE_DATA_BASE_URL}/quote`);
  quoteUrl.searchParams.set("symbol", mappedSymbol);
  quoteUrl.searchParams.set("apikey", apiKey);

  const response = await fetch(quoteUrl, { cache: "no-store" });
  if (response.ok) {
    const payload = (await response.json()) as {
      status?: string;
      close?: string;
      price?: string;
      currency?: string;
    };
    if (payload.status !== "error") {
      const rawPrice = Number(payload.close ?? payload.price);
      if (Number.isFinite(rawPrice) && rawPrice > 0) {
        const cur = String(payload.currency ?? "USD").trim().toUpperCase();
        if (cur === "IDR") return { price: rawPrice, sourceTicker: mappedSymbol };
        if (cur === "USD") return { price: rawPrice * usdRate, sourceTicker: mappedSymbol };
        const fx = await fetchFiatFxRateToIdr(cur, alphaKey, coinGeckoKey);
        return { price: rawPrice * (fx?.price ?? usdRate), sourceTicker: mappedSymbol };
      }
    }
  }

  const priceUrl = new URL(`${TWELVE_DATA_BASE_URL}/price`);
  priceUrl.searchParams.set("symbol", mappedSymbol);
  priceUrl.searchParams.set("apikey", apiKey);
  const priceRes = await fetch(priceUrl, { cache: "no-store" });
  if (!priceRes.ok) return null;
  const pricePayload = (await priceRes.json()) as { price?: string; status?: string };
  if (pricePayload.status === "error") return null;
  const rawPrice = Number(pricePayload.price);
  return Number.isFinite(rawPrice) && rawPrice > 0 ? { price: rawPrice * usdRate, sourceTicker: mappedSymbol } : null;
}

type CoinMarketCapQuote = {
  IDR?: {
    price?: number;
  };
};

type CoinMarketCapItem = {
  id?: number | string;
  symbol?: string;
  is_active?: number;
  cmc_rank?: number | null;
  quote?: CoinMarketCapQuote;
};

type CoinMarketCapPayload = {
  data?: Record<string, CoinMarketCapItem | CoinMarketCapItem[]>;
};

type CoinMarketCapFetchResult = {
  type: "symbol" | "id";
  data: CoinMarketCapPayload;
};

async function fetchCoinMarketCapPrices(holdings: Array<PriceRequestHolding & { symbol: string }>, apiKey: string) {
  const prices = new Map<string, { price: number; sourceTicker: string; holding: PriceRequestHolding & { symbol: string } }>();
  if (holdings.length === 0) return prices;

  const ids: string[] = [];
  const symbols: string[] = [];

  holdings.forEach((holding) => {
    const ticker = String(holding.priceTicker ?? "").trim();
    if (ticker && /^\d+$/.test(ticker)) {
      ids.push(ticker);
    } else {
      const sym = ticker || holding.symbol;
      symbols.push(sym.trim().toUpperCase());
    }
  });

  const promises: Promise<CoinMarketCapFetchResult>[] = [];

  if (symbols.length > 0) {
    const url = `https://pro-api.coinmarketcap.com/v2/cryptocurrency/quotes/latest?symbol=${encodeURIComponent([...new Set(symbols)].join(","))}&convert=IDR`;
    promises.push(
      fetch(url, {
        headers: {
          "X-CMC_PRO_API_KEY": apiKey,
          Accept: "application/json",
        },
        cache: "no-store",
      }).then(async (res) => {
        if (!res.ok) throw new Error(`CoinMarketCap symbols request failed with status ${res.status}`);
        return { type: "symbol", data: await res.json() };
      }),
    );
  }

  if (ids.length > 0) {
    const url = `https://pro-api.coinmarketcap.com/v2/cryptocurrency/quotes/latest?id=${encodeURIComponent([...new Set(ids)].join(","))}&convert=IDR`;
    promises.push(
      fetch(url, {
        headers: {
          "X-CMC_PRO_API_KEY": apiKey,
          Accept: "application/json",
        },
        cache: "no-store",
      }).then(async (res) => {
        if (!res.ok) throw new Error(`CoinMarketCap IDs request failed with status ${res.status}`);
        return { type: "id", data: await res.json() };
      }),
    );
  }

  try {
    const results = await Promise.all(promises);
    results.forEach((res) => {
      if (!res.data || !res.data.data) return;
      const dataMap = res.data.data;

      holdings.forEach((holding) => {
        const ticker = String(holding.priceTicker ?? "").trim();
        const isId = ticker && /^\d+$/.test(ticker);
        const key = isId ? ticker : (ticker || holding.symbol).trim().toUpperCase();

        const itemOrArray = dataMap[key];
        let bestItem: CoinMarketCapItem | null = null;

        if (Array.isArray(itemOrArray)) {
          const activeItems = itemOrArray.filter(
            (i) => i && i.is_active === 1 && i.quote && i.quote["IDR"] && Number.isFinite(i.quote["IDR"].price),
          );
          if (activeItems.length > 0) {
            activeItems.sort((a, b) => {
              const rankA = a.cmc_rank !== null && a.cmc_rank !== undefined ? a.cmc_rank : Infinity;
              const rankB = b.cmc_rank !== null && b.cmc_rank !== undefined ? b.cmc_rank : Infinity;
              return rankA - rankB;
            });
            bestItem = activeItems[0];
          }
        } else if (itemOrArray && typeof itemOrArray === "object") {
          bestItem = itemOrArray;
        }

        if (bestItem && bestItem.quote && bestItem.quote["IDR"]) {
          const price = Number(bestItem.quote["IDR"].price);
          if (Number.isFinite(price)) {
            prices.set(priceCacheKeyForHolding(holding), {
              price: convertTokenizedGoldPrice(price, holding),
              sourceTicker: `${String(bestItem.id || bestItem.symbol)}${isTokenizedGoldHolding(holding) ? `/${coinGeckoUnit(holding)}` : ""}`,
              holding,
            });
          }
        }
      });
    });
  } catch (err) {
    console.error("CoinMarketCap fetch prices error:", err);
  }

  return prices;
}

export async function resolveLivePrices(body: LivePriceRequestBody): Promise<LivePriceResult> {
  const requestHoldings = Array.isArray(body.holdings) ? (body.holdings as PriceRequestHolding[]) : [];
  const symbolHoldings: PriceRequestHolding[] = Array.isArray(body.symbols)
    ? body.symbols.map((symbol) => ({ assetSymbol: String(symbol) }))
    : [];
  const holdings = uniquePriceRequestHoldings(
    [...requestHoldings, ...symbolHoldings]
      .map((holding) => ({ ...holding, symbol: holdingSymbol(holding) }))
      .filter((holding) => holding.symbol),
  );
  const result: LivePriceResult = {
    prices: {},
    sources: {},
    sourceTickers: {},
    cachedAt: {},
    holdingPrices: {},
    holdingSources: {},
    holdingSourceTickers: {},
    holdingCachedAt: {},
  };

  const alphaKey = String(body.alphaVantageApiKey ?? "").trim() || DEFAULT_ALPHA_VANTAGE_API_KEY;
  const coinGeckoApiKey = String(body.coinGeckoApiKey ?? "").trim() || DEFAULT_COINGECKO_API_KEY;
  const coinMarketCapApiKey = String(body.coinMarketCapApiKey ?? "").trim() || DEFAULT_COINMARKETCAP_API_KEY;
  const finnhubApiKey = String(body.finnhubApiKey ?? "").trim() || DEFAULT_FINNHUB_API_KEY;
  const metalsDevApiKey = String(body.metalsDevApiKey ?? "").trim() || DEFAULT_METALS_DEV_API_KEY;
  const twelveDataApiKey = String(body.twelveDataApiKey ?? "").trim();
  const rate = await usdToIdrRate(alphaKey, coinGeckoApiKey).catch(() => null);

  const missingHoldings = holdings.filter((holding) => {
    const source = String(holding.priceSource ?? "auto");
    if (source === "manual") {
      return false;
    }

    const fiatCode = resolveFiatTarget(holding);
    if (fiatCode === "IDR") {
      priceCache.set(priceCacheKeyForHolding(holding), {
        price: 1,
        source: "fiat",
        sourceTicker: "IDR",
        cachedAt: Date.now(),
      });
      return false;
    }

    if (fiatCode === "USD" && rate) {
      priceCache.set(priceCacheKeyForHolding(holding), {
        price: rate,
        source: source === "fiat_fx" ? "fiat_fx" : "fiat",
        sourceTicker: "USD/IDR",
        cachedAt: Date.now(),
      });
      return false;
    }

    const entry = priceCache.get(priceCacheKeyForHolding(holding));
    if (isFresh(entry)) {
      return false;
    }
    return true;
  });

  if (missingHoldings.length > 0) {
    // 1. Non-USD Fiat FX candidates (EUR, SGD, GBP, JPY, etc.)
    const fiatCandidates = missingHoldings.filter((holding) => Boolean(resolveFiatTarget(holding)));
    for (const holding of fiatCandidates) {
      const targetCurrency = resolveFiatTarget(holding);
      if (!targetCurrency) continue;
      const fx = await fetchFiatFxRateToIdr(targetCurrency, alphaKey, coinGeckoApiKey).catch(() => null);
      if (fx) {
        priceCache.set(priceCacheKeyForHolding(holding), {
          price: fx.price,
          source: String(holding.priceSource ?? "") === "fiat_fx" ? "fiat_fx" : "fiat",
          sourceTicker: fx.sourceTicker,
          cachedAt: Date.now(),
        });
      }
    }

    // 2. Metals.dev (with Yahoo Metal Futures fallback)
    const metalsCandidates = missingHoldings.filter((holding) => String(holding.priceSource ?? "") === "metals_dev");
    for (const holding of metalsCandidates) {
      const metalRes = await fetchMetalsDevPrice(holding, metalsDevApiKey).catch(() => null);
      if (metalRes) {
        priceCache.set(priceCacheKeyForHolding(holding), {
          price: metalRes.price,
          source: "metals_dev",
          sourceTicker: metalRes.sourceTicker,
          cachedAt: Date.now(),
        });
      } else if (rate) {
        const fallback = await fetchMetalFallbackFromYahoo(holding, rate).catch(() => null);
        if (fallback) {
          priceCache.set(priceCacheKeyForHolding(holding), {
            price: fallback.price,
            source: "yahoo_finance",
            sourceTicker: fallback.sourceTicker,
            cachedAt: Date.now(),
          });
        }
      }
    }

    // 3. Binance Public (explicit binance_public)
    const binanceCandidates = missingHoldings.filter((holding) => String(holding.priceSource ?? "") === "binance_public");
    if (binanceCandidates.length > 0 && rate) {
      const binancePrices = await fetchBinancePublicPrices(binanceCandidates, rate).catch(() => new Map());
      binancePrices.forEach(({ price, sourceTicker }, key) => {
        priceCache.set(key, { price, source: "binance_public", sourceTicker, cachedAt: Date.now() });
      });
    }

    // 4. CoinMarketCap (explicit coinmarketcap)
    const cmcCandidates = missingHoldings.filter((holding) => String(holding.priceSource ?? "") === "coinmarketcap");
    if (cmcCandidates.length > 0) {
      const cmcPrices = await fetchCoinMarketCapPrices(cmcCandidates, coinMarketCapApiKey).catch(() => new Map());
      cmcPrices.forEach(({ price, sourceTicker }, key) => {
        priceCache.set(key, { price, source: "coinmarketcap", sourceTicker, cachedAt: Date.now() });
      });
    }

    // 5. CoinGecko (explicit coingecko or auto crypto), with CMC + Binance Public fallbacks
    const coinCandidates = missingHoldings.filter(
      (holding) =>
        !isFresh(priceCache.get(priceCacheKeyForHolding(holding))) &&
        !shouldSkipCoinGecko(holding.symbol, holding),
    );
    if (coinCandidates.length > 0) {
      try {
        const coinPrices = await fetchCoinGeckoPrices(coinCandidates, coinGeckoApiKey);
        coinPrices.forEach(({ price, sourceTicker }, key) => {
          priceCache.set(key, { price, source: "coingecko", sourceTicker, cachedAt: Date.now() });
        });
      } catch (err) {
        console.warn("CoinGecko fetch failed, trying fallbacks:", err);
      }

      const stillMissingCoins = coinCandidates.filter(
        (holding) => !isFresh(priceCache.get(priceCacheKeyForHolding(holding))),
      );
      if (stillMissingCoins.length > 0) {
        const cmcFallback = await fetchCoinMarketCapPrices(stillMissingCoins, coinMarketCapApiKey).catch(() => new Map());
        cmcFallback.forEach(({ price, sourceTicker }, key) => {
          priceCache.set(key, { price, source: "coinmarketcap", sourceTicker, cachedAt: Date.now() });
        });
      }

      const stillMissingAfterCmc = coinCandidates.filter(
        (holding) => !isFresh(priceCache.get(priceCacheKeyForHolding(holding))),
      );
      if (stillMissingAfterCmc.length > 0 && rate) {
        const binanceFallback = await fetchBinancePublicPrices(stillMissingAfterCmc, rate).catch(() => new Map());
        binanceFallback.forEach(({ price, sourceTicker }, key) => {
          priceCache.set(key, { price, source: "binance_public", sourceTicker, cachedAt: Date.now() });
        });
      }
    }

    // 6. Twelve Data (explicit twelve_data)
    const twelveCandidates = missingHoldings.filter(
      (holding) =>
        !isFresh(priceCache.get(priceCacheKeyForHolding(holding))) &&
        Boolean(twelveDataSymbol(holding.symbol, holding)),
    );
    if (twelveCandidates.length > 0 && rate && twelveDataApiKey) {
      for (const holding of twelveCandidates) {
        const tdRes = await fetchTwelveDataPrice(
          holding.symbol,
          twelveDataApiKey,
          rate,
          holding,
          alphaKey,
          coinGeckoApiKey,
        ).catch(() => null);
        if (tdRes) {
          priceCache.set(priceCacheKeyForHolding(holding), {
            price: tdRes.price,
            source: "twelve_data",
            sourceTicker: tdRes.sourceTicker,
            cachedAt: Date.now(),
          });
        }
      }
    }

    // 7. Yahoo Finance
    const yahooCandidates = missingHoldings.filter(
      (holding) =>
        !isFresh(priceCache.get(priceCacheKeyForHolding(holding))) &&
        Boolean(yahooSymbol(holding.symbol, holding)),
    );
    if (yahooCandidates.length > 0 && rate) {
      for (const holding of yahooCandidates) {
        const yRes = await fetchYahooFinancePrice(holding.symbol, rate, holding, alphaKey, coinGeckoApiKey).catch(() => null);
        if (yRes) {
          priceCache.set(priceCacheKeyForHolding(holding), {
            price: yRes.price,
            source: "yahoo_finance",
            sourceTicker: yRes.sourceTicker,
            cachedAt: Date.now(),
          });
        }
      }
    }

    // 8. Alpha Vantage
    const alphaCandidates = missingHoldings.filter(
      (holding) =>
        !isFresh(priceCache.get(priceCacheKeyForHolding(holding))) &&
        Boolean(alphaSymbol(holding.symbol, holding)),
    );
    if (alphaCandidates.length > 0 && rate) {
      for (const [index, holding] of alphaCandidates.entries()) {
        if (index > 0) await wait(1200);
        const aRes = await quoteAlphaVantagePrice(holding.symbol, alphaKey, rate, holding).catch(() => null);
        if (aRes) {
          priceCache.set(priceCacheKeyForHolding(holding), {
            price: aRes.price,
            source: "alpha_vantage",
            sourceTicker: aRes.sourceTicker,
            cachedAt: Date.now(),
          });
        }
      }
    }

    // 9. Finnhub
    const finnhubCandidates = missingHoldings.filter(
      (holding) =>
        !isFresh(priceCache.get(priceCacheKeyForHolding(holding))) &&
        Boolean(finnhubSymbol(holding.symbol, holding)),
    );
    if (finnhubCandidates.length > 0 && rate) {
      for (const holding of finnhubCandidates) {
        const fRes = await fetchFinnhubPrice(holding.symbol, finnhubApiKey, rate, holding).catch(() => null);
        if (fRes) {
          priceCache.set(priceCacheKeyForHolding(holding), {
            price: fRes.price,
            source: "finnhub",
            sourceTicker: fRes.sourceTicker,
            cachedAt: Date.now(),
          });
        }
      }
    }
  }

  holdings.forEach((holding) => {
    const entry = priceCache.get(priceCacheKeyForHolding(holding));
    if (!entry) return;
    const symbol = holding.symbol;
    const id = holdingId(holding);

    if (result.prices[symbol] === undefined) {
      result.prices[symbol] = entry.price;
      result.sources[symbol] = entry.source;
      result.sourceTickers[symbol] = entry.sourceTicker;
      result.cachedAt[symbol] = new Date(entry.cachedAt).toISOString();
    }

    result.holdingPrices[id] = entry.price;
    result.holdingSources[id] = entry.source;
    result.holdingSourceTickers[id] = entry.sourceTicker;
    result.holdingCachedAt[id] = new Date(entry.cachedAt).toISOString();
  });

  if (rate) {
    result.usdIdrRate = rate;
  }

  return result;
}
