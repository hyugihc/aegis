"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Compass, Flame, Layers, Lock, Moon, Shield, Sun, Sunrise } from "lucide-react";
import { usePortfolioContext } from "@/context/portfolio-context";
import {
  THEME_DEFINITIONS,
  getThemeDefinition,
  type AnyThemeId,
  type AppTheme,
} from "@/lib/themes";

export function renderThemeIcon(themeId: AnyThemeId, size = 15, className = "") {
  switch (themeId) {
    case "light":
      return <Sun size={size} className={className || "text-orange-400"} />;
    case "ember":
      return <Flame size={size} className={className || "text-orange-400"} />;
    case "dawn":
      return <Sunrise size={size} className={className || "text-amber-300"} />;
    case "horizon":
      return <Compass size={size} className={className || "text-cyan-400"} />;
    case "aura":
      return <Shield size={size} className={className || "text-emerald-400"} />;
    case "aether":
      return <Layers size={size} className={className || "text-purple-400"} />;
    case "dark":
    default:
      return <Moon size={size} className={className || "text-amber-300"} />;
  }
}

export function ThemeSwitcher({ size = "md" }: { size?: "sm" | "md" }) {
  const { theme, setTheme } = usePortfolioContext();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const activeDef = getThemeDefinition(theme);
  const unlockedThemes = THEME_DEFINITIONS.filter((item) => item.unlocked);
  const lockedThemes = THEME_DEFINITIONS.filter((item) => !item.unlocked);

  const buttonClass =
    size === "sm"
      ? "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-300 transition hover:border-amber-400/40 hover:text-white cursor-pointer"
      : "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-300 transition hover:border-amber-500/35 hover:text-white cursor-pointer";

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Tema aktif: ${activeDef.name} — klik untuk pilih tema`}
        title={`Tema aktif: ${activeDef.name} (${activeDef.subtitle})`}
        className={`${buttonClass} ${open ? "border-amber-400/50 bg-amber-400/10" : ""}`}
      >
        {renderThemeIcon(theme, size === "sm" ? 16 : 15)}
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Pilih Tema Aegis"
          className="aegis-theme-popover absolute right-0 top-full z-[70] mt-2 w-72 rounded-xl border p-2 shadow-2xl"
        >
          <div className="flex items-center justify-between px-2 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-400">
            <span>Pilih Tema Aegis</span>
            <span className="font-mono text-amber-300">{activeDef.name}</span>
          </div>

          <div className="mt-1 space-y-1">
            {unlockedThemes.map((item) => {
              const isSelected = theme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  onClick={() => {
                    setTheme(item.id as AppTheme);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition cursor-pointer ${
                    isSelected
                      ? "border-amber-400/50 bg-amber-400/12"
                      : "border-transparent hover:border-white/10 hover:bg-white/5"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/20 shadow-inner"
                    style={{
                      background: `radial-gradient(circle at 30% 30%, ${item.swatches[1]}, ${item.swatches[0]} 82%)`,
                    }}
                  >
                    {renderThemeIcon(item.id, 12)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <span className="truncate">{item.name}</span>
                      {item.badgeText ? (
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-mono uppercase text-amber-200">
                          {item.badgeText}
                        </span>
                      ) : null}
                    </span>
                    <span className="block truncate text-[11px] text-zinc-400">{item.subtitle}</span>
                  </span>
                  {isSelected ? <Check size={14} className="shrink-0 text-amber-300" /> : null}
                </button>
              );
            })}
          </div>

          <div className="mt-2 border-t border-white/10 px-2 pt-2 pb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-500">
            Versi Mendatang (Terkunci)
          </div>

          <div className="space-y-1">
            {lockedThemes.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled
                aria-disabled="true"
                title={`Belum tersedia — terbuka saat Aegis mencapai ${item.requiredVersion}`}
                className="flex w-full cursor-not-allowed items-center gap-2.5 rounded-lg border border-transparent px-2.5 py-1.5 text-left opacity-55"
              >
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/15"
                  style={{
                    background: `radial-gradient(circle at 30% 30%, ${item.swatches[1]}, ${item.swatches[0]} 82%)`,
                  }}
                >
                  {renderThemeIcon(item.id, 12)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-zinc-300">{item.name}</span>
                  <span className="block truncate text-[10px] text-zinc-500">{item.subtitle}</span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 rounded border border-white/10 bg-black/25 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
                  <Lock size={10} />
                  {item.requiredVersion}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
