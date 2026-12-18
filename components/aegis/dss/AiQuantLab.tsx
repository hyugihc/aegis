"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  AlertTriangle,
  Brain,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Newspaper,
  Settings,
  Sparkles,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { formInputClass } from "@/components/aegis/constants";
import { D3AiChartRenderer, type CategoryRowMetric } from "@/components/aegis/dss/D3Charts";
import type { AiAnalysisStructured, AiChartSpec } from "@/lib/ai-analysis-types";
import { AI_PROVIDERS, isAiProviderId } from "@/lib/ai-models";
import type { DssNewsArticle } from "@/lib/dss-news";
import type { DssPayload } from "@/lib/dss";
import { firebaseAuth } from "@/lib/firebase";
import type { PortfolioData } from "@/lib/portfolio";

const QUANT_PRESETS = [
  {
    id: "full-audit",
    label: "Full Quant Audit + 3 Charts",
    prompt:
      "Lakukan audit kuantitatif lengkap atas portofolio saya. Buat grafik radar kesehatan portofolio, grafik diverging bar drift alokasi vs target, dan scatter risk-vs-weight aset teratas.",
  },
  {
    id: "stress-test",
    label: "Crisis Stress-Test & Drawdown",
    prompt:
      "Simulasikan ketahanan portofolio ini terhadap 3 skenario krisis (Ekuitas -25%, Kripto -55%, Depresiasi IDR +10%). Tampilkan grafik proyeksi dampak nilai & strategi hedging.",
  },
  {
    id: "dca-frontier",
    label: "Strategi DCA & Optimasi Sharpe",
    prompt:
      "Rancang strategi alokasi DCA bulan ini dan roadmap rebalancing bertahap agar drift turun di bawah batas toleransi dengan mempertimbangkan likuiditas dan konsentrasi platform.",
  },
  {
    id: "macro-news",
    label: "Korelasi Berita & Sentimen Pasar",
    prompt:
      "Hubungkan komposisi aset portofolio saya dengan sentimen berita finansial terbaru. Soroti aset mana yang rentan terhadap sentimen makro atau memiliki katalis positif.",
  },
];

export function AiQuantLab({
  data,
  payload,
  rows,
  newsArticles,
  formatValue,
  isLight,
}: {
  data: PortfolioData;
  payload: DssPayload;
  rows: CategoryRowMetric[];
  newsArticles: DssNewsArticle[];
  formatValue: (v: number) => string;
  isLight: boolean;
}) {
  const [aiPrompt, setAiPrompt] = useState(data.settings.ai.promptTemplate || QUANT_PRESETS[0].prompt);
  const [includeNews, setIncludeNews] = useState(true);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [structured, setStructured] = useState<AiAnalysisStructured | null>(null);
  const [chartsSynthesized, setChartsSynthesized] = useState(false);
  const [wasTruncated, setWasTruncated] = useState(false);
  const [plainAnalysis, setPlainAnalysis] = useState("");
  const [copiedReport, setCopiedReport] = useState(false);

  function buildTelemetryFallbackCharts(): AiChartSpec[] {
    const radarAxes = payload.healthFactors.map((f) => ({
      label: f.label,
      current: f.score,
      benchmark: 80,
    }));
    const driftItems = rows.map((r) => ({
      label: r.name,
      value: Number(r.gap.toFixed(2)),
      target: 0,
      note: r.hard ? "Melewati Threshold" : "Dalam Toleransi",
    }));
    const charts: AiChartSpec[] = [];
    if (radarAxes.length >= 3) {
      charts.push({
        id: "telemetry-radar",
        type: "radar",
        title: "Radar Kesehatan Portofolio",
        subtitle: "Auto-Synthesized from Telemetry",
        axes: radarAxes,
      });
    }
    if (driftItems.length > 0) {
      charts.push({
        id: "telemetry-drift",
        type: "diverging_bar",
        title: "Drift Alokasi vs Target (%)",
        subtitle: "Auto-Synthesized from Telemetry",
        unit: "%",
        items: driftItems,
      });
    }
    return charts;
  }

  const isConfigured =
    data.settings.ai.enabled &&
    data.settings.ai.provider !== "disabled" &&
    Boolean(data.settings.ai.apiKey);

  const providerName = isAiProviderId(data.settings.ai.provider)
    ? AI_PROVIDERS[data.settings.ai.provider].name
    : "Disabled";

  async function runAnalysis() {
    if (!isConfigured) return;
    setLoading(true);
    setErrorMsg("");
    setStatus("Mengirim telemetri portofolio ke model AI...");
    try {
      const token = await firebaseAuth.currentUser?.getIdToken().catch(() => null);
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;

      const response = await fetch("/api/ai/analyze", {
        method: "POST",
        headers,
        body: JSON.stringify({
          provider: data.settings.ai.provider,
          apiKey: data.settings.ai.apiKey,
          model: data.settings.ai.model,
          prompt: aiPrompt,
          chartMode: true,
          portfolio: {
            date: payload.snapshot.date,
            total: payload.total,
            healthScore: payload.healthScore,
            weightedRiskScore: payload.weightedRiskScore,
            totalDrift: payload.totalDrift,
            categories: rows.map((row) => ({
              name: row.name,
              current: Number(row.current.toFixed(2)),
              target: Number(row.target.toFixed(2)),
              gap: Number(row.gap.toFixed(2)),
              threshold: row.threshold,
              value: row.value,
            })),
            assets: payload.assets.slice(0, 25).map((asset) => ({
              symbol: asset.holding.assetSymbol || asset.holding.asset,
              name: asset.holding.asset,
              platform: asset.holding.platform,
              category: asset.holding.accountCategory,
              risk: asset.holding.riskFactor,
              riskScore: asset.riskScore,
              liquidity: asset.holding.liquidity,
              sharePct: Number(asset.share.toFixed(2)),
              value: asset.value,
            })),
          },
          ...(includeNews && newsArticles.length > 0
            ? {
                newsContext: newsArticles.slice(0, 8).map((n) => ({
                  title: n.title,
                  source: n.source,
                  sentiment: n.sentiment,
                  matchedAssets: n.matchedAssets,
                })),
              }
            : {}),
        }),
      });

      const json = (await response.json()) as {
        analysis?: string;
        structured?: AiAnalysisStructured | null;
        truncated?: boolean;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(json.error ?? "AI request gagal.");
      }

      let nextStructured = json.structured ?? null;
      let synthesized = false;
      if (nextStructured && nextStructured.charts.length === 0) {
        const fallbackCharts = buildTelemetryFallbackCharts();
        if (fallbackCharts.length > 0) {
          nextStructured = { ...nextStructured, charts: fallbackCharts };
          synthesized = true;
        }
      }

      setStructured(nextStructured);
      setChartsSynthesized(synthesized);
      setWasTruncated(Boolean(json.truncated));
      setPlainAnalysis(json.analysis ?? "");
      setStatus(
        nextStructured?.charts?.length
          ? `Analisis selesai · ${nextStructured.charts.length} grafik D3 siap`
          : "Analisis selesai",
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menjalankan AI Analyst.");
      setStatus("");
    } finally {
      setLoading(false);
    }
  }

  function copyReport() {
    if (!plainAnalysis) return;
    navigator.clipboard?.writeText(plainAnalysis);
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 2000);
  }

  const verdictStyle = (verdict: AiAnalysisStructured["healthVerdict"]) => {
    if (verdict === "OPTIMAL") return "border-emerald-400/35 bg-emerald-500/15 text-emerald-300";
    if (verdict === "BALANCED") return "border-sky-400/35 bg-sky-500/15 text-sky-300";
    if (verdict === "CAUTION") return "border-amber-400/35 bg-amber-500/15 text-amber-300";
    return "border-rose-400/35 bg-rose-500/15 text-rose-300";
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
      className="space-y-5"
    >
      <Card className="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
              <Brain size={14} /> AI Quant Lab · Generative D3 Charts
            </div>
            <h3 className={`mt-1 text-lg font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
              Analisis Kognitif &amp; Visualisasi Data Otomatis dari AI
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-white/10 bg-black/25 px-3 py-1 text-xs font-medium text-zinc-300">
              {providerName} · <span className="font-mono text-amber-300">{data.settings.ai.model || "-"}</span>
            </span>
            <Link href="/settings?tab=ai" className="secondary-button py-1.5 px-3 text-xs">
              <Settings size={13} /> Ubah Model
            </Link>
          </div>
        </div>

        {!isConfigured ? (
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-xs text-amber-100 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <AlertTriangle size={16} className="shrink-0 text-amber-300" />
              <span>Aktifkan AI Analyst, pilih model terbaru, dan verifikasi API key Anda di halaman Settings → AI Analyst.</span>
            </div>
            <Link href="/settings?tab=ai" className="primary-button shrink-0 py-1.5 px-3 text-xs">
              Buka Settings →
            </Link>
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
          {QUANT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setAiPrompt(preset.prompt)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                aiPrompt === preset.prompt
                  ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                  : isLight
                    ? "border-amber-900/15 bg-white/75 text-stone-700 hover:border-amber-400/40"
                    : "border-white/10 bg-white/5 text-zinc-300 hover:border-white/25"
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <label className={`mt-4 block text-xs ${isLight ? "text-stone-600" : "text-zinc-400"}`}>
          Prompt Analis Kuantitatif
          <textarea
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            rows={3}
            className={`${formInputClass} text-sm`}
          />
        </label>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={runAnalysis}
              disabled={!isConfigured || loading}
              className="primary-button text-xs"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              {loading ? "AI Mengolah Data & Grafik..." : "Generate Analisis & Grafik AI"}
            </button>

            <label className="inline-flex items-center gap-2 text-xs text-zinc-400 cursor-pointer">
              <input
                type="checkbox"
                checked={includeNews}
                onChange={(e) => setIncludeNews(e.target.checked)}
                className="h-3.5 w-3.5 accent-amber-500"
              />
              <Newspaper size={13} className="text-amber-400" />
              Sertakan {Math.min(8, newsArticles.length)} berita Market Pulse
            </label>
          </div>

          <div className="flex items-center gap-2">
            {status ? <span className="text-xs text-emerald-400">{status}</span> : null}
            {plainAnalysis ? (
              <button type="button" onClick={copyReport} className="secondary-button py-1.5 px-3 text-xs">
                {copiedReport ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                {copiedReport ? "Tersalin" : "Salin Laporan"}
              </button>
            ) : null}
          </div>
        </div>

        {errorMsg ? (
          <div className="mt-4 rounded-xl border border-rose-400/35 bg-rose-500/10 p-3.5 text-xs text-rose-200">
            {errorMsg}
          </div>
        ) : null}
      </Card>

      {structured ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-5"
        >
          {/* Executive Summary Card */}
          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[11px] font-bold tracking-wider ${verdictStyle(
                      structured.healthVerdict,
                    )}`}
                  >
                    <CheckCircle2 size={12} /> {structured.healthVerdict}
                  </span>
                  {wasTruncated ? (
                    <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 text-[10px] font-medium text-amber-300">
                      Respons AI dipadatkan otomatis karena batas token model
                    </span>
                  ) : null}
                  {chartsSynthesized ? (
                    <span className="rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-medium text-sky-300">
                      Grafik Auto-Synthesized from Telemetry
                    </span>
                  ) : null}
                </div>
                <h4 className={`mt-2 text-lg font-bold ${isLight ? "text-stone-900" : "text-white"}`}>
                  {structured.headline}
                </h4>
              </div>
            </div>
            <p className={`mt-2 text-sm leading-relaxed ${isLight ? "text-stone-700" : "text-zinc-300"}`}>
              {structured.executiveSummary}
            </p>
          </Card>

          {/* AI-Generated D3 Charts Grid */}
          {structured.charts.length > 0 ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {structured.charts.map((chart, idx) => (
                <div key={`${chart.id}-${idx}`} className={structured.charts.length === 3 && idx === 2 ? "lg:col-span-2" : ""}>
                  <D3AiChartRenderer spec={chart} isLight={isLight} formatValue={formatValue} />
                </div>
              ))}
            </div>
          ) : null}

          {/* Strengths / Weaknesses & Tactical Notes */}
          <div className="grid gap-4 md:grid-cols-2">
            <Card className="p-5">
              <h5 className="text-xs font-bold uppercase tracking-wider text-emerald-400">Kekuatan Portofolio</h5>
              <ul className={`mt-3 space-y-2 text-xs leading-relaxed ${isLight ? "text-stone-700" : "text-zinc-300"}`}>
                {structured.strengths.map((s, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-emerald-400">•</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card className="p-5">
              <h5 className="text-xs font-bold uppercase tracking-wider text-rose-400">Titik Lemah &amp; Risiko</h5>
              <ul className={`mt-3 space-y-2 text-xs leading-relaxed ${isLight ? "text-stone-700" : "text-zinc-300"}`}>
                {structured.weaknesses.map((w, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-rose-400">•</span>
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <Card className="p-4">
              <h5 className="text-xs font-bold uppercase tracking-wider text-amber-400">Rebalancing</h5>
              <p className={`mt-2 text-xs leading-relaxed ${isLight ? "text-stone-700" : "text-zinc-300"}`}>
                {structured.rebalancingNotes}
              </p>
            </Card>
            <Card className="p-4">
              <h5 className="text-xs font-bold uppercase tracking-wider text-sky-400">Strategi DCA</h5>
              <p className={`mt-2 text-xs leading-relaxed ${isLight ? "text-stone-700" : "text-zinc-300"}`}>
                {structured.dcaStrategy}
              </p>
            </Card>
            <Card className="p-4">
              <h5 className="text-xs font-bold uppercase tracking-wider text-purple-400">Risk Monitor</h5>
              <p className={`mt-2 text-xs leading-relaxed ${isLight ? "text-stone-700" : "text-zinc-300"}`}>
                {structured.riskAssessment}
              </p>
            </Card>
          </div>

          {structured.actionItems.length > 0 ? (
            <Card className="p-5">
              <h5 className="text-xs font-bold uppercase tracking-wider text-amber-400">Priority Action Items</h5>
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                {structured.actionItems.map((act, i) => (
                  <div
                    key={i}
                    className={`rounded-xl border p-3.5 ${
                      isLight ? "border-amber-900/15 bg-white/75" : "border-white/10 bg-black/25"
                    }`}
                  >
                    <span
                      className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold ${
                        act.priority === "HIGH"
                          ? "bg-rose-500/20 text-rose-300"
                          : act.priority === "MEDIUM"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-sky-500/20 text-sky-300"
                      }`}
                    >
                      {act.priority}
                    </span>
                    <p className={`mt-2 text-xs font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>
                      {act.title}
                    </p>
                    <p className={`mt-1 text-xs leading-relaxed ${isLight ? "text-stone-600" : "text-zinc-400"}`}>
                      {act.detail}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </motion.div>
      ) : plainAnalysis ? (
        <Card className="p-5">
          <div className={`whitespace-pre-wrap text-sm leading-6 ${isLight ? "text-stone-800" : "text-zinc-200"}`}>
            {plainAnalysis}
          </div>
        </Card>
      ) : null}
    </motion.div>
  );
}
