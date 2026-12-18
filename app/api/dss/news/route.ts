import { NextRequest, NextResponse } from "next/server";
import { fetchCachedDssNews, type DssNewsSecrets } from "@/lib/dss-news";
import { loadServerSecureCredentials, userIdFromBearerToken } from "@/lib/server-secure-credentials";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const assetsRaw = sp.get("assets") ?? "";
    const topicsRaw = sp.get("topics") ?? "";
    const regionRaw = sp.get("region") ?? "all";
    const ttlRaw = Number(sp.get("ttl") ?? "15");
    const enableRss = sp.get("rss") !== "0";
    const providersRaw = sp.get("providers") ?? "";
    const forceRefresh = sp.get("refresh") === "1";

    const assets = assetsRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);

    const topics = topicsRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);

    const region: "all" | "global" | "id" =
      regionRaw === "global" || regionRaw === "id" || regionRaw === "all" ? regionRaw : "all";
    const cacheTtlMinutes: 15 | 30 | 60 = ttlRaw === 30 || ttlRaw === 60 ? ttlRaw : 15;

    const providerSet = new Set(
      providersRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );
    const enabledProviders = {
      finnhub: providerSet.has("finnhub"),
      alphaVantage: providerSet.has("alphaVantage"),
      marketaux: providerSet.has("marketaux"),
      gnews: providerSet.has("gnews"),
    };

    const secrets: DssNewsSecrets = {
      finnhubApiKey: process.env.FINNHUB_API_KEY?.trim(),
      alphaVantageApiKey: process.env.ALPHA_VANTAGE_API_KEY?.trim(),
      marketauxApiKey: process.env.MARKETAUX_API_KEY?.trim(),
      gnewsApiKey: process.env.GNEWS_API_KEY?.trim(),
    };

    const anyExternalApi =
      enabledProviders.finnhub ||
      enabledProviders.alphaVantage ||
      enabledProviders.marketaux ||
      enabledProviders.gnews;

    if (anyExternalApi) {
      const auth = userIdFromBearerToken(request);
      if (auth) {
        const loaded = await loadServerSecureCredentials({
          type: "news_service",
          connectionId: "main",
          token: auth.token,
          userId: auth.userId,
          fallbackUid: auth.fallbackUid,
        });
        if (loaded.ok && loaded.credentials) {
          if (loaded.credentials.finnhubApiKey) secrets.finnhubApiKey = loaded.credentials.finnhubApiKey;
          if (loaded.credentials.alphaVantageApiKey) secrets.alphaVantageApiKey = loaded.credentials.alphaVantageApiKey;
          if (loaded.credentials.marketauxApiKey) secrets.marketauxApiKey = loaded.credentials.marketauxApiKey;
          if (loaded.credentials.gnewsApiKey) secrets.gnewsApiKey = loaded.credentials.gnewsApiKey;
        }
      }
    }

    const result = await fetchCachedDssNews({
      assets,
      topics,
      region,
      cacheTtlMinutes,
      enableRss,
      enabledProviders,
      secrets,
      forceRefresh,
    });

    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "private, max-age=300, stale-while-revalidate=900",
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        articles: [],
        cached: false,
        fetchedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 900_000).toISOString(),
        ttlMinutes: 15,
        sourcesUsed: [],
        warnings: [error instanceof Error ? error.message : "Gagal memuat berita finansial."],
      },
      { status: 500 },
    );
  }
}
