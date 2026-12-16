"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

type NavLink = { href: string; label: string };

export function MobileNav({
  links,
  menuLabel,
  account,
  signOutAction,
}: {
  links: NavLink[];
  menuLabel: string;
  account: { href: string; label: string; logoutLabel?: string };
  signOutAction: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mobile-menu"
        onClick={() => setOpen((o) => !o)}
        className="hw-icon-btn inline-flex size-11 items-center justify-center rounded-md border border-border text-text"
      >
        <span className="sr-only">{menuLabel}</span>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8">
          {open ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3 6h14M3 10h14M3 14h14" />}
        </svg>
      </button>
      {open && (
        <nav
          id="mobile-menu"
          aria-label="Mobile"
          className="mobile-menu absolute inset-x-0 top-16 border-b border-border bg-bg/95 px-4 pb-4 pt-2 backdrop-blur-md"
        >
          <ul className="flex flex-col">
            {[...links, { href: account.href, label: account.label }].map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  className="flex min-h-12 items-center rounded-md px-3 text-base hover:bg-surface-2"
                  aria-current={pathname === l.href ? "page" : undefined}
                >
                  {l.label}
                </Link>
              </li>
            ))}
            {account.logoutLabel && (
              <li>
                <form action={signOutAction}>
                  <button type="submit" className="flex min-h-12 w-full items-center rounded-md px-3 text-base text-muted">
                    {account.logoutLabel}
                  </button>
                </form>
              </li>
            )}
          </ul>
        </nav>
      )}
    </div>
  );
}
