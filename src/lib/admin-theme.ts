/** Admin colour theme: chosen with the switch in the admin tab row, remembered in a cookie so the server renders
 * <html data-admin-theme> with the right value (no flash). "auto" follows the system preference. */
export const ADMIN_THEME_COOKIE = "admin-theme";
export const ADMIN_THEMES = ["light", "dark", "auto"] as const;
export type AdminTheme = (typeof ADMIN_THEMES)[number];

export function parseAdminTheme(value: string | undefined | null): AdminTheme {
  return value === "light" || value === "dark" ? value : "auto";
}

/** Labels for the theme switch, from the adminNav dictionary section. */
export function adminThemeLabels(n: { theme: string; themeLight: string; themeDark: string; themeAuto: string; themeAutoHint: string }) {
  return { group: n.theme, light: n.themeLight, dark: n.themeDark, auto: n.themeAuto, autoHint: n.themeAutoHint };
}
