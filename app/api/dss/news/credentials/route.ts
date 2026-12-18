import { NextResponse } from "next/server";
import {
  loadServerSecureCredentials,
  maskKeyHint,
  saveServerSecureCredentials,
  userIdFromBearerToken,
} from "@/lib/server-secure-credentials";

export const runtime = "nodejs";

type NewsProviderKeyField =
  | "finnhubApiKey"
  | "alphaVantageApiKey"
  | "marketauxApiKey"
  | "gnewsApiKey";

const FIELD_TO_PROVIDER: Record<NewsProviderKeyField, "finnhub" | "alphaVantage" | "marketaux" | "gnews"> = {
  finnhubApiKey: "finnhub",
  alphaVantageApiKey: "alphaVantage",
  marketauxApiKey: "marketaux",
  gnewsApiKey: "gnews",
};

const PROVIDER_TO_FIELD: Record<"finnhub" | "alphaVantage" | "marketaux" | "gnews", NewsProviderKeyField> = {
  finnhub: "finnhubApiKey",
  alphaVantage: "alphaVantageApiKey",
  marketaux: "marketauxApiKey",
  gnews: "gnewsApiKey",
};

function getEnvNewsSecrets(): Record<NewsProviderKeyField, string> {
  return {
    finnhubApiKey: process.env.FINNHUB_API_KEY?.trim() ?? "",
    alphaVantageApiKey: process.env.ALPHA_VANTAGE_API_KEY?.trim() ?? "",
    marketauxApiKey: process.env.MARKETAUX_API_KEY?.trim() ?? "",
    gnewsApiKey: process.env.GNEWS_API_KEY?.trim() ?? "",
  };
}

function buildSafeStatusPayload(
  vaultCreds: Record<string, string> | null,
  envCreds: Record<NewsProviderKeyField, string>,
) {
  const configured = {
    finnhub: Boolean(vaultCreds?.finnhubApiKey || envCreds.finnhubApiKey),
    alphaVantage: Boolean(vaultCreds?.alphaVantageApiKey || envCreds.alphaVantageApiKey),
    marketaux: Boolean(vaultCreds?.marketauxApiKey || envCreds.marketauxApiKey),
    gnews: Boolean(vaultCreds?.gnewsApiKey || envCreds.gnewsApiKey),
  };

  const hints = {
    finnhub: vaultCreds?.finnhubApiKey
      ? maskKeyHint(vaultCreds.finnhubApiKey)
      : envCreds.finnhubApiKey
        ? `ENV (${maskKeyHint(envCreds.finnhubApiKey)})`
        : "",
    alphaVantage: vaultCreds?.alphaVantageApiKey
      ? maskKeyHint(vaultCreds.alphaVantageApiKey)
      : envCreds.alphaVantageApiKey
        ? `ENV (${maskKeyHint(envCreds.alphaVantageApiKey)})`
        : "",
    marketaux: vaultCreds?.marketauxApiKey
      ? maskKeyHint(vaultCreds.marketauxApiKey)
      : envCreds.marketauxApiKey
        ? `ENV (${maskKeyHint(envCreds.marketauxApiKey)})`
        : "",
    gnews: vaultCreds?.gnewsApiKey
      ? maskKeyHint(vaultCreds.gnewsApiKey)
      : envCreds.gnewsApiKey
        ? `ENV (${maskKeyHint(envCreds.gnewsApiKey)})`
        : "",
  };

  return { configured, hints };
}

export async function GET(request: Request) {
  const envCreds = getEnvNewsSecrets();
  const auth = userIdFromBearerToken(request);
  if (!auth) {
    return NextResponse.json({
      authenticated: false,
      ...buildSafeStatusPayload(null, envCreds),
    });
  }

  try {
    const loaded = await loadServerSecureCredentials({
      type: "news_service",
      connectionId: "main",
      token: auth.token,
      userId: auth.userId,
      fallbackUid: auth.fallbackUid,
    });

    if (!loaded.ok) {
      return NextResponse.json(
        {
          authenticated: true,
          ...buildSafeStatusPayload(null, envCreds),
          warning: loaded.error,
        },
        { status: loaded.status },
      );
    }

    return NextResponse.json({
      authenticated: true,
      ...buildSafeStatusPayload(loaded.credentials, envCreds),
    });
  } catch (error) {
    return NextResponse.json(
      {
        authenticated: true,
        ...buildSafeStatusPayload(null, envCreds),
        error: error instanceof Error ? error.message : "Gagal membaca status News API vault.",
      },
      { status: 500 },
    );
  }
}

async function testNewsProviderKey(
  provider: "finnhub" | "alphaVantage" | "marketaux" | "gnews",
  apiKey: string,
): Promise<{ ok: boolean; message: string; sampleCount?: number }> {
  if (provider === "finnhub") {
    const res = await fetch(
      `https://finnhub.io/api/v1/news?category=general&token=${encodeURIComponent(apiKey)}`,
      { cache: "no-store", signal: AbortSignal.timeout(8000) },
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || (json && !Array.isArray(json) && json.error)) {
      return { ok: false, message: json?.error ?? `Finnhub error (${res.status})` };
    }
    const count = Array.isArray(json) ? json.length : 0;
    return { ok: true, message: `Finnhub valid · ${count} artikel siap diambil.`, sampleCount: count };
  }

  if (provider === "alphaVantage") {
    const res = await fetch(
      `https://www.alphavantage.co/query?function=NEWS_SENTIMENT&limit=5&apikey=${encodeURIComponent(apiKey)}`,
      { cache: "no-store", signal: AbortSignal.timeout(8000) },
    );
    const json = (await res.json().catch(() => ({}))) as {
      Information?: string;
      Note?: string;
      Error?: string;
      feed?: unknown[];
    };
    if (!res.ok || json.Error || json.Information || json.Note) {
      return {
        ok: false,
        message: json.Error || json.Information || json.Note || `Alpha Vantage error (${res.status})`,
      };
    }
    const count = Array.isArray(json.feed) ? json.feed.length : 0;
    return { ok: true, message: `Alpha Vantage Sentiment valid · ${count} artikel sampel.`, sampleCount: count };
  }

  if (provider === "marketaux") {
    const res = await fetch(
      `https://api.marketaux.com/v1/news/all?language=en&limit=3&api_token=${encodeURIComponent(apiKey)}`,
      { cache: "no-store", signal: AbortSignal.timeout(8000) },
    );
    const json = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
      data?: unknown[];
    };
    if (!res.ok || json.error) {
      return { ok: false, message: json.error?.message ?? `Marketaux error (${res.status})` };
    }
    const count = Array.isArray(json.data) ? json.data.length : 0;
    return { ok: true, message: `Marketaux valid · ${count} artikel sampel.`, sampleCount: count };
  }

  const res = await fetch(
    `https://gnews.io/api/v4/search?q=finance&lang=en&max=3&apikey=${encodeURIComponent(apiKey)}`,
    { cache: "no-store", signal: AbortSignal.timeout(8000) },
  );
  const json = (await res.json().catch(() => ({}))) as {
    errors?: string[];
    articles?: unknown[];
  };
  if (!res.ok || (Array.isArray(json.errors) && json.errors.length > 0)) {
    return {
      ok: false,
      message: json.errors?.join("; ") ?? `GNews error (${res.status})`,
    };
  }
  const count = Array.isArray(json.articles) ? json.articles.length : 0;
  return { ok: true, message: `GNews valid · ${count} artikel sampel.`, sampleCount: count };
}

export async function POST(request: Request) {
  const auth = userIdFromBearerToken(request);
  if (!auth) {
    return NextResponse.json({ error: "Login diperlukan untuk mengelola News API credentials di server." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      action: "save" | "test";
      credentials?: Partial<Record<NewsProviderKeyField, string>>;
      clearKeys?: NewsProviderKeyField[];
      provider?: "finnhub" | "alphaVantage" | "marketaux" | "gnews";
      apiKey?: string;
    };

    const existingResult = await loadServerSecureCredentials({
      type: "news_service",
      connectionId: "main",
      token: auth.token,
      userId: auth.userId,
      fallbackUid: auth.fallbackUid,
    });

    const currentCreds: Record<string, string> = existingResult.ok && existingResult.credentials
      ? { ...existingResult.credentials }
      : {};
    const envCreds = getEnvNewsSecrets();

    if (body.action === "test") {
      if (!body.provider || !PROVIDER_TO_FIELD[body.provider]) {
        return NextResponse.json({ ok: false, message: "Provider tidak dikenali." }, { status: 400 });
      }
      const field = PROVIDER_TO_FIELD[body.provider];
      const keyToTest = (body.apiKey ?? "").trim() || currentCreds[field] || envCreds[field];
      if (!keyToTest) {
        return NextResponse.json({ ok: false, message: "Masukkan API key terlebih dahulu untuk diuji." }, { status: 400 });
      }
      const testRes = await testNewsProviderKey(body.provider, keyToTest);
      return NextResponse.json(testRes);
    }

    if (body.action === "save") {
      if (!existingResult.ok) {
        return NextResponse.json({ ok: false, error: existingResult.error }, { status: existingResult.status });
      }

      const nextCreds: Record<string, string> = { ...currentCreds };
      for (const field of Object.keys(FIELD_TO_PROVIDER) as NewsProviderKeyField[]) {
        const val = body.credentials?.[field];
        if (typeof val === "string" && val.trim()) {
          nextCreds[field] = val.trim();
        }
      }
      if (Array.isArray(body.clearKeys)) {
        for (const field of body.clearKeys) {
          delete nextCreds[field];
        }
      }

      const saved = await saveServerSecureCredentials({
        type: "news_service",
        connectionId: "main",
        credentials: nextCreds,
        token: auth.token,
        userId: auth.userId,
      });

      if (!saved.ok) {
        return NextResponse.json({ ok: false, error: saved.error }, { status: saved.status });
      }

      return NextResponse.json({
        ok: true,
        ...buildSafeStatusPayload(nextCreds, envCreds),
      });
    }

    return NextResponse.json({ error: "Action tidak didukung." }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gagal memproses News API vault." },
      { status: 500 },
    );
  }
}
