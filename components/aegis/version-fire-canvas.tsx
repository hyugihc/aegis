"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { getThemeTone, type AppTheme, type FirePhaseKey } from "@/lib/themes";

export type { FirePhaseKey };

type PhaseVisualPreset = {
  modeIndex: number; // 0: Dawn, 1: Ember, 2: Horizon, 3: Aura, 4: Aether
  speed: number;
  turbulence: number;
  swirl: number;
  dark: {
    bg: string;
    outer: string;
    mid: string;
    core: string;
    sparkA: string;
    sparkB: string;
  };
  light: {
    bg: string;
    outer: string;
    mid: string;
    core: string;
    sparkA: string;
    sparkB: string;
  };
};

const FIRE_PRESETS: Record<FirePhaseKey, PhaseVisualPreset> = {
  Dawn: {
    modeIndex: 0,
    speed: 0.72,
    turbulence: 1.85,
    swirl: 0.35,
    dark: {
      bg: "#121028",
      outer: "#db4a73",
      mid: "#fbbf24",
      core: "#fef9c3",
      sparkA: "#fde047",
      sparkB: "#fda4af",
    },
    light: {
      bg: "#fffaf0",
      outer: "#fde68a",
      mid: "#f59e0b",
      core: "#b45309",
      sparkA: "#d97706",
      sparkB: "#ea580c",
    },
  },
  Ember: {
    modeIndex: 1,
    speed: 1.08,
    turbulence: 2.55,
    swirl: 0.65,
    dark: {
      bg: "#140403",
      outer: "#b91c1c",
      mid: "#f97316",
      core: "#fef08a",
      sparkA: "#fb923c",
      sparkB: "#ef4444",
    },
    light: {
      bg: "#fff7ed",
      outer: "#fed7aa",
      mid: "#ea580c",
      core: "#b91c1c",
      sparkA: "#ea580c",
      sparkB: "#dc2626",
    },
  },
  Horizon: {
    modeIndex: 2,
    speed: 1.25,
    turbulence: 2.1,
    swirl: 0.9,
    dark: {
      bg: "#04090e",
      outer: "#0369a1",
      mid: "#06b6d4",
      core: "#cffafe",
      sparkA: "#22d3ee",
      sparkB: "#38bdf8",
    },
    light: {
      bg: "#f0fdfa",
      outer: "#a5f3fc",
      mid: "#0891b2",
      core: "#0369a1",
      sparkA: "#0284c7",
      sparkB: "#0d9488",
    },
  },
  Aura: {
    modeIndex: 3,
    speed: 0.92,
    turbulence: 2.25,
    swirl: 1.45,
    dark: {
      bg: "#040b08",
      outer: "#065f46",
      mid: "#10b981",
      core: "#a7f3d0",
      sparkA: "#34d399",
      sparkB: "#2dd4bf",
    },
    light: {
      bg: "#f0fdf4",
      outer: "#a7f3d0",
      mid: "#059669",
      core: "#065f46",
      sparkA: "#059669",
      sparkB: "#0f766e",
    },
  },
  Aether: {
    modeIndex: 4,
    speed: 0.86,
    turbulence: 2.4,
    swirl: 1.75,
    dark: {
      bg: "#080510",
      outer: "#5b21b6",
      mid: "#a855f7",
      core: "#f5d0fe",
      sparkA: "#c084fc",
      sparkB: "#e879f9",
    },
    light: {
      bg: "#faf5ff",
      outer: "#e9d5ff",
      mid: "#9333ea",
      core: "#6b21a8",
      sparkA: "#7e22ce",
      sparkB: "#c026d3",
    },
  },
};

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform float uTime;
  uniform float uBurst;
  uniform float uSpeed;
  uniform float uTurbulence;
  uniform float uSwirl;
  uniform float uMode;
  uniform float uLightMode;
  uniform float uFooterMode;
  uniform vec2 uResolution;
  uniform vec2 uPointer;
  uniform vec3 uBgColor;
  uniform vec3 uOuterColor;
  uniform vec3 uMidColor;
  uniform vec3 uCoreColor;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 5; i++) {
      v += amp * noise(p);
      p = rot * p * 2.02;
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv;
    float aspect = max(uResolution.x / max(uResolution.y, 1.0), 0.5);
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
    p -= uPointer * 0.08;

    float t = uTime * uSpeed;
    float flame = 0.0;

    // Mode 0: Dawn (radiant rising solar plumes)
    float w0 = max(0.0, 1.0 - abs(uMode - 0.0));
    if (w0 > 0.01) {
      vec2 q = vec2(p.x * 1.4, (uv.y - 0.08) * 1.8);
      float n = fbm(vec2(q.x * 2.2, q.y * 2.0 - t * 0.9));
      float rays = 0.5 + 0.5 * sin(atan(p.y + 0.45, p.x) * 8.0 + t * 1.2 + n * 2.2);
      float baseGlow = exp(-length(p - vec2(0.0, -0.22)) * 1.75);
      float plume = smoothstep(0.95, 0.05, uv.y) * (n * 0.72 + rays * 0.28);
      flame += w0 * (plume * 0.85 + baseGlow * 0.55);
    }

    // Mode 1: Ember (molten forge inferno)
    float w1 = max(0.0, 1.0 - abs(uMode - 1.0));
    if (w1 > 0.01) {
      vec2 q = vec2(p.x * 1.6, uv.y * 1.9);
      float n1 = fbm(vec2(q.x * uTurbulence, q.y * 2.1 - t * 1.45));
      float n2 = fbm(vec2(q.x * 3.4 + n1 * 1.3, q.y * 3.2 - t * 2.1));
      float shape = smoothstep(1.05, 0.0, uv.y + abs(p.x) * 0.35);
      flame += w1 * clamp((n1 * 0.65 + n2 * 0.55) * shape * 1.35, 0.0, 1.4);
    }

    // Mode 2: Horizon (sweeping cyan plasma aurora ribbons)
    float w2 = max(0.0, 1.0 - abs(uMode - 2.0));
    if (w2 > 0.01) {
      vec2 q = vec2(p.x * 1.15 - t * 0.55, p.y * 2.3);
      float ribbon = fbm(q * 1.9 + vec2(0.0, sin(p.x * 2.4 - t) * 0.4));
      float wave = exp(-abs(p.y + 0.06 - (ribbon - 0.45) * 0.65) * 4.4);
      float secondary = exp(-abs(p.y - 0.18 + (ribbon - 0.5) * 0.5) * 5.2) * 0.65;
      flame += w2 * clamp((wave + secondary) * (0.65 + ribbon * 0.7), 0.0, 1.35);
    }

    // Mode 3: Aura (spiraling emerald wildfire vortex)
    float w3 = max(0.0, 1.0 - abs(uMode - 3.0));
    if (w3 > 0.01) {
      float r = length(p);
      float angle = atan(p.y, p.x) + r * 2.6 - t * 1.1;
      vec2 swirlUv = vec2(cos(angle), sin(angle)) * r * 2.2;
      float n = fbm(swirlUv * 1.5 - vec2(0.0, t * 0.65));
      float ring = exp(-abs(r - 0.36 - (n - 0.5) * 0.18) * 5.5);
      float core = exp(-r * 2.4) * 0.65;
      flame += w3 * clamp((ring + core) * (0.7 + n * 0.8), 0.0, 1.35);
    }

    // Mode 4: Aether (levitating helical astral fire)
    float w4 = max(0.0, 1.0 - abs(uMode - 4.0));
    if (w4 > 0.01) {
      float helixA = sin(uv.y * 7.5 - t * 1.8) * 0.24;
      float helixB = -helixA;
      float strandA = exp(-abs(p.x - helixA) * 5.0);
      float strandB = exp(-abs(p.x - helixB) * 5.0);
      float n = fbm(vec2(p.x * 2.8, uv.y * 3.0 - t * 1.25));
      flame += w4 * clamp((strandA + strandB * 0.85) * (0.45 + n * 0.95), 0.0, 1.35);
    }

    // Click ignition shockwave burst
    float dist = length(p);
    float ringRadius = (1.0 - uBurst) * 1.15;
    float shockwave = exp(-abs(dist - ringRadius) * 14.0) * uBurst * 1.1;
    float flash = exp(-dist * 1.6) * uBurst * 0.65;

    if (uFooterMode > 0.5) {
      float spanX = uv.x * clamp(aspect * 0.72, 1.4, 6.2);
      float edgeX = smoothstep(0.0, 0.08, uv.x) * smoothstep(1.0, 0.92, uv.x);
      float pointerShift = uPointer.x * 0.14;
      float footerFlame = 0.0;

      // Mode 0: Dawn — serene golden-rose sunrise horizon glow
      if (w0 > 0.01) {
        float nDawn = fbm(vec2((spanX - pointerShift) * 1.15, uv.y * 2.2 - t * 0.65));
        float rays = 0.5 + 0.5 * sin((spanX - pointerShift) * 4.2 + t * 0.85 + nDawn * 1.8);
        float horizonBed = exp(-uv.y * 2.65);
        float dawnPlume = smoothstep(0.95, 0.0, uv.y) * (0.48 + nDawn * 0.55 + rays * 0.22);
        footerFlame += w0 * (horizonBed * 0.78 + dawnPlume * 0.42);
      }

      // Mode 1: Ember — turbulent volcanic flame tongues across the hearth
      if (w1 > 0.01) {
        float n1 = fbm(vec2((spanX - pointerShift) * 1.85, uv.y * 2.4 - t * 1.45));
        float n2 = fbm(vec2((spanX - pointerShift) * 3.1 + n1 * 1.1, uv.y * 3.6 - t * 2.15));
        float tongues = smoothstep(0.98, 0.0, uv.y + (1.0 - n1) * 0.32);
        float hearthBed = exp(-uv.y * 3.2) * 0.65;
        footerFlame += w1 * clamp((n1 * 0.58 + n2 * 0.56) * tongues * 1.25 + hearthBed, 0.0, 1.35);
      }

      // Fallback for other phases if rendered in footer
      float wOther = max(w2, max(w3, w4));
      if (wOther > 0.01) {
        float nOther = fbm(vec2((spanX - pointerShift) * 1.6 - t * 0.35, uv.y * 2.4 - t * 1.1));
        float waveGlow = exp(-uv.y * 2.8) * (0.62 + nOther * 0.72);
        footerFlame += wOther * waveGlow;
      }

      float burstWave = exp(-abs(uv.y - (1.0 - uBurst) * 0.85) * 8.0) * uBurst * 0.9;
      float burstLift = exp(-uv.y * 1.8) * uBurst * 0.55;
      float footerIntensity = clamp(footerFlame + burstWave + burstLift, 0.0, 1.35);

      vec3 footerCol = mix(uOuterColor, uMidColor, smoothstep(0.22, 0.72, footerIntensity));
      footerCol = mix(footerCol, uCoreColor, smoothstep(0.68, 1.15, footerIntensity));
      if (uLightMode > 0.5) {
        footerCol = mix(footerCol, uMidColor, 0.25);
      }

      float topFade = smoothstep(1.0, 0.08, uv.y);
      float alpha = clamp(footerIntensity * 1.12 * topFade * (0.35 + 0.65 * edgeX), 0.0, 0.94);
      gl_FragColor = vec4(footerCol, alpha);
      return;
    }

    float intensity = clamp(flame + shockwave + flash, 0.0, 1.35);

    vec3 col = mix(uBgColor, uOuterColor, smoothstep(0.05, 0.42, intensity));
    col = mix(col, uMidColor, smoothstep(0.32, 0.78, intensity));
    col = mix(col, uCoreColor, smoothstep(0.68, 1.18, intensity));

    // Gentle vignette & surface balance for UI readability
    float edgeFade = smoothstep(1.35, 0.25, length(p * vec2(0.75, 1.0)));
    col = mix(uBgColor, col, mix(0.68, 0.92, edgeFade));

    // In light mode keep background luminous while preserving vivid flame accents
    if (uLightMode > 0.5) {
      col = mix(uBgColor, col, 0.78);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

const PARTICLE_VERTEX_SHADER = /* glsl */ `
  attribute float aSeed;
  attribute float aScale;
  uniform float uTime;
  uniform float uBurst;
  uniform float uMode;
  uniform float uSpeed;
  uniform float uFooterMode;
  uniform float uAspect;
  varying float vAlpha;
  varying float vSeed;

  void main() {
    vSeed = aSeed;
    float t = uTime * uSpeed + aSeed * 12.56;
    vec3 pos = position;

    // Default rising trajectory
    float life = fract(aSeed + uTime * (0.14 + aScale * 0.08) * uSpeed);
    float x = pos.x;
    float y = mix(-1.05, 1.1, life);

    if (uFooterMode > 0.5) {
      x = pos.x * clamp(uAspect * 0.45, 1.0, 4.5) + sin(t * 1.5 + aSeed * 15.0) * 0.12;
      y = mix(-1.05, 0.92, life) + uBurst * 0.35 * (0.4 + aScale);
      vAlpha = sin(life * 3.14159) * (0.45 + 0.55 * aScale) * smoothstep(1.0, 0.68, life) + uBurst * 0.3;

      vec4 footerMv = modelViewMatrix * vec4(x, y, pos.z, 1.0);
      gl_PointSize = (9.0 + aScale * 16.0 + uBurst * 9.0) * (1.0 / max(1.0, -footerMv.z));
      gl_Position = projectionMatrix * footerMv;
      return;
    }

    // Mode-specific motion overlays
    float w2 = max(0.0, 1.0 - abs(uMode - 2.0)); // Horizon: horizontal sweep
    float w3 = max(0.0, 1.0 - abs(uMode - 3.0)); // Aura: orbital vortex
    float w4 = max(0.0, 1.0 - abs(uMode - 4.0)); // Aether: helical levitation

    x += sin(t * 1.6 + aSeed * 15.0) * 0.14;
    if (w2 > 0.01) {
      float hx = mix(-1.35, 1.35, fract(aSeed * 1.7 + uTime * 0.26));
      float hy = pos.y * 0.6 + sin(hx * 2.5 - t) * 0.14;
      x = mix(x, hx, w2);
      y = mix(y, hy, w2);
    }
    if (w3 > 0.01) {
      float angle = aSeed * 6.283 + uTime * (0.85 + aScale * 0.5);
      float radius = 0.25 + fract(aSeed * 3.1) * 0.65;
      x = mix(x, cos(angle) * radius * 1.35, w3);
      y = mix(y, sin(angle) * radius * 0.85, w3);
    }
    if (w4 > 0.01) {
      float hx = sin(y * 5.0 - t * 1.6 + aSeed * 6.28) * 0.42;
      x = mix(x, hx, w4);
    }

    // Radial burst impulse when user clicks a version card
    vec2 dir = normalize(vec2(x, y) + vec2(0.0001));
    x += dir.x * uBurst * 0.28 * (0.4 + aScale);
    y += dir.y * uBurst * 0.22 * (0.4 + aScale);

    vAlpha = sin(life * 3.14159) * (0.45 + 0.55 * aScale) + uBurst * 0.35;

    vec4 mvPosition = modelViewMatrix * vec4(x, y, pos.z, 1.0);
    gl_PointSize = (10.0 + aScale * 18.0 + uBurst * 10.0) * (1.0 / max(1.0, -mvPosition.z));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform vec3 uSparkColorA;
  uniform vec3 uSparkColorB;
  uniform float uLightMode;
  varying float vAlpha;
  varying float vSeed;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float glow = pow(1.0 - d * 2.0, 2.0);
    vec3 color = mix(uSparkColorA, uSparkColorB, fract(vSeed * 7.3));
    float alpha = clamp(glow * vAlpha * (uLightMode > 0.5 ? 0.72 : 0.92), 0.0, 1.0);
    gl_FragColor = vec4(color, alpha);
  }
`;

export function VersionFireCanvas({
  phaseKey,
  theme,
  burstNonce,
  particleCount = 220,
  layout = "full",
  className = "",
}: {
  phaseKey: FirePhaseKey;
  theme: AppTheme;
  burstNonce: number;
  particleCount?: number;
  layout?: "full" | "footer";
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const targetRef = useRef<{
    preset: PhaseVisualPreset;
    theme: AppTheme;
    burst: number;
    layout: "full" | "footer";
  }>({
    preset: FIRE_PRESETS[phaseKey] ?? FIRE_PRESETS.Ember,
    theme,
    burst: 0,
    layout,
  });

  useEffect(() => {
    targetRef.current.preset = FIRE_PRESETS[phaseKey] ?? FIRE_PRESETS.Ember;
    targetRef.current.theme = theme;
    targetRef.current.layout = layout;
  }, [phaseKey, theme, layout]);

  useEffect(() => {
    if (burstNonce > 0) {
      targetRef.current.burst = 1.0;
    }
  }, [burstNonce]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      const timer = window.setTimeout(() => setWebglFailed(true), 0);
      return () => window.clearTimeout(timer);
    }

    renderer.setClearColor(0x000000, 0);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 10);
    camera.position.z = 2.0;

    const initialPreset = targetRef.current.preset;
    const initialTone = getThemeTone(targetRef.current.theme);
    const initialIsLight = initialTone === "light";
    const initialPalette = initialIsLight ? initialPreset.light : initialPreset.dark;

    const initialIsFooter = targetRef.current.layout === "footer";
    const initialW = container.clientWidth || 800;
    const initialH = container.clientHeight || 300;

    const bgUniforms = {
      uTime: { value: 0 },
      uBurst: { value: 0 },
      uSpeed: { value: initialPreset.speed },
      uTurbulence: { value: initialPreset.turbulence },
      uSwirl: { value: initialPreset.swirl },
      uMode: { value: initialPreset.modeIndex },
      uLightMode: { value: initialIsLight ? 1 : 0 },
      uFooterMode: { value: initialIsFooter ? 1 : 0 },
      uResolution: { value: new THREE.Vector2(initialW, initialH) },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uBgColor: { value: new THREE.Color(initialPalette.bg) },
      uOuterColor: { value: new THREE.Color(initialPalette.outer) },
      uMidColor: { value: new THREE.Color(initialPalette.mid) },
      uCoreColor: { value: new THREE.Color(initialPalette.core) },
    };

    const bgGeometry = new THREE.PlaneGeometry(2, 2);
    const bgMaterial = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: bgUniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    const bgMesh = new THREE.Mesh(bgGeometry, bgMaterial);
    bgMesh.frustumCulled = false;
    scene.add(bgMesh);

    const safeParticleCount = Math.max(40, Math.min(320, Math.round(particleCount)));
    const positions = new Float32Array(safeParticleCount * 3);
    const seeds = new Float32Array(safeParticleCount);
    const scales = new Float32Array(safeParticleCount);
    for (let i = 0; i < safeParticleCount; i++) {
      // Deterministic pseudo-random distribution so particles are balanced on mount
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const s2 = Math.sin((i + 17) * 78.233) * 19341.123;
      const r2 = s2 - Math.floor(s2);
      const s3 = Math.sin((i + 53) * 39.425) * 28411.731;
      const r3 = s3 - Math.floor(s3);

      positions[i * 3] = (r1 - 0.5) * 2.5;
      positions[i * 3 + 1] = (r2 - 0.5) * 1.8;
      positions[i * 3 + 2] = (r3 - 0.5) * 0.4;
      seeds[i] = r1;
      scales[i] = 0.25 + r2 * 0.75;
    }

    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    particleGeometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    particleGeometry.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));

    const particleUniforms = {
      uTime: { value: 0 },
      uBurst: { value: 0 },
      uMode: { value: initialPreset.modeIndex },
      uSpeed: { value: initialPreset.speed },
      uFooterMode: { value: initialIsFooter ? 1 : 0 },
      uAspect: { value: initialW / Math.max(1, initialH) },
      uLightMode: { value: initialIsLight ? 1 : 0 },
      uSparkColorA: { value: new THREE.Color(initialPalette.sparkA) },
      uSparkColorB: { value: new THREE.Color(initialPalette.sparkB) },
    };

    const particleMaterial = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      uniforms: particleUniforms,
      transparent: true,
      depthWrite: false,
      blending: initialIsLight ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    const pointerTarget = new THREE.Vector2(0, 0);
    const onPointerMove = (event: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
      pointerTarget.set(nx, ny);
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const resize = () => {
      if (!renderer) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      bgUniforms.uResolution.value.set(w, h);
      particleUniforms.uAspect.value = w / h;
    };
    resize();

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    const tmpBg = new THREE.Color();
    const tmpOuter = new THREE.Color();
    const tmpMid = new THREE.Color();
    const tmpCore = new THREE.Color();
    const tmpSparkA = new THREE.Color();
    const tmpSparkB = new THREE.Color();

    let rafId = 0;
    let lastTime = performance.now();

    const animate = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const state = targetRef.current;
      const isLight = getThemeTone(state.theme) === "light";
      const palette = isLight ? state.preset.light : state.preset.dark;

      const desiredBlending = isLight ? THREE.NormalBlending : THREE.AdditiveBlending;
      if (particleMaterial.blending !== desiredBlending) {
        particleMaterial.blending = desiredBlending;
        particleMaterial.needsUpdate = true;
      }

      // Decay burst smoothly
      state.burst = Math.max(0, state.burst - dt * 0.9);
      const lerpAlpha = 1 - Math.exp(-dt * 4.5);

      bgUniforms.uTime.value += dt;
      particleUniforms.uTime.value = bgUniforms.uTime.value;

      bgUniforms.uBurst.value = THREE.MathUtils.lerp(bgUniforms.uBurst.value, state.burst, 0.25);
      particleUniforms.uBurst.value = bgUniforms.uBurst.value;

      bgUniforms.uSpeed.value = THREE.MathUtils.lerp(bgUniforms.uSpeed.value, state.preset.speed, lerpAlpha);
      particleUniforms.uSpeed.value = bgUniforms.uSpeed.value;

      bgUniforms.uTurbulence.value = THREE.MathUtils.lerp(
        bgUniforms.uTurbulence.value,
        state.preset.turbulence,
        lerpAlpha,
      );
      bgUniforms.uSwirl.value = THREE.MathUtils.lerp(bgUniforms.uSwirl.value, state.preset.swirl, lerpAlpha);
      bgUniforms.uMode.value = THREE.MathUtils.lerp(bgUniforms.uMode.value, state.preset.modeIndex, lerpAlpha * 1.35);
      particleUniforms.uMode.value = bgUniforms.uMode.value;

      const lightGoal = isLight ? 1 : 0;
      bgUniforms.uLightMode.value = THREE.MathUtils.lerp(bgUniforms.uLightMode.value, lightGoal, lerpAlpha);
      particleUniforms.uLightMode.value = bgUniforms.uLightMode.value;

      const footerGoal = state.layout === "footer" ? 1 : 0;
      bgUniforms.uFooterMode.value = footerGoal;
      particleUniforms.uFooterMode.value = footerGoal;

      bgUniforms.uPointer.value.lerp(pointerTarget, lerpAlpha);

      tmpBg.set(palette.bg);
      tmpOuter.set(palette.outer);
      tmpMid.set(palette.mid);
      tmpCore.set(palette.core);
      tmpSparkA.set(palette.sparkA);
      tmpSparkB.set(palette.sparkB);

      bgUniforms.uBgColor.value.lerp(tmpBg, lerpAlpha);
      bgUniforms.uOuterColor.value.lerp(tmpOuter, lerpAlpha);
      bgUniforms.uMidColor.value.lerp(tmpMid, lerpAlpha);
      bgUniforms.uCoreColor.value.lerp(tmpCore, lerpAlpha);
      particleUniforms.uSparkColorA.value.lerp(tmpSparkA, lerpAlpha);
      particleUniforms.uSparkColorB.value.lerp(tmpSparkB, lerpAlpha);

      renderer?.render(scene, camera);
      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      resizeObserver.disconnect();
      bgGeometry.dispose();
      bgMaterial.dispose();
      particleGeometry.dispose();
      particleMaterial.dispose();
      renderer?.dispose();
      if (renderer?.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [particleCount]);

  const fallbackPalette =
    (FIRE_PRESETS[phaseKey] ?? FIRE_PRESETS.Ember)[getThemeTone(theme)];
  const hasPositionClass = /\b(fixed|absolute|sticky|relative|static)\b/.test(className);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`pointer-events-none ${hasPositionClass ? "" : "relative"} overflow-hidden ${className}`}
      style={
        webglFailed
          ? {
              background:
                layout === "footer"
                  ? `linear-gradient(to top, ${fallbackPalette.mid}55, ${fallbackPalette.outer}28 45%, transparent 100%)`
                  : `radial-gradient(circle at 50% 80%, ${fallbackPalette.mid}55, ${fallbackPalette.outer}28 45%, ${fallbackPalette.bg} 100%)`,
            }
          : undefined
      }
    />
  );
}
