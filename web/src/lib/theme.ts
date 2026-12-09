export type Theme = "dark" | "light";

export const THEME_STORAGE_KEY = "vitals-dashboard-theme";

function isTheme(value: unknown): value is Theme {
  return value === "dark" || value === "light";
}

/** The theme saved by the toggle, or null. Storage can be blocked (privacy mode), so never throw. */
export function readStoredTheme(): Theme | null {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isTheme(value) ? value : null;
  } catch {
    return null;
  }
}

export function storeTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage unavailable: the choice simply is not remembered.
  }
}

function systemPrefersLight(): boolean {
  try {
    return typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: light)").matches;
  } catch {
    return false;
  }
}

/** Saved choice first; otherwise follow the operating system; dark is the default. */
export function initialTheme(): Theme {
  return readStoredTheme() ?? (systemPrefersLight() ? "light" : "dark");
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}

/** The theme currently applied to the page (set in main.tsx before the first render). */
export function currentTheme(): Theme {
  const applied = document.documentElement.dataset.theme;
  return isTheme(applied) ? applied : initialTheme();
}
