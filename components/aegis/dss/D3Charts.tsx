"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import type { AiChartSpec } from "@/lib/ai-analysis-types";
import type { DssAsset, DssCategory } from "@/lib/dss";

export type CategoryRowMetric = DssCategory & {
  current: number;
  gap: number;
  targetValue: number;
  deltaValue: number;
  hard: boolean;
  projectedPct?: number;
};

type TooltipState = {
  x: number;
  y: number;
  title: string;
  lines: string[];
  accent?: string;
} | null;

function useContainerSize(minWidth = 240) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: minWidth, height: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    update();

    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return { ref, width: size.width };
}

function GlassTooltip({
  tooltip,
  isLight,
}: {
  tooltip: TooltipState;
  isLight: boolean;
}) {
  if (!tooltip) return null;
  return (
    <div
      className={`pointer-events-none absolute z-30 min-w-[10rem] max-w-[16rem] rounded-xl border px-3 py-2 text-xs shadow-2xl backdrop-blur-md transition-opacity duration-100 ${
        isLight
          ? "border-amber-900/20 bg-white/95 text-stone-900"
          : "border-white/15 bg-zinc-950/92 text-zinc-100"
      }`}
      style={{
        left: `${tooltip.x}px`,
        top: `${tooltip.y}px`,
        transform: "translate(-50%, calc(-100% - 10px))",
      }}
    >
      <div className="flex items-center gap-1.5 font-semibold">
        {tooltip.accent ? (
          <span
            className="inline-block h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: tooltip.accent }}
          />
        ) : null}
        <span className="truncate">{tooltip.title}</span>
      </div>
      <div className={`mt-1 space-y-0.5 text-[11px] ${isLight ? "text-stone-600" : "text-zinc-400"}`}>
        {tooltip.lines.map((line, i) => (
          <div key={i}>{line}</div>
        ))}
      </div>
    </div>
  );
}

/* ============================================================================
   1. D3HealthGauge: Futuristic Radial Telemetry Arc (0-100)
   ============================================================================ */
export function D3HealthGauge({
  score,
  grade,
  isLight,
  size = 92,
}: {
  score: number;
  grade: string;
  isLight: boolean;
  size?: number;
}) {
  const gradId = useId().replace(/:/g, "");
  const clamped = Math.max(0, Math.min(100, score));
  const strokeColor =
    clamped >= 80 ? "#34d399" : clamped >= 62 ? "#f59e0b" : "#fb7185";
  const trackColor = isLight ? "rgba(120, 53, 15, 0.14)" : "rgba(255, 255, 255, 0.08)";

  const startAngle = -Math.PI * 0.78;
  const endAngle = Math.PI * 0.78;
  const progressAngle = startAngle + ((endAngle - startAngle) * clamped) / 100;

  const rOuter = size * 0.43;
  const rInner = size * 0.33;
  const cx = size / 2;
  const cy = size / 2 + 4;

  const trackPath =
    d3
      .arc()
      .innerRadius(rInner)
      .outerRadius(rOuter)
      .startAngle(startAngle)
      .endAngle(endAngle)
      .cornerRadius(6)({} as never) ?? "";

  const valuePath =
    d3
      .arc()
      .innerRadius(rInner)
      .outerRadius(rOuter)
      .startAngle(startAngle)
      .endAngle(progressAngle)
      .cornerRadius(6)({} as never) ?? "";

  const tipRadius = (rInner + rOuter) / 2;
  const tipX = cx + Math.sin(progressAngle) * tipRadius;
  const tipY = cy - Math.cos(progressAngle) * tipRadius;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 overflow-visible">
      <defs>
        <linearGradient id={`gauge-${gradId}`} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.6" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="1" />
        </linearGradient>
      </defs>
      <g transform={`translate(${cx},${cy})`}>
        <path d={trackPath} fill={trackColor} />
        <path d={valuePath} fill={`url(#gauge-${gradId})`} />
      </g>
      <circle cx={tipX} cy={tipY} r={3.5} fill={strokeColor} />
      <text
        x={cx}
        y={cy - 1}
        textAnchor="middle"
        className={`text-[15px] font-bold ${isLight ? "fill-stone-900" : "fill-white"}`}
      >
        {grade}
      </text>
      <text
        x={cx}
        y={cy + 13}
        textAnchor="middle"
        className={`text-[10px] font-semibold ${isLight ? "fill-stone-500" : "fill-zinc-400"}`}
      >
        {clamped}/100
      </text>
    </svg>
  );
}

/* ============================================================================
   2. D3AllocationSunburst: Interactive Dual-Ring Portfolio Constellation
   ============================================================================ */
export function D3AllocationSunburst({
  categories,
  assets,
  total,
  rebalanceField,
  formatValue,
  isLight,
}: {
  categories: CategoryRowMetric[];
  assets: DssAsset[];
  total: number;
  rebalanceField: string;
  formatValue: (v: number) => string;
  isLight: boolean;
}) {
  const { ref, width } = useContainerSize(320);
  const [hovered, setHovered] = useState<{
    name: string;
    sub: string;
    value: number;
    share: number;
    color: string;
  } | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState>(null);

  const chartSize = Math.min(350, Math.max(250, width - 16));
  const cx = chartSize / 2;
  const cy = chartSize / 2;

  const { innerArcs, outerArcs } = useMemo(() => {
    const validCats = categories.filter((c) => c.value > 0);
    const pie = d3
      .pie<CategoryRowMetric>()
      .value((d) => d.value)
      .sort(null)
      .padAngle(0.024);

    const catArcs = pie(validCats);
    const r0 = chartSize * 0.24;
    const r1 = chartSize * 0.36;
    const r2 = chartSize * 0.47;

    const innerGen = d3.arc<d3.PieArcDatum<CategoryRowMetric>>().innerRadius(r0).outerRadius(r1).cornerRadius(5);
    const outerGen = d3.arc<{
      startAngle: number;
      endAngle: number;
    }>()
      .innerRadius(r1 + 4)
      .outerRadius(r2)
      .cornerRadius(4);

    const inner = catArcs.map((arc) => ({
      data: arc.data,
      path: innerGen(arc) ?? "",
      startAngle: arc.startAngle,
      endAngle: arc.endAngle,
      share: total > 0 ? (arc.data.value / total) * 100 : 0,
    }));

    const outer: Array<{
      id: string;
      categoryName: string;
      label: string;
      value: number;
      share: number;
      color: string;
      path: string;
    }> = [];

    for (const arc of catArcs) {
      const catName = arc.data.name;
      const catAssets = assets
        .filter((a) => {
          const val = String((a.holding as Record<string, unknown>)[rebalanceField] ?? "") || "Unassigned";
          return val === catName && a.value > 0;
        })
        .sort((a, b) => b.value - a.value);

      const topAssets = catAssets.slice(0, 5);
      const restValue = catAssets.slice(5).reduce((s, a) => s + a.value, 0);
      const segments: Array<{ id: string; label: string; value: number }> = topAssets.map((a) => ({
        id: a.holdingId,
        label: a.holding.assetSymbol || a.holding.asset,
        value: a.value,
      }));
      if (restValue > 0) {
        segments.push({ id: `${catName}-others`, label: "Lainnya", value: restValue });
      }

      const catSum = segments.reduce((s, seg) => s + seg.value, 0);
      if (catSum <= 0) continue;

      const span = Math.max(0.01, arc.endAngle - arc.startAngle);
      let cursor = arc.startAngle;
      segments.forEach((seg, idx) => {
        const segSpan = (seg.value / catSum) * span;
        const pad = segments.length > 1 ? Math.min(0.012, segSpan * 0.14) : 0;
        const sa = cursor + pad / 2;
        const ea = cursor + segSpan - pad / 2;
        cursor += segSpan;
        if (ea <= sa) return;

        const baseColor = d3.color(arc.data.color);
        const shade = baseColor
          ? (isLight ? baseColor.darker(idx * 0.18) : baseColor.brighter(idx * 0.22)).formatHex()
          : arc.data.color;

        outer.push({
          id: seg.id,
          categoryName: catName,
          label: seg.label,
          value: seg.value,
          share: total > 0 ? (seg.value / total) * 100 : 0,
          color: shade,
          path: outerGen({ startAngle: sa, endAngle: ea }) ?? "",
        });
      });
    }

    return { innerArcs: inner, outerArcs: outer };
  }, [assets, categories, chartSize, isLight, rebalanceField, total]);

  return (
    <div ref={ref} className="relative flex flex-col items-center justify-center">
      <GlassTooltip tooltip={tooltip} isLight={isLight} />
      <svg
        width={chartSize}
        height={chartSize}
        viewBox={`0 0 ${chartSize} ${chartSize}`}
        className="overflow-visible select-none"
      >
        <g transform={`translate(${cx},${cy})`}>
          {/* Ambient orbital ring */}
          <circle
            r={chartSize * 0.485}
            fill="none"
            stroke={isLight ? "rgba(180,83,9,0.14)" : "rgba(255,255,255,0.06)"}
            strokeDasharray="3 5"
          />
          {innerArcs.map((arc) => {
            const dimmed = hovered && hovered.name !== arc.data.name && hovered.sub !== arc.data.name;
            return (
              <path
                key={arc.data.name}
                d={arc.path}
                fill={arc.data.color}
                opacity={dimmed ? 0.35 : 0.92}
                className="cursor-pointer transition-all duration-200 hover:brightness-110"
                onMouseMove={(e) => {
                  const box = ref.current?.getBoundingClientRect();
                  if (!box) return;
                  setHovered({
                    name: arc.data.name,
                    sub: `Target ${arc.data.target.toFixed(1)}%`,
                    value: arc.data.value,
                    share: arc.share,
                    color: arc.data.color,
                  });
                  setTooltip({
                    x: e.clientX - box.left,
                    y: e.clientY - box.top,
                    title: arc.data.name,
                    accent: arc.data.color,
                    lines: [
                      `Nilai: ${formatValue(arc.data.value)}`,
                      `Bobot: ${arc.share.toFixed(2)}% (Target ${arc.data.target.toFixed(1)}%)`,
                      `Gap: ${arc.data.gap >= 0 ? "+" : ""}${arc.data.gap.toFixed(2)}%`,
                    ],
                  });
                }}
                onMouseLeave={() => {
                  setHovered(null);
                  setTooltip(null);
                }}
              />
            );
          })}
          {outerArcs.map((arc, idx) => {
            const dimmed =
              hovered &&
              hovered.name !== arc.label &&
              hovered.name !== arc.categoryName &&
              hovered.sub !== arc.categoryName;
            return (
              <path
                key={`${arc.id}-${idx}`}
                d={arc.path}
                fill={arc.color}
                opacity={dimmed ? 0.28 : 0.78}
                className="cursor-pointer transition-all duration-200 hover:opacity-100 hover:brightness-110"
                onMouseMove={(e) => {
                  const box = ref.current?.getBoundingClientRect();
                  if (!box) return;
                  setHovered({
                    name: arc.label,
                    sub: arc.categoryName,
                    value: arc.value,
                    share: arc.share,
                    color: arc.color,
                  });
                  setTooltip({
                    x: e.clientX - box.left,
                    y: e.clientY - box.top,
                    title: `${arc.label} · ${arc.categoryName}`,
                    accent: arc.color,
                    lines: [
                      `Nilai: ${formatValue(arc.value)}`,
                      `Share Total: ${arc.share.toFixed(2)}%`,
                    ],
                  });
                }}
                onMouseLeave={() => {
                  setHovered(null);
                  setTooltip(null);
                }}
              />
            );
          })}

          {/* Center HUD */}
          <text
            y={-10}
            textAnchor="middle"
            className={`text-[10px] font-semibold uppercase tracking-[0.18em] ${
              isLight ? "fill-stone-500" : "fill-zinc-400"
            }`}
          >
            {hovered ? hovered.sub.slice(0, 18) : "Total Portfolio"}
          </text>
          <text
            y={9}
            textAnchor="middle"
            className={`text-sm font-bold ${isLight ? "fill-stone-900" : "fill-white"}`}
          >
            {hovered ? hovered.name.slice(0, 16) : formatValue(total)}
          </text>
          <text
            y={25}
            textAnchor="middle"
            className="fill-amber-400 text-[11px] font-semibold"
          >
            {hovered ? `${hovered.share.toFixed(2)}% · ${formatValue(hovered.value)}` : `${categories.length} Bucket`}
          </text>
        </g>
      </svg>
    </div>
  );
}

/* ============================================================================
   3. D3PortfolioTreemap: Squarified Proportional Asset Map
   ============================================================================ */
export function D3PortfolioTreemap({
  assets,
  categories,
  rebalanceField,
  formatValue,
  isLight,
}: {
  assets: DssAsset[];
  categories: CategoryRowMetric[];
  rebalanceField: string;
  formatValue: (v: number) => string;
  isLight: boolean;
}) {
  const { ref, width } = useContainerSize(360);
  const [tooltip, setTooltip] = useState<TooltipState>(null);
  const height = 290;
  const chartW = Math.max(280, width);

  const colorMap = useMemo(
    () => new Map(categories.map((c) => [c.name, c.color])),
    [categories],
  );

  const leaves = useMemo(() => {
    const active = assets.filter((a) => a.value > 0).slice(0, 26);
    if (active.length === 0) return [];

    type TreeNode = {
      name: string;
      children?: Array<{ name: string; value: number; asset: DssAsset; color: string }>;
    };

    const rootData: TreeNode = {
      name: "root",
      children: active.map((a) => {
        const cat = String((a.holding as Record<string, unknown>)[rebalanceField] ?? "") || "Unassigned";
        return {
          name: a.holding.assetSymbol || a.holding.asset,
          value: a.value,
          asset: a,
          color: colorMap.get(cat) ?? "#f59e0b",
        };
      }),
    };

    const root = d3
      .hierarchy<TreeNode | { name: string; value: number; asset: DssAsset; color: string }>(rootData)
      .sum((d) => ("value" in d ? d.value : 0))
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

    d3.treemap<typeof rootData>().size([chartW, height]).padding(3).round(true)(root as never);
    return root.leaves() as Array<
      d3.HierarchyRectangularNode<{ name: string; value: number; asset: DssAsset; color: string }>
    >;
  }, [assets, chartW, colorMap, rebalanceField]);

  return (
    <div ref={ref} className="relative w-full overflow-hidden rounded-xl">
      <GlassTooltip tooltip={tooltip} isLight={isLight} />
      <svg width={chartW} height={height} className="block w-full select-none">
        {leaves.map((leaf, idx) => {
          const w = Math.max(0, leaf.x1 - leaf.x0);
          const h = Math.max(0, leaf.y1 - leaf.y0);
          const a = leaf.data.asset;
          const showLabel = w > 48 && h > 34;
          const showSub = w > 72 && h > 52;

          return (
            <g
              key={`${a.holdingId}-${idx}`}
              transform={`translate(${leaf.x0},${leaf.y0})`}
              className="cursor-pointer group"
              onMouseMove={(e) => {
                const box = ref.current?.getBoundingClientRect();
                if (!box) return;
                setTooltip({
                  x: e.clientX - box.left,
                  y: e.clientY - box.top,
                  title: `${a.holding.asset} (${a.holding.assetSymbol || "-"})`,
                  accent: leaf.data.color,
                  lines: [
                    `Nilai: ${formatValue(a.value)} (${a.share.toFixed(2)}%)`,
                    `Platform: ${a.holding.platform || "-"} · Risk: ${a.holding.riskFactor || "-"}`,
                  ],
                });
              }}
              onMouseLeave={() => setTooltip(null)}
            >
              <rect
                width={w}
                height={h}
                rx={8}
                fill={leaf.data.color}
                fillOpacity={isLight ? 0.22 : 0.24}
                stroke={leaf.data.color}
                strokeOpacity={0.65}
                strokeWidth={1.2}
                className="transition-all duration-150 group-hover:fill-opacity-40"
              />
              {showLabel ? (
                <text
                  x={9}
                  y={20}
                  className={`text-xs font-bold ${isLight ? "fill-stone-900" : "fill-white"}`}
                >
                  {leaf.data.name.slice(0, Math.max(4, Math.floor(w / 9)))}
                </text>
              ) : null}
              {showSub ? (
                <text
                  x={9}
                  y={36}
                  className={`text-[11px] font-medium ${isLight ? "fill-stone-700" : "fill-zinc-300"}`}
                >
                  {a.share.toFixed(1)}%
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ============================================================================
   4. D3RebalanceDivergingChart: Drift + Live Post-DCA Projection Markers
   ============================================================================ */
export function D3RebalanceDivergingChart({
  rows,
  isLight,
}: {
  rows: CategoryRowMetric[];
  isLight: boolean;
}) {
  const { ref, width } = useContainerSize(400);
  const [tooltip, setTooltip] = useState<TooltipState>(null);

  const rowHeight = 44;
  const padLeft = Math.min(132, Math.max(92, Math.round(width * 0.26)));
  const padRight = 56;
  const padTop = 28;
  const padBottom = 18;
  const height = padTop + padBottom + Math.max(1, rows.length) * rowHeight;

  const maxAbs = useMemo(() => {
    const gaps = rows.flatMap((r) => [
      Math.abs(r.gap),
      r.threshold,
      r.projectedPct !== undefined ? Math.abs(r.projectedPct - r.target) : 0,
    ]);
    return Math.max(10, Math.ceil((Math.max(...gaps, 8) + 2) / 5) * 5);
  }, [rows]);

  const xScale = useMemo(
    () =>
      d3
        .scaleLinear()
        .domain([-maxAbs, maxAbs])
        .range([padLeft, Math.max(padLeft + 80, width - padRight)]),
    [maxAbs, padLeft, padRight, width],
  );

  const zeroX = xScale(0);

  return (
    <div ref={ref} className="relative w-full">
      <GlassTooltip tooltip={tooltip} isLight={isLight} />
      <svg width={width} height={height} className="block w-full select-none overflow-visible">
        {/* Axis ticks */}
        {[-maxAbs, -maxAbs / 2, 0, maxAbs / 2, maxAbs].map((tick) => {
          const x = xScale(tick);
          return (
            <g key={tick}>
              <line
                x1={x}
                x2={x}
                y1={padTop - 4}
                y2={height - padBottom}
                stroke={
                  tick === 0
                    ? isLight
                      ? "rgba(180,83,9,0.5)"
                      : "rgba(251,191,36,0.45)"
                    : isLight
                      ? "rgba(28,25,23,0.08)"
                      : "rgba(255,255,255,0.07)"
                }
                strokeDasharray={tick === 0 ? undefined : "3 4"}
                strokeWidth={tick === 0 ? 1.5 : 1}
              />
              <text
                x={x}
                y={16}
                textAnchor="middle"
                className={`text-[10px] font-mono ${isLight ? "fill-stone-500" : "fill-zinc-400"}`}
              >
                {tick > 0 ? `+${tick.toFixed(0)}%` : `${tick.toFixed(0)}%`}
              </text>
            </g>
          );
        })}

        {rows.map((row, idx) => {
          const cy = padTop + idx * rowHeight + rowHeight / 2;
          const barX0 = Math.min(zeroX, xScale(row.gap));
          const barW = Math.max(2, Math.abs(xScale(row.gap) - zeroX));
          const bandX0 = xScale(-row.threshold);
          const bandW = Math.max(4, xScale(row.threshold) - bandX0);
          const barColor = row.hard
            ? "#fb7185"
            : row.gap >= 0
              ? "#f59e0b"
              : "#38bdf8";

          const projectedGap = row.projectedPct !== undefined ? row.projectedPct - row.target : null;
          const projectedX = projectedGap !== null ? xScale(projectedGap) : null;

          return (
            <g
              key={row.name}
              className="cursor-pointer"
              onMouseMove={(e) => {
                const box = ref.current?.getBoundingClientRect();
                if (!box) return;
                setTooltip({
                  x: e.clientX - box.left,
                  y: e.clientY - box.top,
                  title: row.name,
                  accent: barColor,
                  lines: [
                    `Current: ${row.current.toFixed(2)}% | Target: ${row.target.toFixed(2)}%`,
                    `Drift: ${row.gap >= 0 ? "+" : ""}${row.gap.toFixed(2)}% (Batas ±${row.threshold}%)`,
                    ...(projectedGap !== null
                      ? [`Setelah DCA: ${projectedGap >= 0 ? "+" : ""}${projectedGap.toFixed(2)}%`]
                      : []),
                  ],
                });
              }}
              onMouseLeave={() => setTooltip(null)}
            >
              {/* Threshold tolerance zone */}
              <rect
                x={bandX0}
                y={cy - 12}
                width={bandW}
                height={24}
                rx={6}
                fill={isLight ? "rgba(16,185,129,0.1)" : "rgba(52,211,153,0.08)"}
                stroke={isLight ? "rgba(5,150,105,0.22)" : "rgba(52,211,153,0.2)"}
                strokeDasharray="2 3"
              />

              {/* Category label */}
              <text
                x={padLeft - 10}
                y={cy + 4}
                textAnchor="end"
                className={`text-xs font-semibold ${isLight ? "fill-stone-800" : "fill-zinc-200"}`}
              >
                {row.name.length > 15 ? `${row.name.slice(0, 14)}…` : row.name}
              </text>

              {/* Drift bar */}
              <rect
                x={barX0}
                y={cy - 7}
                width={barW}
                height={14}
                rx={4}
                fill={barColor}
                fillOpacity={0.85}
              />

              {/* Post-DCA diamond projection marker */}
              {projectedX !== null ? (
                <g transform={`translate(${projectedX},${cy})`}>
                  <line
                    x1={xScale(row.gap) - projectedX}
                    x2={0}
                    y1={0}
                    y2={0}
                    stroke="#34d399"
                    strokeWidth={1.5}
                    strokeDasharray="2 2"
                  />
                  <polygon points="0,-6 6,0 0,6 -6,0" fill="#34d399" stroke="#090b10" strokeWidth={1.2} />
                </g>
              ) : null}

              {/* Gap value readout */}
              <text
                x={width - 4}
                y={cy + 4}
                textAnchor="end"
                className={`text-[11px] font-mono font-semibold ${
                  row.hard
                    ? "fill-rose-400"
                    : isLight
                      ? "fill-stone-600"
                      : "fill-zinc-400"
                }`}
              >
                {row.gap >= 0 ? "+" : ""}
                {row.gap.toFixed(1)}%
              </text>
            </g>
          );
        })}
      </svg>
      <div className={`mt-2 flex flex-wrap items-center gap-4 text-[11px] ${isLight ? "text-stone-600" : "text-zinc-400"}`}>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" /> Underweight (Perlu Tambah)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> Overweight
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-rose-400" /> Hard Breach (&gt; Threshold)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rotate-45 bg-emerald-400" /> Proyeksi Post-DCA
        </span>
      </div>
    </div>
  );
}

/* ============================================================================
   5. D3RiskConstellation: Force-Directed Risk & Concentration Bubble Map
   ============================================================================ */
export function D3RiskConstellation({
  assets,
  formatValue,
  isLight,
  onSelectAsset,
}: {
  assets: DssAsset[];
  formatValue: (v: number) => string;
  isLight: boolean;
  onSelectAsset?: (symbol: string) => void;
}) {
  const { ref, width } = useContainerSize(380);
  const [tooltip, setTooltip] = useState<TooltipState>(null);
  const height = 310;

  type BubbleNode = d3.SimulationNodeDatum & {
    id: string;
    symbol: string;
    name: string;
    platform: string;
    riskScore: number;
    riskLabel: string;
    share: number;
    value: number;
    radius: number;
    color: string;
  };

  const nodes = useMemo(() => {
    const top = assets.filter((a) => a.value > 0).slice(0, 24);
    if (top.length === 0) return [] as BubbleNode[];

    const maxShare = Math.max(...top.map((a) => a.share), 1);
    const rScale = d3.scaleSqrt().domain([0, maxShare]).range([13, 40]);
    const xScale = d3.scaleLinear().domain([1, 5]).range([58, Math.max(220, width - 58)]);
    const tierColor = (score: number) => {
      if (score >= 5) return "#fb7185";
      if (score >= 4) return "#f97316";
      if (score >= 3) return "#f59e0b";
      if (score >= 2) return "#38bdf8";
      return "#34d399";
    };

    const simNodes: BubbleNode[] = top.map((a) => ({
      id: a.holdingId,
      symbol: (a.holding.assetSymbol || a.holding.asset || "?").slice(0, 8),
      name: a.holding.asset,
      platform: a.holding.platform || "-",
      riskScore: a.riskScore,
      riskLabel: a.holding.riskFactor || `Tier ${a.riskScore}`,
      share: a.share,
      value: a.value,
      radius: rScale(a.share),
      color: tierColor(a.riskScore),
      x: xScale(a.riskScore),
      y: height / 2,
    }));

    const sim = d3
      .forceSimulation(simNodes)
      .force("x", d3.forceX<BubbleNode>((d) => xScale(d.riskScore)).strength(0.7))
      .force("y", d3.forceY<BubbleNode>(height / 2).strength(0.18))
      .force("collide", d3.forceCollide<BubbleNode>((d) => d.radius + 3).strength(0.95))
      .stop();

    for (let i = 0; i < 120; i++) sim.tick();
    for (const n of simNodes) {
      n.x = Math.max(n.radius + 8, Math.min(width - n.radius - 8, n.x ?? width / 2));
      n.y = Math.max(n.radius + 24, Math.min(height - n.radius - 24, n.y ?? height / 2));
    }
    return simNodes;
  }, [assets, width]);

  const xScale = useMemo(
    () => d3.scaleLinear().domain([1, 5]).range([58, Math.max(220, width - 58)]),
    [width],
  );

  const tierLabels = [
    { tier: 1, label: "Very Low" },
    { tier: 2, label: "Low" },
    { tier: 3, label: "Medium" },
    { tier: 4, label: "High" },
    { tier: 5, label: "Very High" },
  ];

  return (
    <div ref={ref} className="relative w-full">
      <GlassTooltip tooltip={tooltip} isLight={isLight} />
      <svg width={width} height={height} className="block w-full select-none overflow-visible">
        {/* Vertical risk tier lanes */}
        {tierLabels.map((t) => {
          const x = xScale(t.tier);
          return (
            <g key={t.tier}>
              <line
                x1={x}
                x2={x}
                y1={24}
                y2={height - 16}
                stroke={isLight ? "rgba(28,25,23,0.08)" : "rgba(255,255,255,0.07)"}
                strokeDasharray="3 4"
              />
              <text
                x={x}
                y={14}
                textAnchor="middle"
                className={`text-[10px] font-semibold uppercase tracking-wider ${
                  isLight ? "fill-stone-500" : "fill-zinc-400"
                }`}
              >
                {t.label}
              </text>
            </g>
          );
        })}

        {nodes.map((node) => (
          <g
            key={node.id}
            transform={`translate(${node.x ?? 0},${node.y ?? 0})`}
            className="cursor-pointer group"
            onClick={() => onSelectAsset?.(node.symbol)}
            onMouseMove={(e) => {
              const box = ref.current?.getBoundingClientRect();
              if (!box) return;
              setTooltip({
                x: e.clientX - box.left,
                y: e.clientY - box.top,
                title: `${node.name} (${node.symbol})`,
                accent: node.color,
                lines: [
                  `Bobot: ${node.share.toFixed(2)}% · ${formatValue(node.value)}`,
                  `Risk: ${node.riskLabel} (${node.riskScore}/5)`,
                  `Platform: ${node.platform}`,
                ],
              });
            }}
            onMouseLeave={() => setTooltip(null)}
          >
            <circle
              r={node.radius}
              fill={node.color}
              fillOpacity={isLight ? 0.22 : 0.24}
              stroke={node.color}
              strokeWidth={1.6}
              className="transition-all duration-150 group-hover:fill-opacity-40"
            />
            {node.radius >= 16 ? (
              <text
                y={node.radius >= 24 ? -2 : 3}
                textAnchor="middle"
                className={`text-[10px] font-bold ${isLight ? "fill-stone-900" : "fill-white"}`}
              >
                {node.symbol}
              </text>
            ) : null}
            {node.radius >= 24 ? (
              <text
                y={11}
                textAnchor="middle"
                className={`text-[9px] font-medium ${isLight ? "fill-stone-700" : "fill-zinc-300"}`}
              >
                {node.share.toFixed(1)}%
              </text>
            ) : null}
          </g>
        ))}
      </svg>
    </div>
  );
}

/* ============================================================================
   6. D3TrajectoryChart: Historical Snapshot Net Worth Curve
   ============================================================================ */
export function D3TrajectoryChart({
  points,
  formatValue,
  isLight,
}: {
  points: Array<{ date: string; total: number; changePercent: number | null }>;
  formatValue: (v: number) => string;
  isLight: boolean;
}) {
  const { ref, width } = useContainerSize(320);
  const gradId = useId().replace(/:/g, "");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const height = 190;
  const pad = { top: 16, right: 14, bottom: 26, left: 14 };

  const { linePath, areaPath, coords } = useMemo(() => {
    if (points.length === 0) return { linePath: "", areaPath: "", coords: [] as Array<{ x: number; y: number }> };
    const xScale = d3
      .scaleLinear()
      .domain([0, Math.max(1, points.length - 1)])
      .range([pad.left, Math.max(pad.left + 40, width - pad.right)]);
    const vals = points.map((p) => p.total);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const margin = Math.max(1, (maxV - minV) * 0.14);
    const yScale = d3
      .scaleLinear()
      .domain([Math.max(0, minV - margin), maxV + margin])
      .range([height - pad.bottom, pad.top]);

    const mapped = points.map((p, idx) => ({
      x: xScale(idx),
      y: yScale(p.total),
    }));

    const lineGen = d3
      .line<{ x: number; y: number }>()
      .x((d) => d.x)
      .y((d) => d.y)
      .curve(d3.curveMonotoneX);

    const areaGen = d3
      .area<{ x: number; y: number }>()
      .x((d) => d.x)
      .y0(height - pad.bottom)
      .y1((d) => d.y)
      .curve(d3.curveMonotoneX);

    return {
      linePath: lineGen(mapped) ?? "",
      areaPath: areaGen(mapped) ?? "",
      coords: mapped,
    };
  }, [height, pad.bottom, pad.left, pad.right, pad.top, points, width]);

  if (points.length < 2) {
    return (
      <div className={`flex h-44 items-center justify-center text-xs ${isLight ? "text-stone-500" : "text-zinc-500"}`}>
        Minimal 2 snapshot diperlukan untuk kurva trajektori historis.
      </div>
    );
  }

  const activePoint = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];
  const activeCoord = hoverIdx !== null ? coords[hoverIdx] : coords[coords.length - 1];

  return (
    <div ref={ref} className="relative w-full">
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className={isLight ? "text-stone-600" : "text-zinc-400"}>
          {activePoint.date}
        </span>
        <span className="font-semibold text-amber-400">
          {formatValue(activePoint.total)}
          {activePoint.changePercent !== null ? (
            <span className={`ml-2 ${activePoint.changePercent >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
              ({activePoint.changePercent >= 0 ? "+" : ""}
              {activePoint.changePercent.toFixed(2)}%)
            </span>
          ) : null}
        </span>
      </div>
      <svg
        width={width}
        height={height}
        className="block w-full select-none overflow-visible"
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const mx = e.clientX - box.left;
          let bestIdx = 0;
          let bestDist = Infinity;
          coords.forEach((c, idx) => {
            const dist = Math.abs(c.x - mx);
            if (dist < bestDist) {
              bestDist = dist;
              bestIdx = idx;
            }
          });
          setHoverIdx(bestIdx);
        }}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={`traj-${gradId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity={isLight ? 0.35 : 0.42} />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity={0.0} />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#traj-${gradId})`} />
        <path d={linePath} fill="none" stroke="#f59e0b" strokeWidth={2.2} />
        {activeCoord ? (
          <g>
            <line
              x1={activeCoord.x}
              x2={activeCoord.x}
              y1={pad.top}
              y2={height - pad.bottom}
              stroke={isLight ? "rgba(180,83,9,0.3)" : "rgba(251,191,36,0.35)"}
              strokeDasharray="3 3"
            />
            <circle
              cx={activeCoord.x}
              cy={activeCoord.y}
              r={4.5}
              fill="#fbbf24"
              stroke={isLight ? "#fff" : "#090b10"}
              strokeWidth={2}
            />
          </g>
        ) : null}
        <text
          x={pad.left}
          y={height - 6}
          className={`text-[10px] font-mono ${isLight ? "fill-stone-500" : "fill-zinc-500"}`}
        >
          {points[0].date}
        </text>
        <text
          x={width - pad.right}
          y={height - 6}
          textAnchor="end"
          className={`text-[10px] font-mono ${isLight ? "fill-stone-500" : "fill-zinc-500"}`}
        >
          {points[points.length - 1].date}
        </text>
      </svg>
    </div>
  );
}

/* ============================================================================
   7. D3AiChartRenderer: Universal D3 Renderer for AI-Generated Chart Specs
   ============================================================================ */
const AI_PALETTE = ["#38bdf8", "#f59e0b", "#34d399", "#c084fc", "#fb7185", "#22d3ee"];

export function D3AiChartRenderer({
  spec,
  isLight,
  formatValue,
}: {
  spec: AiChartSpec;
  isLight: boolean;
  formatValue: (v: number) => string;
}) {
  const { ref, width } = useContainerSize(300);
  const [tooltip, setTooltip] = useState<TooltipState>(null);

  const formatMetric = (val: number, unit?: string) => {
    if (unit === "currency") return formatValue(val);
    if (unit === "%") return `${val.toFixed(1)}%`;
    return val.toFixed(1);
  };

  return (
    <div
      ref={ref}
      className={`relative rounded-xl border p-4 ${
        isLight ? "border-amber-900/15 bg-white/75" : "border-white/10 bg-black/25"
      }`}
    >
      <GlassTooltip tooltip={tooltip} isLight={isLight} />
      <div className="mb-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className={`text-sm font-semibold ${isLight ? "text-stone-900" : "text-white"}`}>{spec.title}</h4>
          <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[10px] font-mono uppercase text-amber-400">
            {spec.type.replace("_", " ")}
          </span>
        </div>
        {spec.subtitle ? (
          <p className={`mt-0.5 text-xs ${isLight ? "text-stone-500" : "text-zinc-400"}`}>{spec.subtitle}</p>
        ) : null}
      </div>

      {spec.type === "radar" ? (
        <AiRadarSvg spec={spec} width={width - 32} isLight={isLight} setTooltip={(t) => setTooltip(t)} />
      ) : null}

      {spec.type === "bar" || spec.type === "diverging_bar" ? (
        <AiBarSvg
          spec={spec}
          width={width - 32}
          isLight={isLight}
          formatMetric={formatMetric}
          setTooltip={(t) => setTooltip(t)}
          containerRef={ref}
        />
      ) : null}

      {spec.type === "line" || spec.type === "area" ? (
        <AiLineSvg
          spec={spec}
          width={width - 32}
          isLight={isLight}
          formatMetric={formatMetric}
          setTooltip={(t) => setTooltip(t)}
          containerRef={ref}
        />
      ) : null}

      {spec.type === "donut" ? (
        <AiDonutSvg
          spec={spec}
          width={width - 32}
          isLight={isLight}
          setTooltip={(t) => setTooltip(t)}
          containerRef={ref}
        />
      ) : null}

      {spec.type === "scatter" ? (
        <AiScatterSvg
          spec={spec}
          width={width - 32}
          isLight={isLight}
          setTooltip={(t) => setTooltip(t)}
          containerRef={ref}
        />
      ) : null}
    </div>
  );
}

function AiRadarSvg({
  spec,
  width,
  isLight,
  setTooltip,
}: {
  spec: Extract<AiChartSpec, { type: "radar" }>;
  width: number;
  isLight: boolean;
  setTooltip: (t: TooltipState) => void;
}) {
  const size = Math.min(260, Math.max(210, width));
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.34;
  const n = spec.axes.length;
  const angleStep = (Math.PI * 2) / n;

  const pointAt = (idx: number, val: number) => {
    const a = -Math.PI / 2 + idx * angleStep;
    const r = (Math.max(0, Math.min(100, val)) / 100) * radius;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as const;
  };

  const curPts = spec.axes.map((ax, i) => pointAt(i, ax.current).join(",")).join(" ");
  const benchPts = spec.axes.map((ax, i) => pointAt(i, ax.benchmark).join(",")).join(" ");

  return (
    <div className="flex flex-col items-center">
      <svg width={size} height={size} className="overflow-visible">
        {[25, 50, 75, 100].map((ring) => (
          <circle
            key={ring}
            cx={cx}
            cy={cy}
            r={(ring / 100) * radius}
            fill="none"
            stroke={isLight ? "rgba(28,25,23,0.1)" : "rgba(255,255,255,0.08)"}
            strokeDasharray={ring === 100 ? undefined : "2 3"}
          />
        ))}
        {spec.axes.map((ax, i) => {
          const [ex, ey] = pointAt(i, 100);
          const [lx, ly] = pointAt(i, 118);
          return (
            <g key={`${ax.label}-${i}`}>
              <line
                x1={cx}
                y1={cy}
                x2={ex}
                y2={ey}
                stroke={isLight ? "rgba(28,25,23,0.1)" : "rgba(255,255,255,0.09)"}
              />
              <text
                x={lx}
                y={ly}
                textAnchor="middle"
                dominantBaseline="middle"
                className={`text-[10px] font-medium ${isLight ? "fill-stone-700" : "fill-zinc-300"}`}
              >
                {ax.label.slice(0, 14)}
              </text>
            </g>
          );
        })}
        <polygon
          points={benchPts}
          fill="rgba(56,189,248,0.12)"
          stroke="#38bdf8"
          strokeWidth={1.5}
          strokeDasharray="4 3"
        />
        <polygon points={curPts} fill="rgba(245,158,11,0.28)" stroke="#f59e0b" strokeWidth={2} />
        {spec.axes.map((ax, i) => {
          const [px, py] = pointAt(i, ax.current);
          return (
            <circle
              key={`pt-${ax.label}-${i}`}
              cx={px}
              cy={py}
              r={4}
              fill="#fbbf24"
              className="cursor-pointer"
              onMouseEnter={() =>
                setTooltip({
                  x: size / 2,
                  y: 40,
                  title: ax.label,
                  accent: "#f59e0b",
                  lines: [`Current: ${ax.current.toFixed(0)}/100`, `Benchmark: ${ax.benchmark.toFixed(0)}/100`],
                })
              }
              onMouseLeave={() => setTooltip(null)}
            />
          );
        })}
      </svg>
      <div className={`mt-1 flex gap-4 text-[11px] ${isLight ? "text-stone-600" : "text-zinc-400"}`}>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-400" /> Portofolio
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-sky-400" /> Benchmark Ideal
        </span>
      </div>
    </div>
  );
}

function AiBarSvg({
  spec,
  width,
  isLight,
  formatMetric,
  setTooltip,
  containerRef,
}: {
  spec: Extract<AiChartSpec, { type: "bar" | "diverging_bar" }>;
  width: number;
  isLight: boolean;
  formatMetric: (val: number, unit?: string) => string;
  setTooltip: (t: TooltipState) => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const w = Math.max(220, width);
  const rowH = 30;
  const padL = 96;
  const padR = 54;
  const h = Math.max(1, spec.items.length) * rowH + 16;

  const minVal = Math.min(0, ...spec.items.map((i) => i.value));
  const maxVal = Math.max(1, ...spec.items.map((i) => Math.max(i.value, i.target ?? 0)));
  const xScale = d3.scaleLinear().domain([minVal, maxVal]).range([padL, w - padR]);
  const zeroX = xScale(0);

  return (
    <svg width={w} height={h} className="block w-full select-none overflow-visible">
      {minVal < 0 ? (
        <line
          x1={zeroX}
          x2={zeroX}
          y1={4}
          y2={h - 6}
          stroke={isLight ? "rgba(28,25,23,0.25)" : "rgba(255,255,255,0.25)"}
        />
      ) : null}
      {spec.items.map((item, idx) => {
        const y = 8 + idx * rowH;
        const x0 = Math.min(zeroX, xScale(item.value));
        const bw = Math.max(3, Math.abs(xScale(item.value) - zeroX));
        const color =
          item.color ?? (item.value < 0 ? "#fb7185" : AI_PALETTE[idx % AI_PALETTE.length]);
        return (
          <g
            key={`${item.label}-${idx}`}
            className="cursor-pointer"
            onMouseMove={(e) => {
              const box = containerRef.current?.getBoundingClientRect();
              if (!box) return;
              setTooltip({
                x: e.clientX - box.left,
                y: e.clientY - box.top,
                title: item.label,
                accent: color,
                lines: [
                  `Nilai: ${formatMetric(item.value, spec.unit)}`,
                  ...(item.target !== undefined ? [`Target: ${formatMetric(item.target, spec.unit)}`] : []),
                  ...(item.note ? [item.note] : []),
                ],
              });
            }}
            onMouseLeave={() => setTooltip(null)}
          >
            <text
              x={padL - 8}
              y={y + 15}
              textAnchor="end"
              className={`text-[11px] font-medium ${isLight ? "fill-stone-700" : "fill-zinc-300"}`}
            >
              {item.label.length > 13 ? `${item.label.slice(0, 12)}…` : item.label}
            </text>
            <rect x={x0} y={y + 4} width={bw} height={14} rx={4} fill={color} fillOpacity={0.85} />
            {item.target !== undefined ? (
              <line
                x1={xScale(item.target)}
                x2={xScale(item.target)}
                y1={y + 1}
                y2={y + 21}
                stroke="#f59e0b"
                strokeWidth={2}
              />
            ) : null}
            <text
              x={w - 4}
              y={y + 15}
              textAnchor="end"
              className={`text-[10px] font-mono ${isLight ? "fill-stone-600" : "fill-zinc-400"}`}
            >
              {formatMetric(item.value, spec.unit)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function AiLineSvg({
  spec,
  width,
  isLight,
  formatMetric,
  setTooltip,
  containerRef,
}: {
  spec: Extract<AiChartSpec, { type: "line" | "area" }>;
  width: number;
  isLight: boolean;
  formatMetric: (val: number, unit?: string) => string;
  setTooltip: (t: TooltipState) => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const w = Math.max(220, width);
  const h = 185;
  const pad = { top: 12, right: 14, bottom: 24, left: 42 };
  const allPts = spec.series.flatMap((s) => s.points);
  const maxLen = Math.max(2, ...spec.series.map((s) => s.points.length));
  const minY = Math.min(...allPts.map((p) => p.y));
  const maxY = Math.max(...allPts.map((p) => p.y));
  const spanY = Math.max(1, maxY - minY);

  const xScale = d3.scaleLinear().domain([0, maxLen - 1]).range([pad.left, w - pad.right]);
  const yScale = d3
    .scaleLinear()
    .domain([minY - spanY * 0.12, maxY + spanY * 0.12])
    .range([h - pad.bottom, pad.top]);

  const firstSeries = spec.series[0];

  return (
    <div>
      <svg width={w} height={h} className="block w-full select-none overflow-visible">
        {[0, 0.5, 1].map((t) => {
          const yv = minY + spanY * t;
          const yy = yScale(yv);
          return (
            <g key={t}>
              <line
                x1={pad.left}
                x2={w - pad.right}
                y1={yy}
                y2={yy}
                stroke={isLight ? "rgba(28,25,23,0.08)" : "rgba(255,255,255,0.07)"}
                strokeDasharray="3 3"
              />
              <text
                x={pad.left - 6}
                y={yy + 3}
                textAnchor="end"
                className={`text-[9px] font-mono ${isLight ? "fill-stone-500" : "fill-zinc-500"}`}
              >
                {formatMetric(yv, spec.unit)}
              </text>
            </g>
          );
        })}

        {spec.series.map((s, sIdx) => {
          const color = s.color ?? AI_PALETTE[sIdx % AI_PALETTE.length];
          const pts = s.points.map((p, i) => ({ x: xScale(i), y: yScale(p.y), raw: p }));
          const linePath =
            d3
              .line<(typeof pts)[number]>()
              .x((d) => d.x)
              .y((d) => d.y)
              .curve(d3.curveMonotoneX)(pts) ?? "";
          const areaPath =
            spec.type === "area"
              ? d3
                  .area<(typeof pts)[number]>()
                  .x((d) => d.x)
                  .y0(h - pad.bottom)
                  .y1((d) => d.y)
                  .curve(d3.curveMonotoneX)(pts) ?? ""
              : "";

          return (
            <g key={`${s.name}-${sIdx}`}>
              {areaPath ? <path d={areaPath} fill={color} fillOpacity={0.16} /> : null}
              <path d={linePath} fill="none" stroke={color} strokeWidth={2} />
              {pts.map((pt, i) => (
                <circle
                  key={`${s.name}-${i}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={3.5}
                  fill={color}
                  className="cursor-pointer"
                  onMouseMove={(e) => {
                    const box = containerRef.current?.getBoundingClientRect();
                    if (!box) return;
                    setTooltip({
                      x: e.clientX - box.left,
                      y: e.clientY - box.top,
                      title: `${s.name} · ${pt.raw.x}`,
                      accent: color,
                      lines: [formatMetric(pt.raw.y, spec.unit)],
                    });
                  }}
                  onMouseLeave={() => setTooltip(null)}
                />
              ))}
            </g>
          );
        })}

        {firstSeries?.points[0] ? (
          <text x={pad.left} y={h - 5} className={`text-[10px] font-mono ${isLight ? "fill-stone-500" : "fill-zinc-500"}`}>
            {firstSeries.points[0].x}
          </text>
        ) : null}
        {firstSeries?.points[firstSeries.points.length - 1] ? (
          <text
            x={w - pad.right}
            y={h - 5}
            textAnchor="end"
            className={`text-[10px] font-mono ${isLight ? "fill-stone-500" : "fill-zinc-500"}`}
          >
            {firstSeries.points[firstSeries.points.length - 1].x}
          </text>
        ) : null}
      </svg>
      <div className={`mt-1 flex flex-wrap gap-3 text-[11px] ${isLight ? "text-stone-600" : "text-zinc-400"}`}>
        {spec.series.map((s, i) => (
          <span key={`${s.name}-${i}`} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color ?? AI_PALETTE[i % AI_PALETTE.length] }} />
            {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

function AiDonutSvg({
  spec,
  width,
  isLight,
  setTooltip,
  containerRef,
}: {
  spec: Extract<AiChartSpec, { type: "donut" }>;
  width: number;
  isLight: boolean;
  setTooltip: (t: TooltipState) => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const size = Math.min(200, Math.max(160, width));
  const total = spec.slices.reduce((s, sl) => s + sl.value, 0) || 1;
  const arcs = d3
    .pie<(typeof spec.slices)[number]>()
    .value((d) => d.value)
    .padAngle(0.03)(spec.slices);
  const arcGen = d3
    .arc<d3.PieArcDatum<(typeof spec.slices)[number]>>()
    .innerRadius(size * 0.28)
    .outerRadius(size * 0.45)
    .cornerRadius(4);

  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row">
      <svg width={size} height={size} className="shrink-0">
        <g transform={`translate(${size / 2},${size / 2})`}>
          {arcs.map((a, i) => {
            const color = a.data.color ?? AI_PALETTE[i % AI_PALETTE.length];
            const share = ((a.data.value / total) * 100).toFixed(1);
            return (
              <path
                key={`${a.data.label}-${i}`}
                d={arcGen(a) ?? ""}
                fill={color}
                className="cursor-pointer transition-opacity hover:opacity-85"
                onMouseMove={(e) => {
                  const box = containerRef.current?.getBoundingClientRect();
                  if (!box) return;
                  setTooltip({
                    x: e.clientX - box.left,
                    y: e.clientY - box.top,
                    title: a.data.label,
                    accent: color,
                    lines: [`${share}% (${a.data.value.toFixed(1)})`],
                  });
                }}
                onMouseLeave={() => setTooltip(null)}
              />
            );
          })}
        </g>
      </svg>
      <div className="flex-1 space-y-1.5 text-xs">
        {spec.slices.map((s, i) => (
          <div key={`${s.label}-${i}`} className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 truncate">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color ?? AI_PALETTE[i % AI_PALETTE.length] }} />
              <span className={isLight ? "text-stone-700" : "text-zinc-300"}>{s.label}</span>
            </span>
            <span className={`font-mono ${isLight ? "text-stone-900" : "text-white"}`}>
              {((s.value / total) * 100).toFixed(1)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function AiScatterSvg({
  spec,
  width,
  isLight,
  setTooltip,
  containerRef,
}: {
  spec: Extract<AiChartSpec, { type: "scatter" }>;
  width: number;
  isLight: boolean;
  setTooltip: (t: TooltipState) => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const w = Math.max(220, width);
  const h = 210;
  const pad = { top: 14, right: 18, bottom: 32, left: 42 };
  const xs = spec.points.map((p) => p.x);
  const ys = spec.points.map((p) => p.y);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(0, ...ys);
  const yMax = Math.max(...ys);

  const xScale = d3
    .scaleLinear()
    .domain([xMin - 0.5, xMax + 0.5])
    .range([pad.left, w - pad.right]);
  const yScale = d3
    .scaleLinear()
    .domain([yMin, yMax + Math.max(2, (yMax - yMin) * 0.15)])
    .range([h - pad.bottom, pad.top]);

  return (
    <svg width={w} height={h} className="block w-full select-none overflow-visible">
      <line
        x1={pad.left}
        x2={w - pad.right}
        y1={h - pad.bottom}
        y2={h - pad.bottom}
        stroke={isLight ? "rgba(28,25,23,0.18)" : "rgba(255,255,255,0.16)"}
      />
      <line
        x1={pad.left}
        x2={pad.left}
        y1={pad.top}
        y2={h - pad.bottom}
        stroke={isLight ? "rgba(28,25,23,0.18)" : "rgba(255,255,255,0.16)"}
      />
      <text
        x={(pad.left + w - pad.right) / 2}
        y={h - 6}
        textAnchor="middle"
        className={`text-[10px] ${isLight ? "fill-stone-500" : "fill-zinc-400"}`}
      >
        {spec.xLabel}
      </text>
      <text
        x={12}
        y={(pad.top + h - pad.bottom) / 2}
        textAnchor="middle"
        transform={`rotate(-90, 12, ${(pad.top + h - pad.bottom) / 2})`}
        className={`text-[10px] ${isLight ? "fill-stone-500" : "fill-zinc-400"}`}
      >
        {spec.yLabel}
      </text>
      {spec.points.map((pt, i) => {
        const cx = xScale(pt.x);
        const cy = yScale(pt.y);
        const color = pt.color ?? AI_PALETTE[i % AI_PALETTE.length];
        const r = pt.size ? Math.max(5, Math.min(18, pt.size * 0.7)) : 8;
        return (
          <g
            key={`${pt.label}-${i}`}
            className="cursor-pointer"
            onMouseMove={(e) => {
              const box = containerRef.current?.getBoundingClientRect();
              if (!box) return;
              setTooltip({
                x: e.clientX - box.left,
                y: e.clientY - box.top,
                title: pt.label,
                accent: color,
                lines: [
                  `${spec.xLabel}: ${pt.x.toFixed(1)}`,
                  `${spec.yLabel}: ${pt.y.toFixed(1)}`,
                  ...(pt.group ? [`Group: ${pt.group}`] : []),
                ],
              });
            }}
            onMouseLeave={() => setTooltip(null)}
          >
            <circle cx={cx} cy={cy} r={r} fill={color} fillOpacity={0.35} stroke={color} strokeWidth={1.6} />
            <text
              x={cx}
              y={cy - r - 3}
              textAnchor="middle"
              className={`text-[9px] font-semibold ${isLight ? "fill-stone-800" : "fill-zinc-200"}`}
            >
              {pt.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
