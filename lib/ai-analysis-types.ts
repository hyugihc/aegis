export type AiChartSpec =
  | {
      id: string;
      type: "radar";
      title: string;
      subtitle?: string;
      axes: Array<{ label: string; current: number; benchmark: number }>;
    }
  | {
      id: string;
      type: "bar" | "diverging_bar";
      title: string;
      subtitle?: string;
      unit?: "%" | "currency" | "score";
      items: Array<{ label: string; value: number; target?: number; color?: string; note?: string }>;
    }
  | {
      id: string;
      type: "line" | "area";
      title: string;
      subtitle?: string;
      unit?: "%" | "currency" | "index";
      series: Array<{ name: string; color?: string; points: Array<{ x: string; y: number }> }>;
    }
  | {
      id: string;
      type: "donut";
      title: string;
      subtitle?: string;
      slices: Array<{ label: string; value: number; color?: string }>;
    }
  | {
      id: string;
      type: "scatter";
      title: string;
      subtitle?: string;
      xLabel: string;
      yLabel: string;
      points: Array<{ label: string; x: number; y: number; size?: number; group?: string; color?: string }>;
    };

export type AiHealthVerdict = "OPTIMAL" | "BALANCED" | "CAUTION" | "CRITICAL";

export type AiActionItem = {
  priority: "HIGH" | "MEDIUM" | "LOW";
  title: string;
  detail: string;
};

export type AiAnalysisStructured = {
  headline: string;
  executiveSummary: string;
  healthVerdict: AiHealthVerdict;
  strengths: string[];
  weaknesses: string[];
  rebalancingNotes: string;
  dcaStrategy: string;
  riskAssessment: string;
  actionItems: AiActionItem[];
  charts: AiChartSpec[];
};

const VALID_VERDICTS = new Set<AiHealthVerdict>(["OPTIMAL", "BALANCED", "CAUTION", "CRITICAL"]);
const VALID_PRIORITIES = new Set<"HIGH" | "MEDIUM" | "LOW">(["HIGH", "MEDIUM", "LOW"]);

function finiteNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function cleanText(value: unknown, maxLen = 600): string {
  return String(value ?? "").trim().slice(0, maxLen);
}

function cleanColor(value: unknown): string | undefined {
  const raw = String(value ?? "").trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(raw)) return raw;
  return undefined;
}

function sanitizeChart(raw: unknown, index: number): AiChartSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const type = String(obj.type ?? "").trim();
  const title = cleanText(obj.title, 90);
  if (!title) return null;
  const subtitle = cleanText(obj.subtitle, 140) || undefined;
  const id = cleanText(obj.id, 40) || `ai-chart-${index + 1}`;

  if (type === "radar" && Array.isArray(obj.axes)) {
    const axes = obj.axes
      .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === "object"))
      .map((a) => ({
        label: cleanText(a.label, 36),
        current: clamp(finiteNumber(a.current, 0), 0, 100),
        benchmark: clamp(finiteNumber(a.benchmark, 70), 0, 100),
      }))
      .filter((a) => a.label)
      .slice(0, 8);
    if (axes.length < 3) return null;
    return { id, type: "radar", title, subtitle, axes };
  }

  if ((type === "bar" || type === "diverging_bar") && Array.isArray(obj.items)) {
    const rawUnit = String(obj.unit ?? "");
    const unit = rawUnit === "%" || rawUnit === "currency" || rawUnit === "score" ? rawUnit : undefined;
    const items = obj.items
      .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === "object"))
      .map((it) => ({
        label: cleanText(it.label, 42),
        value: finiteNumber(it.value, 0),
        target: it.target !== undefined && it.target !== null && Number.isFinite(Number(it.target))
          ? Number(it.target)
          : undefined,
        color: cleanColor(it.color),
        note: cleanText(it.note, 80) || undefined,
      }))
      .filter((it) => it.label)
      .slice(0, 12);
    if (items.length === 0) return null;
    return { id, type, title, subtitle, unit, items };
  }

  if ((type === "line" || type === "area") && Array.isArray(obj.series)) {
    const rawUnit = String(obj.unit ?? "");
    const unit = rawUnit === "%" || rawUnit === "currency" || rawUnit === "index" ? rawUnit : undefined;
    const series = obj.series
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
      .map((s) => ({
        name: cleanText(s.name, 40) || "Series",
        color: cleanColor(s.color),
        points: Array.isArray(s.points)
          ? s.points
              .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
              .map((p) => ({
                x: cleanText(p.x, 24),
                y: finiteNumber(p.y, 0),
              }))
              .filter((p) => p.x)
              .slice(0, 24)
          : [],
      }))
      .filter((s) => s.points.length >= 2)
      .slice(0, 4);
    if (series.length === 0) return null;
    return { id, type, title, subtitle, unit, series };
  }

  if (type === "donut" && Array.isArray(obj.slices)) {
    const slices = obj.slices
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
      .map((s) => ({
        label: cleanText(s.label, 40),
        value: Math.max(0, finiteNumber(s.value, 0)),
        color: cleanColor(s.color),
      }))
      .filter((s) => s.label && s.value > 0)
      .slice(0, 10);
    if (slices.length === 0) return null;
    return { id, type: "donut", title, subtitle, slices };
  }

  if (type === "scatter" && Array.isArray(obj.points)) {
    const points = obj.points
      .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
      .map((p) => ({
        label: cleanText(p.label, 28),
        x: finiteNumber(p.x, 0),
        y: finiteNumber(p.y, 0),
        size: p.size !== undefined ? clamp(finiteNumber(p.size, 8), 4, 30) : undefined,
        group: cleanText(p.group, 30) || undefined,
        color: cleanColor(p.color),
      }))
      .filter((p) => p.label)
      .slice(0, 25);
    if (points.length === 0) return null;
    return {
      id,
      type: "scatter",
      title,
      subtitle,
      xLabel: cleanText(obj.xLabel, 36) || "Risk",
      yLabel: cleanText(obj.yLabel, 36) || "Weight %",
      points,
    };
  }

  return null;
}

function tryRepairTruncatedJson(raw: string): Record<string, unknown> | null {
  const firstBrace = raw.indexOf("{");
  if (firstBrace === -1) return null;

  let text = raw.slice(firstBrace).trim();
  // Strip incomplete trailing markdown fence if present
  text = text.replace(/\n?```[\s\S]*$/, "").trim();

  // First try direct parse if balanced
  try {
    const obj = JSON.parse(text);
    if (obj && typeof obj === "object" && !Array.isArray(obj)) {
      return obj as Record<string, unknown>;
    }
  } catch {
    // Proceed to structural repair
  }

  let inString = false;
  let escaped = false;
  const stack: Array<"{" | "["> = [];

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === "{" || ch === "[") {
      stack.push(ch);
    } else if (ch === "}" && stack[stack.length - 1] === "{") {
      stack.pop();
    } else if (ch === "]" && stack[stack.length - 1] === "[") {
      stack.pop();
    }
  }

  if (escaped) {
    text = text.slice(0, -1);
  }
  if (inString) {
    text += '"';
  }

  // Clean trailing dangling comma, colon, or partial key inside an object
  for (let pass = 0; pass < 6; pass++) {
    const trimmed = text.trimEnd();
    if (trimmed.endsWith(",") || trimmed.endsWith(":")) {
      text = trimmed.slice(0, -1);
      continue;
    }
    // Dangling key like `{"a": 1, "b"` with no `: value`
    if (stack[stack.length - 1] === "{" && /,\s*"[^"]*"\s*$/.test(trimmed)) {
      text = trimmed.replace(/,\s*"[^"]*"\s*$/, "");
      continue;
    }
    if (stack[stack.length - 1] === "{" && /\{\s*"[^"]*"\s*$/.test(trimmed)) {
      text = trimmed.replace(/"[^"]*"\s*$/, "");
      continue;
    }
    break;
  }

  // Close remaining open containers in reverse order
  const closing = stack
    .slice()
    .reverse()
    .map((open) => (open === "{" ? "}" : "]"))
    .join("");
  const repaired = `${text}${closing}`;

  try {
    const obj = JSON.parse(repaired);
    if (obj && typeof obj === "object" && !Array.isArray(obj)) {
      return obj as Record<string, unknown>;
    }
  } catch {
    // Fallback: try dropping last incomplete top-level property or array item
    const lastComma = text.lastIndexOf(",");
    if (lastComma > 0) {
      return tryRepairTruncatedJson(text.slice(0, lastComma));
    }
  }

  return null;
}

function extractJsonCandidate(rawText: string): string | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)(?:```|$)/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  if (firstBrace === -1) return null;
  return candidate.slice(firstBrace);
}

export function structuredToPlainText(s: AiAnalysisStructured): string {
  const lines: string[] = [
    `${s.headline} [${s.healthVerdict}]`,
    "",
    s.executiveSummary,
    "",
  ];
  if (s.strengths.length > 0) {
    lines.push("Kekuatan:", ...s.strengths.map((item) => `• ${item}`), "");
  }
  if (s.weaknesses.length > 0) {
    lines.push("Kelemahan:", ...s.weaknesses.map((item) => `• ${item}`), "");
  }
  if (s.rebalancingNotes) lines.push(`Rebalancing: ${s.rebalancingNotes}`, "");
  if (s.dcaStrategy) lines.push(`Strategi DCA: ${s.dcaStrategy}`, "");
  if (s.riskAssessment) lines.push(`Risk Monitor: ${s.riskAssessment}`, "");
  if (s.actionItems.length > 0) {
    lines.push(
      "Action Items:",
      ...s.actionItems.map((item, idx) => `${idx + 1}. [${item.priority}] ${item.title} — ${item.detail}`),
    );
  }
  return lines.join("\n").trim();
}

export function parseAndSanitizeAiResponse(rawText: string): {
  structured: AiAnalysisStructured | null;
  analysis: string;
} {
  const candidate = extractJsonCandidate(rawText);
  if (!candidate) {
    return { structured: null, analysis: rawText.trim() };
  }

  const parsed = tryRepairTruncatedJson(candidate);
  if (!parsed) {
    return { structured: null, analysis: rawText.trim() };
  }

  try {
    const rawVerdict = String(parsed.healthVerdict ?? "BALANCED").toUpperCase() as AiHealthVerdict;
    const healthVerdict: AiHealthVerdict = VALID_VERDICTS.has(rawVerdict) ? rawVerdict : "BALANCED";

    const strengths = Array.isArray(parsed.strengths)
      ? parsed.strengths.map((x) => cleanText(x, 220)).filter(Boolean).slice(0, 6)
      : [];
    const weaknesses = Array.isArray(parsed.weaknesses)
      ? parsed.weaknesses.map((x) => cleanText(x, 220)).filter(Boolean).slice(0, 6)
      : [];

    const actionItems: AiActionItem[] = Array.isArray(parsed.actionItems)
      ? parsed.actionItems
          .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === "object"))
          .map((a) => {
            const p = String(a.priority ?? "MEDIUM").toUpperCase() as "HIGH" | "MEDIUM" | "LOW";
            return {
              priority: VALID_PRIORITIES.has(p) ? p : "MEDIUM",
              title: cleanText(a.title, 100),
              detail: cleanText(a.detail, 260),
            };
          })
          .filter((a) => a.title)
          .slice(0, 6)
      : [];

    const charts = Array.isArray(parsed.charts)
      ? parsed.charts.map((c, idx) => sanitizeChart(c, idx)).filter((c): c is AiChartSpec => Boolean(c)).slice(0, 4)
      : [];

    const headline = cleanText(parsed.headline, 140) || "Analisis Kuantitatif Portofolio Aegis";
    const executiveSummary = cleanText(parsed.executiveSummary, 800);
    const rebalancingNotes = cleanText(parsed.rebalancingNotes, 800);
    const dcaStrategy = cleanText(parsed.dcaStrategy, 800);
    const riskAssessment = cleanText(parsed.riskAssessment, 800);

    if (!executiveSummary && strengths.length === 0 && charts.length === 0) {
      return { structured: null, analysis: rawText.trim() };
    }

    const structured: AiAnalysisStructured = {
      headline,
      executiveSummary,
      healthVerdict,
      strengths,
      weaknesses,
      rebalancingNotes,
      dcaStrategy,
      riskAssessment,
      actionItems,
      charts,
    };

    return {
      structured,
      analysis: structuredToPlainText(structured),
    };
  } catch {
    return { structured: null, analysis: rawText.trim() };
  }
}
