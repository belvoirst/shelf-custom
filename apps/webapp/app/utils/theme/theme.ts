/**
 * Light / dark / system theme.
 *
 * The chosen theme is kept in localStorage and applied as
 * `<html data-theme="light|dark">`. `THEME_INIT_SCRIPT` runs inline in the
 * document head, before first paint, so pages never flash the wrong theme.
 */

export type ThemeChoice = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "theme";

/** Inline script for <head>: applies the saved (or system) theme before paint. */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}")||"system";var d=t==="dark"||(t==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.setAttribute("data-theme",d?"dark":"light");}catch(e){document.documentElement.setAttribute("data-theme","light");}})();`;

/** The saved choice, or "system" when none is saved (browser only). */
export function getThemeChoice(): ThemeChoice {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

/** Light or dark for a choice, resolving "system" from the OS setting. */
export function resolveTheme(choice: ThemeChoice): "light" | "dark" {
  if (choice !== "system") return choice;
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

/** Saves a choice and applies it to the page at once. */
export function setThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === "system") {
      window.localStorage.removeItem(THEME_STORAGE_KEY);
    } else {
      window.localStorage.setItem(THEME_STORAGE_KEY, choice);
    }
  } catch {
    // Storage blocked: the choice still applies to this page.
  }
  document.documentElement.setAttribute("data-theme", resolveTheme(choice));
}
