"use client";
import { useState, type ReactNode } from "react";
import { ADMIN_THEME_COOKIE, parseAdminTheme, type AdminTheme } from "@/lib/admin-theme";

const ICONS: Record<AdminTheme, ReactNode> = {
  light: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  dark: <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />,
  auto: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
};

/**
 * Light / Dark / Auto for the admin area. Writes the cookie (read by the root layout on the next server render)
 * and updates <html data-admin-theme> right away; the CSS only applies it together with data-design="admin".
 */
export function ThemeSwitch({
  initial,
  labels,
}: {
  initial: AdminTheme;
  labels: { group: string; light: string; dark: string; auto: string; autoHint: string };
}) {
  const [theme, setTheme] = useState<AdminTheme>(() =>
    // Remounted after a visit to the stage: the layout's `initial` may be older than the choice already on <html>.
    typeof document === "undefined" ? initial : parseAdminTheme(document.documentElement.dataset.adminTheme),
  );
  const choose = (next: AdminTheme) => {
    setTheme(next);
    document.documentElement.dataset.adminTheme = next;
    document.cookie = `${ADMIN_THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  };
  return (
    <div role="group" aria-label={labels.group} className="theme-switch">
      {(["light", "dark", "auto"] as const).map((v) => (
        <button key={v} type="button" aria-pressed={theme === v} title={v === "auto" ? labels.autoHint : undefined} onClick={() => choose(v)}>
          <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {ICONS[v]}
          </svg>
          {labels[v]}
        </button>
      ))}
    </div>
  );
}
