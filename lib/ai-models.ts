export type AiProviderId = "gemini" | "claude" | "openai";

export type AiModelOption = {
  id: string;
  label: string;
  tier?: "recommended" | "reasoning" | "fast" | "legacy";
};

export type AiProviderConfig = {
  id: AiProviderId;
  name: string;
  shortName: string;
  defaultModel: string;
  consoleUrl: string;
  keyPlaceholder: string;
  models: AiModelOption[];
};

export const AI_PROVIDERS: Record<AiProviderId, AiProviderConfig> = {
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    shortName: "Gemini",
    defaultModel: "gemini-3.8-flash",
    consoleUrl: "https://aistudio.google.com/apikey",
    keyPlaceholder: "AIzaSy...",
    models: [
      { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (Recommended · Fast & Agentic)", tier: "recommended" },
      { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash (Balanced Reasoning)", tier: "fast" },
      { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Ultra Fast · Hemat Kuota)", tier: "fast" },
      { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro Preview (Deep Reasoning)", tier: "reasoning" },
      { id: "gemini-3-flash-preview", label: "Gemini 3 Flash Preview", tier: "fast" },
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro (Legacy)", tier: "legacy" },
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash (Legacy)", tier: "legacy" },
      { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite (Legacy)", tier: "legacy" },
    ],
  },
  claude: {
    id: "claude",
    name: "Anthropic Claude",
    shortName: "Claude",
    defaultModel: "claude-sonnet-5-5",
    consoleUrl: "https://console.anthropic.com/settings/keys",
    keyPlaceholder: "sk-ant-api03-...",
    models: [
      { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (Recommended · Balanced Flagship)", tier: "recommended" },
      { id: "claude-opus-5-5", label: "Claude Opus 5.5 (Max Intelligence)", tier: "reasoning" },
      { id: "claude-fable-5-2", label: "Claude Fable 5.2 (Advanced Reasoning Tier)", tier: "reasoning" },
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (Ultra Fast · Low Cost)", tier: "fast" },
      { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6", tier: "fast" },
      { id: "claude-opus-4-6", label: "Claude Opus 4.6", tier: "reasoning" },
      { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5", tier: "fast" },
      { id: "claude-sonnet-4-5-20250929", label: "Claude Sonnet 4.5 (Legacy)", tier: "legacy" },
      { id: "claude-opus-4-5-20251101", label: "Claude Opus 4.5 (Legacy)", tier: "legacy" },
    ],
  },
  openai: {
    id: "openai",
    name: "OpenAI ChatGPT",
    shortName: "ChatGPT",
    defaultModel: "gpt-5",
    consoleUrl: "https://platform.openai.com/api-keys",
    keyPlaceholder: "sk-proj-...",
    models: [
      { id: "gpt-5", label: "GPT-5 (Recommended · Unified Reasoning)", tier: "recommended" },
      { id: "gpt-5-mini", label: "GPT-5 Mini (Fast & Cost-Effective)", tier: "fast" },
      { id: "gpt-5-nano", label: "GPT-5 Nano (Ultra Lightweight)", tier: "fast" },
      { id: "gpt-4.1", label: "GPT-4.1 (High Precision · 1M Context)", tier: "fast" },
      { id: "gpt-4.1-mini", label: "GPT-4.1 Mini (Fast & Efficient)", tier: "fast" },
      { id: "gpt-4o", label: "GPT-4o (Multimodal Classic)", tier: "legacy" },
      { id: "gpt-4o-mini", label: "GPT-4o Mini (Budget Classic)", tier: "legacy" },
      { id: "gpt-6.2-sol", label: "GPT-6.2 Sol (Next-Gen Preview)", tier: "reasoning" },
      { id: "gpt-6-astra", label: "GPT-6 Astra (Next-Gen Flagship)", tier: "reasoning" },
    ],
  },
};

export function isAiProviderId(value: string): value is AiProviderId {
  return value === "gemini" || value === "claude" || value === "openai";
}

export function getDefaultModelForProvider(provider: string): string {
  if (isAiProviderId(provider)) {
    return AI_PROVIDERS[provider].defaultModel;
  }
  return AI_PROVIDERS.gemini.defaultModel;
}

export function getModelsForProvider(provider: string): AiModelOption[] {
  if (isAiProviderId(provider)) {
    return AI_PROVIDERS[provider].models;
  }
  return [];
}

export function isOpenAiReasoningModel(model: string): boolean {
  const normalized = model.trim().toLowerCase();
  return (
    normalized.startsWith("gpt-5") ||
    normalized.startsWith("gpt-6") ||
    normalized.startsWith("o1") ||
    normalized.startsWith("o3") ||
    normalized.startsWith("o4")
  );
}
