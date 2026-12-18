import { NextResponse } from "next/server";
import {
  getDefaultModelForProvider,
  isAiProviderId,
  isOpenAiReasoningModel,
  type AiProviderId,
} from "@/lib/ai-models";
import {
  loadServerSecureCredentials,
  userIdFromBearerToken,
} from "@/lib/server-secure-credentials";

export const runtime = "nodejs";

type TestBody = {
  provider: "gemini" | "claude" | "openai" | "disabled";
  apiKey?: string;
  model?: string;
};

type LiveModelItem = { id: string; label: string };

async function resolveAiKey(request: Request, provider: AiProviderId, rawKey?: string): Promise<string> {
  const trimmed = (rawKey ?? "").trim();
  if (trimmed && trimmed !== "[SECURE]") {
    return trimmed;
  }

  const auth = userIdFromBearerToken(request);
  if (auth) {
    const loaded = await loadServerSecureCredentials({
      type: "ai_service",
      connectionId: "main",
      token: auth.token,
      userId: auth.userId,
      fallbackUid: auth.fallbackUid,
    });
    if (loaded.ok && loaded.credentials) {
      const providerKey = loaded.credentials[`${provider}ApiKey`]?.trim();
      if (providerKey) return providerKey;
      if (loaded.credentials.apiKey) return loaded.credentials.apiKey.trim();
    }
  }
  return "";
}

async function fetchGeminiLiveModels(apiKey: string): Promise<LiveModelItem[]> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`,
      { cache: "no-store", signal: AbortSignal.timeout(8000) },
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      models?: Array<{
        name?: string;
        displayName?: string;
        supportedGenerationMethods?: string[];
      }>;
    };
    const models = (json.models ?? [])
      .filter(
        (m) =>
          m.name &&
          m.name.includes("gemini") &&
          (!m.supportedGenerationMethods || m.supportedGenerationMethods.includes("generateContent")),
      )
      .map((m) => {
        const id = String(m.name).replace(/^models\//, "");
        return {
          id,
          label: m.displayName ? `${m.displayName} (${id})` : id,
        };
      })
      .sort((a, b) => b.id.localeCompare(a.id));
    return models.slice(0, 35);
  } catch {
    return [];
  }
}

async function fetchClaudeLiveModels(apiKey: string): Promise<LiveModelItem[]> {
  try {
    const res = await fetch("https://api.anthropic.com/v1/models?limit=50", {
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Array<{ id?: string; display_name?: string }>;
    };
    return (json.data ?? [])
      .filter((m) => Boolean(m.id))
      .map((m) => ({
        id: String(m.id),
        label: m.display_name ? `${m.display_name} (${m.id})` : String(m.id),
      }))
      .slice(0, 35);
  } catch {
    return [];
  }
}

async function fetchOpenAiLiveModels(apiKey: string): Promise<LiveModelItem[]> {
  try {
    const res = await fetch("https://api.openai.com/v1/models", {
      headers: { authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: Array<{ id?: string }> };
    const excluded = /(embedding|whisper|tts|dall-e|moderation|realtime|audio|transcribe|search|similarity|babbage|davinci|instruct|sora)/i;
    const allowed = /^(gpt-|o1|o3|o4|chatgpt-)/i;
    return (json.data ?? [])
      .map((m) => String(m.id ?? ""))
      .filter((id) => id && allowed.test(id) && !excluded.test(id))
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 40)
      .map((id) => ({ id, label: id }));
  } catch {
    return [];
  }
}

async function pingProvider(
  provider: AiProviderId,
  apiKey: string,
  model: string,
): Promise<{ replyPreview: string; liveModels: LiveModelItem[] }> {
  if (provider === "gemini") {
    const [liveModels, res] = await Promise.all([
      fetchGeminiLiveModels(apiKey),
      fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: "Reply with exactly: OK" }] }],
            generationConfig: { temperature: 0, maxOutputTokens: 20 },
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(15000),
        },
      ),
    ]);
    const json = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    if (!res.ok) {
      const msg = json.error?.message ?? `Gemini error (${res.status})`;
      const hint = liveModels.length > 0 ? ` Model aktif terdeteksi: ${liveModels.slice(0, 3).map((m) => m.id).join(", ")}.` : "";
      throw Object.assign(new Error(`${msg}${hint}`), { liveModels });
    }
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() || "OK";
    return { replyPreview: text.slice(0, 60), liveModels };
  }

  if (provider === "claude") {
    const [liveModels, res] = await Promise.all([
      fetchClaudeLiveModels(apiKey),
      fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: 24,
          messages: [{ role: "user", content: "Reply with exactly: OK" }],
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }),
    ]);
    const json = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
      content?: Array<{ text?: string }>;
    };
    if (!res.ok) {
      const msg = json.error?.message ?? `Claude error (${res.status})`;
      const hint = liveModels.length > 0 ? ` Model aktif terdeteksi: ${liveModels.slice(0, 3).map((m) => m.id).join(", ")}.` : "";
      throw Object.assign(new Error(`${msg}${hint}`), { liveModels });
    }
    const text = json.content?.map((p) => p.text ?? "").join("").trim() || "OK";
    return { replyPreview: text.slice(0, 60), liveModels };
  }

  const reasoning = isOpenAiReasoningModel(model);
  const payload: Record<string, unknown> = {
    model,
    messages: [{ role: "user", content: "Reply with exactly: OK" }],
  };
  if (reasoning) {
    payload.max_completion_tokens = 32;
  } else {
    payload.max_tokens = 24;
    payload.temperature = 0;
  }

  const [liveModels, res] = await Promise.all([
    fetchOpenAiLiveModels(apiKey),
    fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    }),
  ]);
  const json = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
    choices?: Array<{ message?: { content?: string } }>;
  };
  if (!res.ok) {
    const msg = json.error?.message ?? `OpenAI error (${res.status})`;
    const hint = liveModels.length > 0 ? ` Model aktif terdeteksi: ${liveModels.slice(0, 3).map((m) => m.id).join(", ")}.` : "";
    throw Object.assign(new Error(`${msg}${hint}`), { liveModels });
  }
  const text = json.choices?.[0]?.message?.content?.trim() || "OK";
  return { replyPreview: text.slice(0, 60), liveModels };
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  try {
    const body = (await request.json()) as TestBody;
    if (!body.provider || body.provider === "disabled" || !isAiProviderId(body.provider)) {
      return NextResponse.json(
        {
          ok: false,
          latencyMs: Date.now() - startedAt,
          provider: body.provider,
          model: body.model ?? "",
          message: "Pilih provider AI terlebih dahulu (Gemini, Claude, atau ChatGPT).",
          liveModels: [],
        },
        { status: 400 },
      );
    }

    const apiKey = await resolveAiKey(request, body.provider, body.apiKey);
    if (!apiKey) {
      return NextResponse.json(
        {
          ok: false,
          latencyMs: Date.now() - startedAt,
          provider: body.provider,
          model: body.model ?? "",
          message: "API key belum diisi atau belum tersimpan di server vault.",
          liveModels: [],
        },
        { status: 400 },
      );
    }

    const model = (body.model ?? "").trim() || getDefaultModelForProvider(body.provider);
    const { replyPreview, liveModels } = await pingProvider(body.provider, apiKey, model);
    const latencyMs = Date.now() - startedAt;
    const liveNote = liveModels.length > 0 ? ` · ${liveModels.length} model live terdeteksi` : "";

    return NextResponse.json({
      ok: true,
      latencyMs,
      provider: body.provider,
      model,
      replyPreview,
      liveModels,
      message: `API Bekerja · ${latencyMs}ms · Model ${model} aktif${liveNote}`,
    });
  } catch (error) {
    const errWithModels = error as Error & { liveModels?: LiveModelItem[] };
    return NextResponse.json(
      {
        ok: false,
        latencyMs: Date.now() - startedAt,
        message: errWithModels instanceof Error ? errWithModels.message : "Koneksi API AI gagal.",
        liveModels: Array.isArray(errWithModels.liveModels) ? errWithModels.liveModels : [],
      },
      { status: 200 },
    );
  }
}
