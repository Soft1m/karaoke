"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui";
import type { AdminTheme } from "@/lib/admin-theme";
import { ThemeSwitch } from "./theme-switch";

export type AdminNavLink = {
  href: string;
  label: string;
  /** Number shown on the tab (e.g. pending applications); `label` is the full text for screen readers. */
  badge?: { n: number; label: string };
};

export function AdminNav({
  links,
  theme,
  themeLabels,
}: {
  links: AdminNavLink[];
  theme: AdminTheme;
  themeLabels: { group: string; light: string; dark: string; auto: string; autoHint: string };
}) {
  const pathname = usePathname();
  // The live stage keeps the player look, so the admin theme switch does not apply there.
  const onStage = pathname === "/admin/stage" || pathname.startsWith("/admin/stage/");
  return (
    <div className="admin-bar flex flex-wrap items-center gap-x-4 gap-y-2">
      <nav aria-label="Admin" className="admin-nav -mx-1 flex min-w-0 flex-auto gap-1 overflow-x-auto border-b border-border pb-px">
        {links.map((l) => {
          const active = l.href === "/admin" ? pathname === "/admin" : pathname.startsWith(l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex items-center whitespace-nowrap border-b-2 px-3 py-2.5 text-sm transition-colors",
                active ? "border-accent text-accent" : "border-transparent text-muted hover:text-text",
              )}
            >
              {l.label}
              {l.badge && (
                <>
                  <span
                    aria-hidden
                    className="nav-badge ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-warning px-1.5 text-xs font-semibold tabular-nums text-inverse [text-shadow:none]"
                  >
                    {l.badge.n}
                  </span>
                  <span className="sr-only">, {l.badge.label}</span>
                </>
              )}
            </Link>
          );
        })}
      </nav>
      {!onStage && (
        <div className="ml-auto">
          <ThemeSwitch initial={theme} labels={themeLabels} />
        </div>
      )}
    </div>
  );
}
