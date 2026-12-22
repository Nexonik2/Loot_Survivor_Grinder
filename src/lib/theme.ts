export type SiteTheme = "default" | "christmas";

export interface SiteThemeOption {
  id: SiteTheme;
  label: string;
  description: string;
}

export const SITE_THEMES: SiteThemeOption[] = [
  {
    id: "default",
    label: "Default",
    description: "Classic dark terminal styling",
  },
  {
    id: "christmas",
    label: "Christmas / Winter",
    description: "Header string lights & festive Surtr",
  },
];

// Single switch to turn the seasonal default on or off after the holidays.
export const DEFAULT_SITE_THEME: SiteTheme = "christmas";

const THEME_STORAGE_KEY = "ls-grinder:theme";

function isSiteTheme(value: string | null): value is SiteTheme {
  return SITE_THEMES.some((t) => t.id === value);
}

export function loadSiteTheme(): SiteTheme {
  if (typeof window === "undefined") return DEFAULT_SITE_THEME;
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isSiteTheme(saved)) return saved;
  } catch {
    // Ignore storage access errors (private browsing, restricted frames).
  }
  return DEFAULT_SITE_THEME;
}

export function saveSiteTheme(theme: SiteTheme): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage access errors.
  }
}
