"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CategoryRowMetric } from "@/components/aegis/dss/D3Charts";
import type { DssAsset } from "@/lib/dss";

type FlowColumn = "platform" | "category" | "risk";

type FlowNode = {
  id: string;
  col: FlowColumn;
  label: string;
  value: number;
  share: number;
  color: string;
  x: number;
  y0: number;
  y1: number;
};

type FlowLink = {
  id: string;
  source: FlowNode;
  target: FlowNode;
  value: number;
  sy0: number;
  sy1: number;
  ty0: number;
  ty1: number;
  color: string;
};

const PLATFORM_PALETTE = ["#38bdf8", "#a855f7", "#22d3ee", "#f59e0b", "#34d399", "#fb7185"];
const RISK_COLOR_MAP: Record<number, string> = {
  1: "#34d399",
  2: "#38bdf8",
  3: "#f59e0b",
  4: "#f97316",
  5: "#fb7185",
};

export function D3CapitalFlow({
  assets,
  categories,
  total,
  rebalanceField,
  formatValue,
  isLight,
}: {
  assets: DssAsset[];
  categories: CategoryRowMetric[];
  total: number;
  rebalanceField: string;
  formatValue: (v: number) => string;
  isLight: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(520);
  const [hoverNodeId, setHoverNodeId] = useState<string | null>(null);
  const [hoverLinkInfo, setHoverLinkInfo] = useState<{
    title: string;
    value: number;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) setWidth(el.clientWidth);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const height = 310;
  const padTop = 28;
  const padBottom = 14;
  const padSide = 16;
  const nodeWidth = 14;

  const { nodes, links } = useMemo(() => {
    const active = assets.filter((a) => a.value > 0);
    if (active.length === 0 || total <= 0) {
      return { nodes: [] as FlowNode[], links: [] as FlowLink[] };
    }

    const catColorMap = new Map(categories.map((c) => [c.name, c.color]));

    const platTotals = new Map<string, number>();
    const catTotals = new Map<string, number>();
    const riskTotals = new Map<string, { value: number; score: number }>();
    const pToC = new Map<string, number>();
    const cToR = new Map<string, number>();

    for (const a of active) {
      const pName = a.holding.platform?.trim() || "Unassigned";
      const cName = String((a.holding as Record<string, unknown>)[rebalanceField] ?? "") || "Unassigned";
      const rName = a.holding.riskFactor?.trim() || `Tier ${a.riskScore}`;

      platTotals.set(pName, (platTotals.get(pName) ?? 0) + a.value);
      catTotals.set(cName, (catTotals.get(cName) ?? 0) + a.value);
      const prevR = riskTotals.get(rName);
      riskTotals.set(rName, { value: (prevR?.value ?? 0) + a.value, score: a.riskScore });

      const pcKey = `${pName}|||${cName}`;
      pToC.set(pcKey, (pToC.get(pcKey) ?? 0) + a.value);

      const crKey = `${cName}|||${rName}`;
      cToR.set(crKey, (cToR.get(crKey) ?? 0) + a.value);
    }

    const usableH = height - padTop - padBottom;
    const xPlatform = padSide;
    const xCategory = Math.round(width / 2 - nodeWidth / 2);
    const xRisk = Math.max(padSide + 120, width - padSide - nodeWidth);

    const buildColumn = (
      col: FlowColumn,
      x: number,
      entries: Array<{ label: string; value: number; color: string }>,
    ): FlowNode[] => {
      const sorted = entries.sort((a, b) => b.value - a.value);
      const gap = Math.min(10, Math.max(4, Math.floor(40 / Math.max(1, sorted.length))));
      const totalGap = gap * Math.max(0, sorted.length - 1);
      const avail = Math.max(40, usableH - totalGap);
      let cursor = padTop;
      return sorted.map((e) => {
        const h = Math.max(6, (e.value / total) * avail);
        const node: FlowNode = {
          id: `${col}:${e.label}`,
          col,
          label: e.label,
          value: e.value,
          share: (e.value / total) * 100,
          color: e.color,
          x,
          y0: cursor,
          y1: cursor + h,
        };
        cursor += h + gap;
        return node;
      });
    };

    const platNodes = buildColumn(
      "platform",
      xPlatform,
      Array.from(platTotals.entries()).map(([label, value], i) => ({
        label,
        value,
        color: PLATFORM_PALETTE[i % PLATFORM_PALETTE.length],
      })),
    );
    const catNodes = buildColumn(
      "category",
      xCategory,
      Array.from(catTotals.entries()).map(([label, value], i) => ({
        label,
        value,
        color: catColorMap.get(label) ?? PLATFORM_PALETTE[i % PLATFORM_PALETTE.length],
      })),
    );
    const riskNodes = buildColumn(
      "risk",
      xRisk,
      Array.from(riskTotals.entries()).map(([label, info]) => ({
        label,
        value: info.value,
        color: RISK_COLOR_MAP[info.score] ?? "#f59e0b",
      })),
    );

    const nodeMap = new Map([...platNodes, ...catNodes, ...riskNodes].map((n) => [n.id, n]));
    const outOffset = new Map<string, number>();
    const inOffset = new Map<string, number>();

    const allLinks: FlowLink[] = [];

    const addEdges = (
      edgeMap: Map<string, number>,
      srcCol: FlowColumn,
      tgtCol: FlowColumn,
    ) => {
      const sortedEdges = Array.from(edgeMap.entries()).sort((a, b) => b[1] - a[1]);
      for (const [key, val] of sortedEdges) {
        const [sLabel, tLabel] = key.split("|||");
        const src = nodeMap.get(`${srcCol}:${sLabel}`);
        const tgt = nodeMap.get(`${tgtCol}:${tLabel}`);
        if (!src || !tgt || val <= 0) continue;

        const srcH = src.y1 - src.y0;
        const tgtH = tgt.y1 - tgt.y0;
        const sBand = (val / src.value) * srcH;
        const tBand = (val / tgt.value) * tgtH;

        const sStart = src.y0 + (outOffset.get(src.id) ?? 0);
        const tStart = tgt.y0 + (inOffset.get(tgt.id) ?? 0);
        outOffset.set(src.id, (outOffset.get(src.id) ?? 0) + sBand);
        inOffset.set(tgt.id, (inOffset.get(tgt.id) ?? 0) + tBand);

        allLinks.push({
          id: `${src.id}->${tgt.id}`,
          source: src,
          target: tgt,
          value: val,
          sy0: sStart,
          sy1: sStart + sBand,
          ty0: tStart,
          ty1: tStart + tBand,
          color: srcCol === "platform" ? tgt.color : tgt.color,
        });
      }
    };

    addEdges(pToC, "platform", "category");
    addEdges(cToR, "category", "risk");

    return {
      nodes: [...platNodes, ...catNodes, ...riskNodes],
      links: allLinks,
    };
  }, [assets, categories, padBottom, padSide, padTop, rebalanceField, total, width]);

  const ribbonPath = (l: FlowLink) => {
    const x0 = l.source.x + nodeWidth;
    const x1 = l.target.x;
    const mid = (x0 + x1) / 2;
    return [
      `M ${x0} ${l.sy0}`,
      `C ${mid} ${l.sy0}, ${mid} ${l.ty0}, ${x1} ${l.ty0}`,
      `L ${x1} ${l.ty1}`,
      `C ${mid} ${l.ty1}, ${mid} ${l.sy1}, ${x0} ${l.sy1}`,
      "Z",
    ].join(" ");
  };

  return (
    <div ref={containerRef} className="relative w-full">
      {hoverLinkInfo ? (
        <div
          className={`pointer-events-none absolute z-20 rounded-xl border px-3 py-1.5 text-xs shadow-xl backdrop-blur-md ${
            isLight
              ? "border-amber-900/20 bg-white/95 text-stone-900"
              : "border-white/15 bg-zinc-950/92 text-zinc-100"
          }`}
          style={{
            left: `${hoverLinkInfo.x}px`,
            top: `${hoverLinkInfo.y}px`,
            transform: "translate(-50%, -115%)",
          }}
        >
          <div className="font-semibold">{hoverLinkInfo.title}</div>
          <div className="text-[11px] text-amber-400">
            {formatValue(hoverLinkInfo.value)} ({((hoverLinkInfo.value / Math.max(1, total)) * 100).toFixed(1)}%)
          </div>
        </div>
      ) : null}

      <svg width={width} height={height} className="block w-full select-none overflow-visible">
        <text x={padSide} y={14} className={`text-[10px] font-bold uppercase tracking-wider ${isLight ? "fill-stone-500" : "fill-zinc-400"}`}>
          Platform
        </text>
        <text x={width / 2} y={14} textAnchor="middle" className={`text-[10px] font-bold uppercase tracking-wider ${isLight ? "fill-stone-500" : "fill-zinc-400"}`}>
          Kategori
        </text>
        <text x={width - padSide} y={14} textAnchor="end" className={`text-[10px] font-bold uppercase tracking-wider ${isLight ? "fill-stone-500" : "fill-zinc-400"}`}>
          Tier Risiko
        </text>

        {/* Flow Ribbons */}
        {links.map((link, idx) => {
          const isConnected =
            !hoverNodeId || link.source.id === hoverNodeId || link.target.id === hoverNodeId;
          return (
            <path
              key={`${link.id}-${idx}`}
              d={ribbonPath(link)}
              fill={link.color}
              fillOpacity={isConnected ? 0.32 : 0.06}
              className="cursor-pointer transition-opacity duration-150"
              onMouseMove={(e) => {
                const box = containerRef.current?.getBoundingClientRect();
                if (!box) return;
                setHoverLinkInfo({
                  title: `${link.source.label} → ${link.target.label}`,
                  value: link.value,
                  x: e.clientX - box.left,
                  y: e.clientY - box.top,
                });
              }}
              onMouseLeave={() => setHoverLinkInfo(null)}
            />
          );
        })}

        {/* Column Nodes */}
        {nodes.map((node, idx) => {
          const nodeH = Math.max(4, node.y1 - node.y0);
          const isLeftCol = node.col === "platform";
          const isRightCol = node.col === "risk";
          const labelX = isLeftCol ? node.x + nodeWidth + 6 : isRightCol ? node.x - 6 : node.x + nodeWidth / 2;
          const anchor = isLeftCol ? "start" : isRightCol ? "end" : "middle";

          return (
            <g
              key={`${node.id}-${idx}`}
              className="cursor-pointer"
              onMouseEnter={() => setHoverNodeId(node.id)}
              onMouseMove={(e) => {
                const box = containerRef.current?.getBoundingClientRect();
                if (!box) return;
                setHoverLinkInfo({
                  title: `${node.label} (${node.col})`,
                  value: node.value,
                  x: e.clientX - box.left,
                  y: e.clientY - box.top,
                });
              }}
              onMouseLeave={() => {
                setHoverNodeId(null);
                setHoverLinkInfo(null);
              }}
            >
              <rect
                x={node.x}
                y={node.y0}
                width={nodeWidth}
                height={nodeH}
                rx={4}
                fill={node.color}
              />
              {nodeH >= 13 ? (
                <text
                  x={labelX}
                  y={node.y0 + nodeH / 2 + 3}
                  textAnchor={anchor}
                  className={`text-[10px] font-semibold ${isLight ? "fill-stone-800" : "fill-zinc-200"}`}
                >
                  {node.label.slice(0, 14)} ({node.share.toFixed(0)}%)
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
