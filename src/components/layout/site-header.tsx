import Link from "next/link";
import { getDictionary } from "@/lib/i18n/server";
import { getCurrentUser } from "@/lib/data/session";
import { signOut } from "@/lib/auth/actions";
import { Avatar, ButtonLink } from "@/components/ui";
import { LocaleSwitcher } from "./locale-switcher";
import { MobileNav } from "./mobile-nav";

export async function SiteHeader() {
  const [{ locale, t }, current] = await Promise.all([getDictionary(), getCurrentUser()]);

  const links = [
    { href: "/", label: t.nav.event },
    { href: "/queue", label: t.nav.queue },
    ...(current
      ? [
          { href: "/me/application", label: t.application.title },
          { href: "/me/votes", label: t.myVotes.nav },
        ]
      : []),
    ...(current?.isAdmin
      ? [
          { href: "/leaderboard", label: t.nav.leaderboard },
          { href: "/admin", label: t.nav.admin },
        ]
      : []),
  ];

  return (
    <header className="site-header sticky top-0 z-40 border-b border-border/70 bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[var(--content-width)] items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="brand flex shrink-0 items-center gap-2">
          <span aria-hidden className="brand-mark inline-flex size-8 items-center justify-center rounded-full bg-accent text-inverse">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <rect x="9" y="2.5" width="6" height="11" rx="3" fill="currentColor" stroke="none" />
              <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
            </svg>
          </span>
          <span className="brand-name display-type whitespace-nowrap text-base sm:text-lg">{t.meta.title}</span>
        </Link>

        <nav aria-label="Main" className="ml-4 hidden items-center gap-1 lg:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="nav-link rounded-md px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface-2 hover:text-text"
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <span aria-hidden className="titlebar-grip e-only" />
        <div className="header-tray ml-auto flex items-center gap-2">
          <LocaleSwitcher locale={locale} label={t.nav.language} />
          {current ? (
            <div className="hidden items-center gap-2 lg:flex">
              <Link
                href="/me/profile"
                className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-surface-2"
              >
                <Avatar url={current.profile.avatar_url} name={current.profile.display_name} size={28} />
                <span className="max-w-32 truncate">{current.profile.display_name}</span>
              </Link>
              <form action={signOut}>
                <button type="submit" className="rounded-md px-3 py-2 text-sm text-muted hover:text-text">
                  {t.nav.logout}
                </button>
              </form>
            </div>
          ) : (
            <div className="hidden lg:block">
              <ButtonLink href="/login" size="sm">
                {t.nav.login}
              </ButtonLink>
            </div>
          )}
          <MobileNav
            links={links}
            menuLabel={t.nav.menu}
            account={
              current
                ? { href: "/me/profile", label: t.nav.profile, logoutLabel: t.nav.logout }
                : { href: "/login", label: t.nav.login }
            }
            signOutAction={signOut}
          />
        </div>
      </div>
    </header>
  );
}
