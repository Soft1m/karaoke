"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ComponentProps } from "react";

type NavLink = { href: string; label: string };

/** "/" matches only itself; other links also stay current on their sub-pages (e.g. /admin/queue → Admin). */
const isCurrent = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

/** A header link that marks itself as the current page (aria-current); used for links rendered by the server header. */
export function CurrentLink(props: ComponentProps<typeof Link> & { href: string }) {
  const pathname = usePathname();
  return <Link aria-current={isCurrent(pathname, props.href) ? "page" : undefined} {...props} />;
}

/**
 * Desktop header links as raised keys, with the current page marked (aria-current), so people and screen readers
 * know where they are. The look per design lives in directions.css (.hdr-key): pressed in + a lamp, not colour alone.
 */
export function NavLinks({ links }: { links: NavLink[] }) {
  const pathname = usePathname();
  return links.map((l) => (
    <Link
      key={l.href}
      href={l.href}
      aria-current={isCurrent(pathname, l.href) ? "page" : undefined}
      className="nav-link hdr-key whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium"
    >
      {l.label}
    </Link>
  ));
}

export function MobileNav({
  links,
  desktopFrom = "lg",
  menuLabel,
  account,
  signOutAction,
}: {
  links: NavLink[];
  /** From this width the header shows the links itself and the menu button goes away. */
  desktopFrom?: "lg" | "xl";
  menuLabel: string;
  account: { href: string; label: string; logoutLabel?: string };
  signOutAction: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const toggleRef = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [pathname]);
  // Escape closes the menu and puts focus back on the toggle.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className={desktopFrom === "xl" ? "xl:hidden" : "lg:hidden"}>
      <button
        ref={toggleRef}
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
          aria-label={menuLabel}
          className="mobile-menu absolute inset-x-0 top-16 border-b border-border bg-bg/95 px-4 pb-4 pt-2 backdrop-blur-md"
        >
          <ul className="flex flex-col">
            {[...links, { href: account.href, label: account.label }].map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  onClick={() => setOpen(false)} // also closes it when the link is the current page
                  className="flex min-h-12 items-center rounded-md px-3 text-base hover:bg-surface-2"
                  aria-current={isCurrent(pathname, l.href) ? "page" : undefined}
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
