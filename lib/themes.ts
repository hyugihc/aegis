export type AppTheme = "dark" | "light" | "ember" | "dawn";

export type LockedThemeId = "horizon" | "aura" | "aether";

export type AnyThemeId = AppTheme | LockedThemeId;

export type FirePhaseKey = "Dawn" | "Ember" | "Horizon" | "Aura" | "Aether";

export type ThemeDefinition = {
  id: AnyThemeId;
  name: string;
  subtitle: string;
  fireTitle?: string;
  description: string;
  tone: "dark" | "light";
  firePhase?: FirePhaseKey;
  unlocked: boolean;
  requiredVersion: string;
  badgeText?: string;
  swatches: [string, string, string];
};

export const UNLOCKED_THEMES: AppTheme[] = ["dark", "light", "ember", "dawn"];

export const DEFAULT_THEME: AppTheme = "ember";

export const THEME_DEFINITIONS: ThemeDefinition[] = [
  {
    id: "dark",
    name: "Dark",
    subtitle: "Obsidian Carbon",
    description: "Mode gelap obsidian-karbon yang tenang dan tajam dengan aksen emas klasik tanpa efek api.",
    tone: "dark",
    unlocked: true,
    requiredVersion: "v1.0",
    swatches: ["#090b10", "#94a3b8", "#f59e0b"],
  },
  {
    id: "light",
    name: "Terang",
    subtitle: "Light Forge",
    description: "Mode terang hangat bernuansa gading dengan kontras tajam untuk siang hari.",
    tone: "light",
    unlocked: true,
    requiredVersion: "v1.0",
    swatches: ["#faf5ec", "#d97706", "#ea580c"],
  },
  {
    id: "ember",
    name: "Ember (Bara Api)",
    subtitle: "Molten Forge Inferno",
    fireTitle: "Molten Forge Inferno",
    description: "Nuansa tungku magma merah-mahoni gelap dengan aksen oranye-merah menyala dan bara api di footer.",
    tone: "dark",
    firePhase: "Ember",
    unlocked: true,
    requiredVersion: "v2.0",
    badgeText: "Aktif v2.x",
    swatches: ["#240706", "#ef4444", "#f97316"],
  },
  {
    id: "dawn",
    name: "Dawn (Fajar Pertama)",
    subtitle: "Twilight Indigo & Sunrise",
    fireTitle: "Solar Sunrise Flame",
    description: "Langit fajar nila-indigo dengan panel kaca ungu-malam dan pendaran emas-mawar matahari terbit di footer.",
    tone: "dark",
    firePhase: "Dawn",
    unlocked: true,
    requiredVersion: "v1.0",
    badgeText: "v1.0",
    swatches: ["#171538", "#fbbf24", "#f472b6"],
  },
  {
    id: "horizon",
    name: "Horizon",
    subtitle: "Cyan Plasma Aurora",
    fireTitle: "Cyan Plasma Aurora",
    description: "Gelombang api plasma sian melaju horizontal membelah cakrawala.",
    tone: "dark",
    firePhase: "Horizon",
    unlocked: false,
    requiredVersion: "v3.0",
    badgeText: "v3.0",
    swatches: ["#04090e", "#06b6d4", "#38bdf8"],
  },
  {
    id: "aura",
    name: "Aura",
    subtitle: "Emerald Shield Wildfire",
    fireTitle: "Emerald Shield Wildfire",
    description: "Pusaran api zamrud berputar membentuk perisai energi protektif.",
    tone: "dark",
    firePhase: "Aura",
    unlocked: false,
    requiredVersion: "v4.0",
    badgeText: "v4.0",
    swatches: ["#040b08", "#10b981", "#2dd4bf"],
  },
  {
    id: "aether",
    name: "Aether",
    subtitle: "Violet Astral Fire",
    fireTitle: "Violet Astral Fire",
    description: "Api astral ganda melayang dalam heliks ungu-magenta berenergi tinggi.",
    tone: "dark",
    firePhase: "Aether",
    unlocked: false,
    requiredVersion: "v5.0",
    badgeText: "v5.0",
    swatches: ["#080412", "#a855f7", "#e879f9"],
  },
];

const THEME_BY_ID = new Map<AnyThemeId, ThemeDefinition>(
  THEME_DEFINITIONS.map((def) => [def.id, def]),
);

export function isUnlockedTheme(value: unknown): value is AppTheme {
  return typeof value === "string" && (UNLOCKED_THEMES as string[]).includes(value);
}

export function getThemeTone(theme: AppTheme): "dark" | "light" {
  return theme === "light" ? "light" : "dark";
}

export function getThemeDefinition(theme: AppTheme): ThemeDefinition {
  return THEME_BY_ID.get(theme) ?? THEME_BY_ID.get(DEFAULT_THEME) ?? THEME_DEFINITIONS[0];
}

export function getThemeFirePhase(theme: AppTheme): FirePhaseKey | null {
  if (theme === "ember") return "Ember";
  if (theme === "dawn") return "Dawn";
  return null;
}
