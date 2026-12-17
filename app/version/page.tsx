"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Compass,
  Flame,
  Layers,
  Shield,
  Sparkles,
  Sun,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import {
  appChangelog,
  appRelease,
  appRoadmap,
  codeNameThemes,
} from "@/components/aegis/constants";
import {
  VersionFireCanvas,
  type FirePhaseKey,
} from "@/components/aegis/version-fire-canvas";
import { AegisLogo } from "@/components/aegis/aegis-logo";
import { usePortfolioContext } from "@/context/portfolio-context";

const FIRE_ARCHETYPES: Record<
  FirePhaseKey,
  {
    fireTitle: string;
    fireDescription: string;
    ringClass: string;
  }
> = {
  Dawn: {
    fireTitle: "Solar Sunrise Flame",
    fireDescription: "Lidah api fajar emas hangat menjulang ke atas dengan percikan cahaya pagi.",
    ringClass: "ring-amber-400/60",
  },
  Ember: {
    fireTitle: "Molten Forge Inferno",
    fireDescription: "Bara api tempa intens bergejolak merah-oranye dengan percikan magma aktif.",
    ringClass: "ring-orange-500/70",
  },
  Horizon: {
    fireTitle: "Cyan Plasma Aurora",
    fireDescription: "Gelombang api plasma sian melaju horizontal membelah cakrawala.",
    ringClass: "ring-cyan-400/65",
  },
  Aura: {
    fireTitle: "Emerald Shield Wildfire",
    fireDescription: "Pusaran api zamrud berputar membentuk perisai energi protektif.",
    ringClass: "ring-emerald-400/65",
  },
  Aether: {
    fireTitle: "Violet Astral Fire",
    fireDescription: "Api astral ganda melayang dalam heliks ungu-magenta berenergi tinggi.",
    ringClass: "ring-purple-400/65",
  },
};

type FireStageMode = "hero" | "theater" | "ambient";

const FIRE_STAGE_OPTIONS: Array<{ id: FireStageMode; label: string; hint: string }> = [
  { id: "hero", label: "Hero", hint: "Api di dalam kartu hero utama" },
  { id: "theater", label: "Theater", hint: "Panggung widescreen khusus di atas fase" },
  { id: "ambient", label: "Ambient", hint: "Latar penuh di belakang seluruh halaman" },
];

export default function VersionPage() {
  const { user, theme } = usePortfolioContext();
  const initialPhase = (
    appRelease.codeName in FIRE_ARCHETYPES ? appRelease.codeName : "Ember"
  ) as FirePhaseKey;
  const [selectedPhase, setSelectedPhase] = useState<FirePhaseKey>(initialPhase);
  const [burstNonce, setBurstNonce] = useState(0);
  const [fireStageMode, setFireStageMode] = useState<FireStageMode>("hero");

  const currentRelease = appChangelog[0];
  const currentTheme = codeNameThemes[appRelease.codeName] || codeNameThemes.Ember;
  const selectedTheme = codeNameThemes[selectedPhase] || currentTheme;
  const selectedFire = FIRE_ARCHETYPES[selectedPhase] || FIRE_ARCHETYPES.Ember;
  const isLight = theme === "light";

  function activatePhaseFire(phaseKey: FirePhaseKey) {
    setSelectedPhase(phaseKey);
    setBurstNonce((prev) => prev + 1);
  }

  const getCodeIcon = (name: string, className = "h-4 w-4") => {
    switch (name) {
      case "Dawn":
        return <Sun className={className} />;
      case "Ember":
        return <Flame className={className} />;
      case "Horizon":
        return <Compass className={className} />;
      case "Aura":
        return <Shield className={className} />;
      case "Aether":
        return <Layers className={className} />;
      default:
        return <Sparkles className={className} />;
    }
  };

  return (
    <div className="relative">
      {/* Mode: Ambient — Full-viewport backdrop behind the entire Version page */}
      {fireStageMode === "ambient" ? (
        <>
          <VersionFireCanvas
            phaseKey={selectedPhase}
            theme={theme}
            burstNonce={burstNonce}
            layout="full"
            className="pointer-events-none fixed inset-0 z-0 h-full w-full"
          />
          <div
            aria-hidden="true"
            className={`pointer-events-none fixed inset-0 z-0 ${
              isLight ? "bg-[#fffaf2]/65" : "bg-black/48"
            }`}
          />
        </>
      ) : null}

      <div className="relative z-10 space-y-8">
        {/* Hero Banner (with embedded fire when fireStageMode === "hero") */}
        <section
          className={`relative overflow-hidden rounded-2xl border backdrop-blur-[2px] ${selectedTheme.border} ${
            isLight
              ? "bg-[#fff8ed]/72 shadow-[0_24px_60px_-36px_rgba(180,83,9,0.35)]"
              : "bg-black/38 shadow-[0_28px_80px_-32px_rgba(249,115,22,0.45)]"
          }`}
        >
          {fireStageMode === "hero" ? (
            <VersionFireCanvas
              phaseKey={selectedPhase}
              theme={theme}
              burstNonce={burstNonce}
              layout="full"
              particleCount={200}
              className="pointer-events-none absolute inset-0 z-0 h-full w-full"
            />
          ) : null}

          {/* Readability Veil adapted to Light / Dark */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 z-0 ${
              fireStageMode === "hero"
                ? isLight
                  ? "bg-gradient-to-r from-[#fffaf2]/82 via-[#fffaf2]/58 to-[#fffaf2]/78"
                  : "bg-gradient-to-r from-black/68 via-black/40 to-black/62"
                : isLight
                  ? "bg-gradient-to-r from-[#fffaf2]/88 via-[#fffaf2]/70 to-[#fffaf2]/88"
                  : "bg-gradient-to-r from-black/55 via-black/35 to-black/55"
            }`}
          />

        <div className="relative z-10 p-5 sm:p-7 lg:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href={user ? "/dashboard" : "/"}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium backdrop-blur-md transition hover:border-amber-400/50 ${
                isLight
                  ? "border-amber-900/20 bg-white/80 text-stone-700 hover:text-stone-900"
                  : "border-white/15 bg-black/30 text-zinc-200 hover:text-white"
              }`}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{user ? "Kembali ke Dashboard" : "Kembali ke Halaman Login"}</span>
            </Link>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Pilih posisi panggung api"
                className={`inline-flex items-center rounded-full border p-0.5 text-[11px] font-semibold backdrop-blur-md ${
                  isLight
                    ? "border-amber-900/20 bg-white/80 text-stone-700"
                    : "border-white/15 bg-black/40 text-zinc-300"
                }`}
              >
                {FIRE_STAGE_OPTIONS.map((option) => {
                  const active = fireStageMode === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setFireStageMode(option.id)}
                      title={option.hint}
                      aria-pressed={active}
                      className={`rounded-full px-2.5 py-0.5 transition cursor-pointer ${
                        active
                          ? isLight
                            ? "bg-amber-500 text-white shadow-sm"
                            : "bg-amber-400/25 text-amber-100 border border-amber-400/40"
                          : isLight
                            ? "text-stone-600 hover:text-stone-900"
                            : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold backdrop-blur-md ${selectedTheme.bgBadge} ${selectedTheme.textBadge}`}
              >
                {getCodeIcon(selectedPhase, "h-3.5 w-3.5")}
                <span>
                  {selectedPhase} • {selectedFire.fireTitle}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setBurstNonce((prev) => prev + 1)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold backdrop-blur-md transition cursor-pointer ${
                  isLight
                    ? "border-orange-500/45 bg-orange-500/15 text-orange-900 hover:border-orange-500/75 hover:bg-orange-500/25"
                    : "border-amber-400/40 bg-amber-500/20 text-amber-100 hover:border-amber-400/70 hover:bg-amber-500/30"
                }`}
              >
                <Flame className="h-3.5 w-3.5 text-orange-400" />
                <span>Nyalakan Api</span>
              </button>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <AegisLogo variant="horizontal" className="mb-3 h-10 sm:h-12" />
              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Version &amp; Roadmap
              </h1>
              <p className="mt-2 text-sm leading-6 text-zinc-300">
                Pusat evolusi sistem, pembaruan fitur, dan arah masa depan arsitektur portofolio Aegis.
              </p>
              <div
                className={`mt-4 inline-flex flex-wrap items-center gap-2 rounded-xl border px-3.5 py-2 text-xs backdrop-blur-md ${
                  isLight
                    ? "border-amber-900/15 bg-white/75 text-stone-700"
                    : "border-white/15 bg-black/30 text-zinc-200"
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${selectedTheme.dotColor} animate-pulse`} />
                <span className="font-semibold">{selectedFire.fireTitle}:</span>
                <span className={isLight ? "text-stone-600" : "text-zinc-300"}>{selectedFire.fireDescription}</span>
              </div>
            </div>

            {/* Current Active Release Card */}
            <div
              className={`rounded-2xl border ${currentTheme.border} bg-gradient-to-br ${currentTheme.gradient} ${
                isLight ? "bg-white/80" : "bg-black/40"
              } p-4 backdrop-blur-xl ${currentTheme.glow} lg:text-right min-w-[270px]`}
            >
              <div className="flex items-center justify-between lg:justify-end gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${currentTheme.bgBadge} ${currentTheme.textBadge}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${currentTheme.dotColor} animate-pulse`} />
                  Active Release
                </span>
                <span className="font-mono text-xs font-semibold text-zinc-200">
                  Build {appRelease.buildNumber}
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2 lg:justify-end">
                <span className="text-3xl font-black tracking-tight text-white">
                  v{appRelease.versionNumber}
                </span>
                <span className={`text-base font-bold ${currentTheme.textColor}`}>
                  {appRelease.codeName}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-xs text-zinc-300 lg:justify-end">
                <span>{currentTheme.tagline}</span>
                <span>•</span>
                <span>
                  {appRelease.month} {appRelease.year}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Mode: Theater — Dedicated widescreen elemental showcase stage */}
      {fireStageMode === "theater" ? (
        <section
          aria-label="Panggung Visual Api Fase"
          className={`relative h-56 overflow-hidden rounded-2xl border sm:h-72 ${selectedTheme.border} ${selectedTheme.glow}`}
        >
          <VersionFireCanvas
            phaseKey={selectedPhase}
            theme={theme}
            burstNonce={burstNonce}
            layout="full"
            particleCount={240}
            className="pointer-events-none absolute inset-0 z-0 h-full w-full"
          />
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 z-0 ${
              isLight
                ? "bg-gradient-to-t from-[#fffaf2]/80 via-transparent to-[#fffaf2]/35"
                : "bg-gradient-to-t from-black/75 via-transparent to-black/30"
            }`}
          />
          <div className="relative z-10 flex h-full flex-col justify-between p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold backdrop-blur-md ${selectedTheme.bgBadge} ${selectedTheme.textBadge}`}
              >
                {getCodeIcon(selectedPhase, "h-3.5 w-3.5")}
                <span>{selectedTheme.version} • {selectedPhase}</span>
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider backdrop-blur-md ${
                  isLight
                    ? "border-amber-900/15 bg-white/75 text-stone-700"
                    : "border-white/15 bg-black/45 text-zinc-200"
                }`}
              >
                {selectedTheme.statusLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className={`text-xs font-semibold uppercase tracking-wider ${selectedTheme.textSub}`}>
                  Elemental Stage
                </p>
                <h2 className="text-xl font-bold text-white sm:text-2xl">
                  {selectedFire.fireTitle}
                </h2>
                <p className="mt-1 max-w-xl text-xs text-zinc-300">
                  {selectedFire.fireDescription}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBurstNonce((prev) => prev + 1)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold backdrop-blur-md transition cursor-pointer ${
                  isLight
                    ? "border-orange-500/45 bg-orange-500/20 text-orange-950 hover:bg-orange-500/30"
                    : "border-amber-400/45 bg-amber-500/25 text-amber-100 hover:bg-amber-500/35"
                }`}
              >
                <Flame className="h-3.5 w-3.5 text-orange-400" />
                <span>Picu Ledakan Api</span>
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Interactive 5-Phase Codename Architecture Grid */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
          <span className="flex items-center gap-1.5 font-medium">
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            Klik salah satu fase versi di bawah untuk memicu animasi api Three.js sesuai temanya
          </span>
          <span className="font-mono text-[11px] text-zinc-500">
            Tema Aktif: {selectedPhase} ({selectedFire.fireTitle})
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {Object.values(codeNameThemes).map((phase) => {
            const phaseKey = phase.key as FirePhaseKey;
            const isCurrent = phase.status === "current";
            const isSelected = selectedPhase === phaseKey;
            const fireMeta = FIRE_ARCHETYPES[phaseKey] || FIRE_ARCHETYPES.Ember;

            return (
              <button
                key={phase.key}
                type="button"
                onClick={() => activatePhaseFire(phaseKey)}
                aria-pressed={isSelected}
                className={`group relative overflow-hidden rounded-xl border text-left ${
                  phase.border
                } ${phase.cardBg} p-4 transition duration-200 cursor-pointer hover:-translate-y-0.5 ${
                  phase.borderHover
                } ${
                  isSelected
                    ? `${phase.glow} ring-2 ${fireMeta.ringClass}`
                    : isCurrent
                      ? "ring-1 ring-inset ring-orange-500/35"
                      : ""
                }`}
              >
                {/* Glow Accent at Top */}
                <div
                  className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${phase.gradient}`}
                />

                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-bold font-mono ${phase.bgBadge} ${phase.textBadge}`}
                  >
                    {getCodeIcon(phase.name, "h-3 w-3")}
                    {phase.version}
                  </span>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider ${
                      isSelected || isCurrent ? phase.textColor : "text-zinc-500"
                    }`}
                  >
                    {isSelected ? "Api Aktif" : phase.statusLabel}
                  </span>
                </div>

                <h2 className="mt-3 text-lg font-bold text-white">{phase.name}</h2>
                <p className={`text-xs font-semibold ${phase.textSub}`}>
                  {phase.tagline}
                </p>
                <p className="mt-2.5 text-[11px] leading-relaxed text-zinc-400">
                  {phase.description}
                </p>

                <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5 text-[10px] font-semibold">
                  <span className={phase.textSub}>{fireMeta.fireTitle}</span>
                  <span className={`inline-flex items-center gap-1 ${phase.textColor}`}>
                    <Flame className={`h-3 w-3 ${isSelected ? "animate-pulse" : ""}`} />
                    {isSelected ? "Ignited" : "Preview"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Spotlight for Current Release */}
      {currentRelease ? (
        <Card
          className={`overflow-hidden border ${currentTheme.border} bg-gradient-to-br ${currentTheme.gradient}`}
        >
          <div className="border-b border-white/10 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-bold uppercase tracking-wider ${currentTheme.bgBadge} ${currentTheme.textBadge}`}
                >
                  <Flame className="h-3.5 w-3.5 text-orange-400" />
                  Rilis Terbaru
                </span>
                <span className="font-mono text-sm font-bold text-white">
                  v{currentRelease.versionNumber}
                </span>
                <span className="text-zinc-500">•</span>
                <span className="font-mono text-xs text-orange-300">
                  Build {currentRelease.buildNumber}
                </span>
                <span className="text-zinc-500">•</span>
                <span className="text-xs font-medium text-zinc-300">
                  Codename {currentRelease.codeName}
                </span>
              </div>
              <span className="text-xs text-zinc-400">{currentRelease.date}</span>
            </div>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {currentRelease.title}
            </h2>
          </div>
          <div className="grid gap-3 p-5 sm:p-6 md:grid-cols-2">
            {currentRelease.changes.map((change, idx) => (
              <div
                key={idx}
                className="flex items-start gap-3 rounded-lg border border-white/10 bg-black/30 p-4 text-xs leading-relaxed text-zinc-300 backdrop-blur-sm"
              >
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-orange-500/20 text-[10px] font-bold text-orange-300">
                  {idx + 1}
                </span>
                <span>{change}</span>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {/* Main Two Columns: Release History vs Upcoming Roadmap */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(20rem,0.8fr)]">
        {/* Release History (Changelog) */}
        <Card className="overflow-hidden border-white/10 bg-zinc-950/40">
          <div className="border-b border-white/10 px-5 py-4 sm:px-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-white">Release History</h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Catatan rilis fitur dan perbaikan build sebelumnya
                </p>
              </div>
              <span className="rounded border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-mono text-zinc-400">
                {appChangelog.length} Rilis
              </span>
            </div>
          </div>
          <div className="divide-y divide-white/5">
            {appChangelog.map((release) => {
              const releaseTheme =
                codeNameThemes[release.codeName] || codeNameThemes.Dawn;
              const isCurrent = release.version === appRelease.version;

              return (
                <section
                  key={release.version}
                  className={`p-5 sm:p-6 transition ${
                    isCurrent ? "bg-orange-500/[0.04]" : "hover:bg-white/[0.01]"
                  }`}
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-base font-bold text-white">
                          v{release.versionNumber}
                        </span>
                        <span className="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-mono font-medium text-zinc-300">
                          build {release.buildNumber}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${releaseTheme.bgBadge} ${releaseTheme.textBadge}`}
                        >
                          {getCodeIcon(release.codeName, "h-3 w-3")}
                          {release.codeName}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-zinc-400">{release.date}</p>
                    </div>
                    <span
                      className={`w-fit rounded-md px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${
                        isCurrent
                          ? "border border-orange-400/40 bg-orange-400/20 text-orange-200"
                          : "border border-white/10 bg-white/[0.04] text-zinc-400"
                      }`}
                    >
                      {release.badge}
                    </span>
                  </div>

                  <h3 className="mt-3 text-sm font-semibold text-zinc-200">
                    {release.title}
                  </h3>
                  <ul className="mt-3 space-y-2 text-xs leading-relaxed text-zinc-400">
                    {release.changes.map((change, cIdx) => (
                      <li key={cIdx} className="flex items-start gap-2.5">
                        <CheckCircle2
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${releaseTheme.textColor}`}
                        />
                        <span>{change}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </Card>

        {/* Upcoming Roadmap */}
        <Card className="h-fit overflow-hidden border-white/10 bg-zinc-950/40">
          <div className="border-b border-white/10 px-5 py-4 sm:px-6">
            <h2 className="text-base font-bold text-white">Upcoming Roadmap</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Arah evolusi arsitektur Aegis ke depan
            </p>
          </div>
          <div className="divide-y divide-white/5">
            {appRoadmap.map((item) => {
              const roadmapTheme =
                codeNameThemes[item.codeName] || codeNameThemes.Horizon;

              return (
                <section
                  key={item.version}
                  className="p-5 sm:p-6 space-y-3.5 transition hover:bg-white/[0.01]"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2.5 py-0.5 text-xs font-bold font-mono ${roadmapTheme.bgBadge} ${roadmapTheme.textBadge}`}
                      >
                        {getCodeIcon(item.codeName, "h-3.5 w-3.5")}
                        {item.version}
                      </span>
                      <h3 className="text-base font-bold text-white">
                        {item.codeName}
                      </h3>
                    </div>
                    <span
                      className={`text-[11px] font-semibold ${roadmapTheme.textSub}`}
                    >
                      {item.tagline}
                    </span>
                  </div>

                  <p className="text-xs font-medium text-zinc-300">
                    {item.theme}
                  </p>

                  <ul className="space-y-2 text-xs leading-relaxed text-zinc-400">
                    {item.features.map((feature, fIdx) => (
                      <li
                        key={fIdx}
                        className={`flex items-start gap-2.5 rounded-lg border ${roadmapTheme.border} ${roadmapTheme.cardBg} p-2.5`}
                      >
                        <span
                          className={`font-mono font-bold ${roadmapTheme.textColor}`}
                        >
                          ›
                        </span>
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </Card>
      </div>
      </div>
    </div>
  );
}
