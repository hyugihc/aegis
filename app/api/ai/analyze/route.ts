import { NextResponse } from "next/server";
import { parseAndSanitizeAiResponse } from "@/lib/ai-analysis-types";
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

type AnalyzeBody = {
  provider: "gemini" | "claude" | "openai" | "disabled";
  apiKey: string;
  model: string;
  prompt: string;
  portfolio: unknown;
  newsContext?: Array<{
    title: string;
    source: string;
    sentiment?: string;
    matchedAssets?: string[];
  }>;
  chartMode?: boolean;
};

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

function buildPrompt(body: AnalyzeBody) {
  const useChartMode = body.chartMode !== false;
  const newsBlock =
    Array.isArray(body.newsContext) && body.newsContext.length > 0
      ? `\nBerita pasar & aset terkait:\n${JSON.stringify(body.newsContext.slice(0, 8))}`
      : "";

  if (!useChartMode) {
    return [
      "Kamu adalah analis Decision Support System untuk portofolio pribadi.",
      "Balas dalam Bahasa Indonesia, ringkas, data-driven, dan actionable.",
      "Bahas strengths, weaknesses, rebalancing, DCA bulan ini, risk monitor, dan 3 action items.",
      "",
      `Instruksi user: ${body.prompt}`,
      "",
      `Data snapshot JSON: ${JSON.stringify(body.portfolio)}`,
      newsBlock,
    ].join("\n");
  }

  return [
    "Kamu adalah Quant & Portfolio Decision Support Analyst untuk aplikasi Aegis.",
    "Balas dalam Bahasa Indonesia dengan OUTPUT STRICT JSON OBJECT SAJA (tanpa markdown fence, tanpa teks lain di luar JSON).",
    "WAJIB ringkas & padat agar keseluruhan JSON tidak terpotong: tiap paragraf 1-3 kalimat singkat, maks 3 strengths, maks 3 weaknesses, maks 3 actionItems.",
    "Semua angka grafik HARUS konsisten dan dihitung dari data snapshot portofolio user di bawah.",
    "",
    "Skema JSON wajib:",
    `{
  "headline": "Ringkasan 1 kalimat tegas",
  "executiveSummary": "2-3 kalimat ringkas berbasis angka nyata",
  "healthVerdict": "OPTIMAL" | "BALANCED" | "CAUTION" | "CRITICAL",
  "charts": [
    // WAJIB sertakan 2-3 grafik kustom D3! Pilih dari 5 tipe berikut:
    // 1. radar: { "id": "radar-health", "type": "radar", "title": "...", "axes": [{ "label": "Diversifikasi", "current": 72, "benchmark": 80 }, ...] } (min 4 axes, skala 0-100)
    // 2. diverging_bar atau bar: { "id": "drift-chart", "type": "diverging_bar", "title": "...", "unit": "%", "items": [{ "label": "Saham", "value": -4.2, "target": 0, "note": "Underweight" }] }
    // 3. line atau area: { "id": "proj-chart", "type": "area", "title": "...", "unit": "%", "series": [{ "name": "Base", "points": [{ "x": "Bln 1", "y": 100 }, ...] }] }
    // 4. donut: { "id": "mix-chart", "type": "donut", "title": "...", "slices": [{ "label": "Bucket", "value": 45 }] }
    // 5. scatter: { "id": "risk-map", "type": "scatter", "title": "...", "xLabel": "Risk Score (1-5)", "yLabel": "Weight %", "points": [{ "label": "BTC", "x": 5, "y": 24, "size": 18, "group": "Crypto" }] }
  ],
  "strengths": ["maks 3 poin singkat"],
  "weaknesses": ["maks 3 poin singkat"],
  "rebalancingNotes": "1-2 kalimat konkret",
  "dcaStrategy": "1-2 kalimat alokasi DCA",
  "riskAssessment": "1-2 kalimat risiko & berita",
  "actionItems": [
    { "priority": "HIGH" | "MEDIUM" | "LOW", "title": "Judul aksi", "detail": "1 kalimat langkah konkret" }
  ]
}`,
    "",
    `Instruksi user: ${body.prompt}`,
    "",
    `Data snapshot JSON: ${JSON.stringify(body.portfolio)}`,
    newsBlock,
  ].join("\n");
}

type ProviderCallResult = { text: string; truncated: boolean };

async function callGemini(apiKey: string, model: string, promptText: string, chartMode: boolean): Promise<ProviderCallResult> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: promptText }] }],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 8192,
          ...(chartMode ? { responseMimeType: "application/json" } : {}),
        },
      }),
    },
  );
  const json = await response.json();
  if (!response.ok) throw new Error(json.error?.message ?? "Gemini request failed");
  const text = json.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("") ?? "";
  const truncated = json.candidates?.[0]?.finishReason === "MAX_TOKENS";
  return { text, truncated };
}

async function callOpenAi(apiKey: string, model: string, promptText: string, chartMode: boolean): Promise<ProviderCallResult> {
  const reasoning = isOpenAiReasoningModel(model);
  const payload: Record<string, unknown> = {
    model,
    messages: [{ role: "user", content: promptText }],
  };
  if (reasoning) {
    payload.max_completion_tokens = 8192;
  } else {
    payload.max_tokens = 4096;
    payload.temperature = 0.3;
  }
  if (chartMode) {
    payload.response_format = { type: "json_object" };
  }

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(payload),
  });
  const json = await response.json();
  if (!response.ok) throw new Error(json.error?.message ?? "OpenAI request failed");
  const text = json.choices?.[0]?.message?.content ?? "";
  const truncated = json.choices?.[0]?.finish_reason === "length";
  return { text, truncated };
}

async function callClaude(apiKey: string, model: string, promptText: string): Promise<ProviderCallResult> {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 6000,
      messages: [{ role: "user", content: promptText }],
    }),
  });
  const json = await response.json();
  if (!response.ok) throw new Error(json.error?.message ?? "Claude request failed");
  const text = json.content?.map((part: { text?: string }) => part.text ?? "").join("") ?? "";
  const truncated = json.stop_reason === "max_tokens";
  return { text, truncated };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as AnalyzeBody;
    if (!body.provider || body.provider === "disabled" || !isAiProviderId(body.provider)) {
      return NextResponse.json({ error: "AI provider belum dipilih atau masih nonaktif." }, { status: 400 });
    }

    const apiKey = await resolveAiKey(request, body.provider, body.apiKey);
    if (!apiKey) {
      return NextResponse.json({ error: "API key AI belum diisi atau belum tersimpan." }, { status: 400 });
    }

    const model = (body.model ?? "").trim() || getDefaultModelForProvider(body.provider);
    const chartMode = body.chartMode !== false;
    const promptText = buildPrompt(body);

    const { text: rawOutput, truncated } =
      body.provider === "gemini"
        ? await callGemini(apiKey, model, promptText, chartMode)
        : body.provider === "openai"
          ? await callOpenAi(apiKey, model, promptText, chartMode)
          : await callClaude(apiKey, model, promptText);

    if (!chartMode) {
      return NextResponse.json({ analysis: rawOutput, structured: null, truncated });
    }

    const { structured, analysis } = parseAndSanitizeAiResponse(rawOutput);
    return NextResponse.json({ analysis, structured, truncated });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "AI analysis failed." },
      { status: 500 },
    );
  }
}
