"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import {
  Box,
  Compass,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { CategoryRowMetric } from "@/components/aegis/dss/D3Charts";
import type { DssAsset } from "@/lib/dss";

type ColorMode = "category" | "risk" | "pnl";
type CameraPreset = "isometric" | "top" | "horizon";

type TowerMeta = {
  id: string;
  symbol: string;
  name: string;
  category: string;
  platform: string;
  riskLabel: string;
  riskScore: number;
  value: number;
  share: number;
  pnl: number | null;
  color: string;
  x: number;
  z: number;
  targetHeight: number;
};

function riskColorHex(score: number): string {
  if (score >= 5) return "#fb7185";
  if (score >= 4) return "#f97316";
  if (score >= 3) return "#f59e0b";
  if (score >= 2) return "#38bdf8";
  return "#34d399";
}

function pnlColorHex(pnl: number | null): string {
  if (pnl === null) return "#94a3b8";
  if (pnl > 0) return "#34d399";
  if (pnl < 0) return "#fb7185";
  return "#f59e0b";
}

export function PortfolioSpatial3D({
  assets,
  categories,
  rebalanceField,
  formatValue,
  formatCompactValue,
  isLight,
}: {
  assets: DssAsset[];
  categories: CategoryRowMetric[];
  rebalanceField: string;
  formatValue: (v: number) => string;
  formatCompactValue: (v: number) => string;
  isLight: boolean;
}) {
  const [colorMode, setColorMode] = useState<ColorMode>("category");
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [presetNonce, setPresetNonce] = useState<{ preset: CameraPreset; n: number }>({
    preset: "isometric",
    n: 0,
  });
  const [hoveredTower, setHoveredTower] = useState<{
    meta: TowerMeta;
    x: number;
    y: number;
  } | null>(null);
  const [selectedTower, setSelectedTower] = useState<TowerMeta | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const autoOrbitRef = useRef(autoOrbit);
  const selectedIdRef = useRef<string | null>(null);
  const cameraCommandRef = useRef<{
    theta?: number;
    phi?: number;
    radius?: number;
    deltaRadius?: number;
  } | null>(null);

  useEffect(() => {
    autoOrbitRef.current = autoOrbit;
  }, [autoOrbit]);

  useEffect(() => {
    selectedIdRef.current = selectedTower?.id ?? null;
  }, [selectedTower]);

  const categoryColorMap = useMemo(
    () => new Map(categories.map((c) => [c.name, c.color])),
    [categories],
  );

  const towers = useMemo<TowerMeta[]>(() => {
    const active = assets.filter((a) => a.value > 0).slice(0, 32);
    if (active.length === 0) return [];

    const categoryNames = categories.map((c) => c.name);
    const maxVal = Math.max(...active.map((a) => a.value), 1);

    // Group holdings by (category, riskTier) cell so towers never overlap
    const cellGroups = new Map<string, DssAsset[]>();
    for (const asset of active) {
      const cat = String((asset.holding as Record<string, unknown>)[rebalanceField] ?? "") || "Unassigned";
      const cellKey = `${cat}__${asset.riskScore}`;
      const list = cellGroups.get(cellKey) ?? [];
      list.push(asset);
      cellGroups.set(cellKey, list);
    }

    const catCount = Math.max(1, categoryNames.length);
    const catSpan = Math.min(12, Math.max(6, catCount * 2.4));

    const out: TowerMeta[] = [];
    for (const asset of active) {
      const cat = String((asset.holding as Record<string, unknown>)[rebalanceField] ?? "") || "Unassigned";
      const catIndex = Math.max(0, categoryNames.indexOf(cat));
      const baseX = catCount === 1 ? 0 : -catSpan / 2 + (catIndex / (catCount - 1)) * catSpan;
      const baseZ = (asset.riskScore - 3) * 2.2;

      const siblings = cellGroups.get(`${cat}__${asset.riskScore}`) ?? [asset];
      const sibIndex = siblings.findIndex((s) => s.holdingId === asset.holdingId);
      const cols = Math.ceil(Math.sqrt(siblings.length));
      const row = Math.floor(sibIndex / cols);
      const col = sibIndex % cols;
      const jitterX = (col - (cols - 1) / 2) * 0.72;
      const jitterZ = (row - (Math.ceil(siblings.length / cols) - 1) / 2) * 0.72;

      const normHeight = 0.55 + Math.sqrt(asset.value / maxVal) * 5.2;
      const color =
        colorMode === "category"
          ? (categoryColorMap.get(cat) ?? "#f59e0b")
          : colorMode === "risk"
            ? riskColorHex(asset.riskScore)
            : pnlColorHex(asset.pnl);

      out.push({
        id: asset.holdingId,
        symbol: (asset.holding.assetSymbol || asset.holding.asset || "?").slice(0, 10),
        name: asset.holding.asset,
        category: cat,
        platform: asset.holding.platform || "-",
        riskLabel: asset.holding.riskFactor || `Tier ${asset.riskScore}`,
        riskScore: asset.riskScore,
        value: asset.value,
        share: asset.share,
        pnl: asset.pnl,
        color,
        x: baseX + jitterX,
        z: baseZ + jitterZ,
        targetHeight: normHeight,
      });
    }
    return out;
  }, [assets, categories, categoryColorMap, colorMode, rebalanceField]);

  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(300, container.clientHeight);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 120);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Lighting
    const ambient = new THREE.AmbientLight(0xffffff, isLight ? 1.15 : 0.75);
    scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(0xfff4d6, isLight ? 1.3 : 1.65);
    keyLight.position.set(10, 18, 12);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, isLight ? 0.45 : 0.85);
    rimLight.position.set(-12, 8, -10);
    scene.add(rimLight);

    // Holographic Spatial Floor Grid & Radar Rings
    const gridHelper = new THREE.GridHelper(
      18,
      18,
      isLight ? 0xd97706 : 0xf59e0b,
      isLight ? 0xd6d3d1 : 0x27272a,
    );
    gridHelper.position.y = 0;
    const gridMats = Array.isArray(gridHelper.material) ? gridHelper.material : [gridHelper.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = isLight ? 0.35 : 0.4;
    });
    scene.add(gridHelper);

    const radarRingGeo = new THREE.RingGeometry(8.5, 8.62, 64);
    const radarRingMat = new THREE.MeshBasicMaterial({
      color: isLight ? 0xd97706 : 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: isLight ? 0.25 : 0.3,
    });
    const radarRing = new THREE.Mesh(radarRingGeo, radarRingMat);
    radarRing.rotation.x = -Math.PI / 2;
    radarRing.position.y = 0.01;
    scene.add(radarRing);

    // Extruded Hex Towers
    const baseHexGeo = new THREE.CylinderGeometry(0.28, 0.32, 1, 6);
    const capRingGeo = new THREE.RingGeometry(0.22, 0.3, 6);
    const pulseRingGeo = new THREE.RingGeometry(0.36, 0.45, 24);

    const towerEntries: Array<{
      meta: TowerMeta;
      mesh: THREE.Mesh;
      mat: THREE.MeshStandardMaterial;
      cap: THREE.Mesh;
      pulse?: THREE.Mesh;
      currentH: number;
    }> = [];

    const pulseMeshes: THREE.Mesh[] = [];
    const disposableGeos: THREE.BufferGeometry[] = [radarRingGeo, baseHexGeo, capRingGeo, pulseRingGeo];
    const disposableMats: THREE.Material[] = [radarRingMat];

    towers.forEach((t, idx) => {
      const col = new THREE.Color(t.color);
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: isLight ? 0.14 : 0.34,
        roughness: 0.28,
        metalness: 0.42,
        transparent: true,
        opacity: 0.92,
      });
      disposableMats.push(mat);

      const mesh = new THREE.Mesh(baseHexGeo, mat);
      mesh.position.set(t.x, 0.01, t.z);
      mesh.scale.set(1, 0.02, 1);
      mesh.userData = { towerId: t.id };
      scene.add(mesh);

      const capMat = new THREE.MeshBasicMaterial({
        color: isLight ? 0xffffff : col.clone().lerp(new THREE.Color(0xffffff), 0.45),
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      });
      disposableMats.push(capMat);

      const cap = new THREE.Mesh(capRingGeo, capMat);
      cap.rotation.x = -Math.PI / 2;
      cap.position.set(t.x, 0.03, t.z);
      scene.add(cap);

      let pulse: THREE.Mesh | undefined;
      if (idx < 3 || t.riskScore >= 5) {
        const pulseMat = new THREE.MeshBasicMaterial({
          color: col,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.45,
        });
        disposableMats.push(pulseMat);
        pulse = new THREE.Mesh(pulseRingGeo, pulseMat);
        pulse.rotation.x = -Math.PI / 2;
        pulse.position.set(t.x, 0.02, t.z);
        scene.add(pulse);
        pulseMeshes.push(pulse);
      }

      towerEntries.push({ meta: t, mesh, mat, cap, pulse, currentH: 0.02 });
    });

    // Camera spherical orbit state
    let theta = Math.PI * 0.24;
    let phi = 1.04;
    let radius = 15.2;
    let targetTheta = theta;
    let targetPhi = phi;
    let targetRadius = radius;
    let isDragging = false;
    let dragDistance = 0;
    let prevPointer = { x: 0, y: 0 };

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(-99, -99);
    let pointerClient = { x: 0, y: 0 };
    let pointerInside = false;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      dragDistance = 0;
      prevPointer = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerInside = true;
      pointerClient = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      if (isDragging) {
        const dx = e.clientX - prevPointer.x;
        const dy = e.clientY - prevPointer.y;
        dragDistance += Math.hypot(dx, dy);
        prevPointer = { x: e.clientX, y: e.clientY };
        targetTheta -= dx * 0.008;
        targetPhi = Math.max(0.28, Math.min(1.42, targetPhi - dy * 0.007));
      }
    };

    const onPointerUp = () => {
      if (isDragging && dragDistance < 5 && pointerInside) {
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(towerEntries.map((t) => t.mesh), false);
        if (hits.length > 0) {
          const hitId = hits[0].object.userData?.towerId as string | undefined;
          const found = towerEntries.find((t) => t.meta.id === hitId);
          if (found) setSelectedTower(found.meta);
        } else {
          setSelectedTower(null);
        }
      }
      isDragging = false;
    };

    const onPointerLeave = () => {
      isDragging = false;
      pointerInside = false;
      setHoveredTower(null);
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetRadius = Math.max(7.5, Math.min(24, targetRadius + e.deltaY * 0.01));
    };

    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("pointerleave", onPointerLeave);
    dom.addEventListener("wheel", onWheel, { passive: false });

    const ro = new ResizeObserver(() => {
      const w = Math.max(280, container.clientWidth);
      const h = Math.max(280, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    let elapsed = 0;
    let lastTs = performance.now();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      elapsed += dt;

      if (cameraCommandRef.current) {
        const cmd = cameraCommandRef.current;
        if (cmd.theta !== undefined) targetTheta = cmd.theta;
        if (cmd.phi !== undefined) targetPhi = cmd.phi;
        if (cmd.radius !== undefined) targetRadius = cmd.radius;
        if (cmd.deltaRadius !== undefined) {
          targetRadius = Math.max(7.5, Math.min(24, targetRadius + cmd.deltaRadius));
        }
        cameraCommandRef.current = null;
      }

      if (autoOrbitRef.current && !isDragging) {
        targetTheta += dt * 0.16;
      }

      theta += (targetTheta - theta) * 0.12;
      phi += (targetPhi - phi) * 0.12;
      radius += (targetRadius - radius) * 0.12;

      camera.position.set(
        radius * Math.sin(phi) * Math.sin(theta),
        radius * Math.cos(phi),
        radius * Math.sin(phi) * Math.cos(theta),
      );
      camera.lookAt(0, 1.5, 0);

      // Animate tower rise & pulse rings
      let hoveredId: string | null = null;
      if (pointerInside && !isDragging) {
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(towerEntries.map((t) => t.mesh), false);
        if (hits.length > 0) {
          hoveredId = (hits[0].object.userData?.towerId as string) ?? null;
          const found = towerEntries.find((t) => t.meta.id === hoveredId);
          if (found) {
            setHoveredTower({ meta: found.meta, x: pointerClient.x, y: pointerClient.y });
          }
        } else {
          setHoveredTower(null);
        }
      }

      for (const entry of towerEntries) {
        entry.currentH += (entry.meta.targetHeight - entry.currentH) * 0.12;
        entry.mesh.scale.set(1, entry.currentH, 1);
        entry.mesh.position.y = entry.currentH / 2;
        entry.cap.position.y = entry.currentH + 0.02;

        const isFocused = entry.meta.id === hoveredId || entry.meta.id === selectedIdRef.current;
        entry.mat.emissiveIntensity = isFocused ? 0.95 : isLight ? 0.14 : 0.34;
      }

      pulseMeshes.forEach((pm, i) => {
        const wave = 1 + ((elapsed * 0.9 + i * 0.27) % 1) * 0.7;
        pm.scale.set(wave, wave, 1);
        const pmMat = pm.material as THREE.MeshBasicMaterial;
        pmMat.opacity = 0.55 * (1 - ((elapsed * 0.9 + i * 0.27) % 1));
      });

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("pointerleave", onPointerLeave);
      dom.removeEventListener("wheel", onWheel);
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      gridHelper.dispose();
      renderer.dispose();
    };
  }, [isLight, towers]);

  const applyPreset = (preset: CameraPreset) => {
    setPresetNonce((prev) => ({ preset, n: prev.n + 1 }));
    if (preset === "isometric") {
      cameraCommandRef.current = { theta: Math.PI * 0.24, phi: 1.04, radius: 15.2 };
    } else if (preset === "top") {
      cameraCommandRef.current = { theta: 0, phi: 0.32, radius: 16.5 };
    } else {
      cameraCommandRef.current = { theta: Math.PI * 0.15, phi: 1.32, radius: 13.8 };
    }
  };

  return (
    <div
      className={
        fullscreen
          ? `fixed inset-0 z-[90] flex flex-col p-4 sm:p-6 ${
              isLight ? "bg-amber-50/95" : "bg-zinc-950/95"
            } backdrop-blur-xl`
          : "relative flex flex-col"
      }
    >
      {/* Controls Bar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "category", label: "Kategori" },
              { id: "risk", label: "Tier Risiko" },
              { id: "pnl", label: "Momentum P/L" },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setColorMode(mode.id)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                colorMode === mode.id
                  ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                  : isLight
                    ? "border-amber-900/15 bg-white/80 text-stone-700"
                    : "border-white/10 bg-black/30 text-zinc-400 hover:text-white"
              }`}
            >
              Warna: {mode.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "isometric", label: "Iso 3D" },
              { id: "top", label: "Top" },
              { id: "horizon", label: "Horizon" },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id)}
              className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                presetNonce.preset === p.id && presetNonce.n > 0
                  ? "border-sky-400/45 bg-sky-500/15 text-sky-300"
                  : "border-white/10 bg-black/25 text-zinc-400 hover:text-white"
              }`}
            >
              {p.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setAutoOrbit((v) => !v)}
            className="icon-button h-7 w-7"
            title={autoOrbit ? "Jeda Auto-Orbit" : "Mulai Auto-Orbit"}
          >
            {autoOrbit ? <Pause size={12} /> : <Play size={12} />}
          </button>
          <button
            type="button"
            onClick={() => {
              cameraCommandRef.current = { deltaRadius: -2.2 };
            }}
            className="icon-button h-7 w-7"
            title="Zoom In"
          >
            <ZoomIn size={12} />
          </button>
          <button
            type="button"
            onClick={() => {
              cameraCommandRef.current = { deltaRadius: 2.2 };
            }}
            className="icon-button h-7 w-7"
            title="Zoom Out"
          >
            <ZoomOut size={12} />
          </button>
          <button
            type="button"
            onClick={() => applyPreset("isometric")}
            className="icon-button h-7 w-7"
            title="Reset Kamera"
          >
            <RotateCcw size={12} />
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            className="icon-button h-7 w-7"
            title={fullscreen ? "Keluar Layar Penuh" : "Perbesar 3D Map"}
          >
            {fullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
          </button>
        </div>
      </div>

      {/* 3D Canvas Stage */}
      <div
        className={`relative overflow-hidden rounded-2xl border ${
          fullscreen ? "flex-1" : "h-[340px]"
        } ${
          isLight
            ? "border-amber-900/15 bg-gradient-to-b from-amber-50/90 to-orange-50/60"
            : "border-white/10 bg-[radial-gradient(circle_at_50%_20%,rgba(245,158,11,0.12),rgba(8,10,15,0.92))]"
        }`}
      >
        <div ref={stageRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

        {/* Subtle Coordinate Legend Overlay */}
        <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2 text-[10px]">
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/50 px-2.5 py-1 font-medium text-zinc-200 backdrop-blur-md">
            <Box size={11} className="text-amber-400" /> Drag untuk Putar 360° · Scroll untuk Zoom
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/50 px-2.5 py-1 font-medium text-zinc-300 backdrop-blur-md">
            <Compass size={11} className="text-sky-400" /> X: Kategori · Z: Tier Risiko · Tinggi: Valuasi
          </span>
        </div>

        {/* Hover Floating HUD Tooltip */}
        {hoveredTower ? (
          <div
            className={`pointer-events-none absolute z-20 min-w-[12rem] rounded-xl border px-3 py-2 text-xs shadow-2xl backdrop-blur-md ${
              isLight
                ? "border-amber-900/20 bg-white/95 text-stone-900"
                : "border-white/15 bg-zinc-950/92 text-zinc-100"
            }`}
            style={{
              left: `${Math.min(Math.max(90, hoveredTower.x), 360)}px`,
              top: `${Math.max(70, hoveredTower.y)}px`,
              transform: "translate(-50%, -115%)",
            }}
          >
            <div className="flex items-center gap-1.5 font-bold">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: hoveredTower.meta.color }}
              />
              <span>{hoveredTower.meta.symbol}</span>
              <span className="text-[11px] font-normal opacity-75">· {hoveredTower.meta.category}</span>
            </div>
            <div className="mt-1 space-y-0.5 text-[11px] opacity-85">
              <div>Nilai: {formatValue(hoveredTower.meta.value)} ({hoveredTower.meta.share.toFixed(2)}%)</div>
              <div>Platform: {hoveredTower.meta.platform} · Risk: {hoveredTower.meta.riskLabel}</div>
            </div>
          </div>
        ) : null}

        {/* Clicked Target Lock Card */}
        {selectedTower ? (
          <div
            className={`absolute bottom-3 left-3 right-3 sm:right-auto sm:w-80 rounded-xl border p-3 text-xs shadow-2xl backdrop-blur-md ${
              isLight
                ? "border-amber-900/20 bg-white/92 text-stone-900"
                : "border-amber-400/35 bg-zinc-950/88 text-zinc-100"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: selectedTower.color }} />
                <span>{selectedTower.name} ({selectedTower.symbol})</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTower(null)}
                className="text-[10px] text-zinc-400 hover:text-white"
              >
                Tutup
              </button>
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
              <span className="text-zinc-400">Valuasi:</span>
              <span className="text-right font-mono font-semibold text-amber-400">
                {formatCompactValue(selectedTower.value)} ({selectedTower.share.toFixed(1)}%)
              </span>
              <span className="text-zinc-400">Kategori / Platform:</span>
              <span className="text-right">{selectedTower.category} · {selectedTower.platform}</span>
              <span className="text-zinc-400">Risiko / P&amp;L:</span>
              <span className="text-right">
                {selectedTower.riskLabel} ·{" "}
                {selectedTower.pnl === null ? "-" : formatCompactValue(selectedTower.pnl)}
              </span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
