import Link from "next/link";
import { getDictionary } from "@/lib/i18n/server";
import { getCurrentUser } from "@/lib/data/session";
import { getActiveEventName } from "@/lib/data/events";
import { signOut } from "@/lib/auth/actions";
import { Avatar, ButtonLink, cn } from "@/components/ui";
import { LocaleSwitcher } from "./locale-switcher";
import { CurrentLink, MobileNav, NavLinks } from "./mobile-nav";

export async function SiteHeader() {
  const [{ locale, t }, current, eventName] = await Promise.all([getDictionary(), getCurrentUser(), getActiveEventName()]);
  const brandName = eventName ?? t.meta.title;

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
  // An admin has 6 links + profile + log out: at 1024–1279px that row has no room for the full event name,
  // so their links move into the menu button until 1280px instead of cutting the name.
  const wide = links.length > 4;

  return (
    <header className={cn("site-header sticky top-0 z-40 border-b border-border/70 bg-bg/85 backdrop-blur-md", wide && "is-wide")}>
      <div className="mx-auto flex h-16 max-w-[var(--content-width)] items-center gap-2 px-4 sm:gap-4 sm:px-6">
        <Link href="/" title={brandName} className="brand flex min-w-0 items-center gap-2">
          <span aria-hidden className="brand-mark inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-inverse">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <rect x="9" y="2.5" width="6" height="11" rx="3" fill="currentColor" stroke="none" />
              <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
            </svg>
          </span>
          <span className="brand-name display-type min-w-0 text-base sm:text-lg">{brandName}</span>
        </Link>

        <nav aria-label={t.nav.main} className={cn("ml-2 hidden shrink-0 items-center gap-1.5", wide ? "xl:flex" : "lg:flex")}>
          <NavLinks links={links} />
        </nav>

        <span aria-hidden className="titlebar-grip e-only" />
        <div className="header-tray ml-auto flex shrink-0 items-center gap-2">
          <LocaleSwitcher locale={locale} label={t.nav.language} />
          {current ? (
            <div className={cn("hidden items-center gap-2", wide ? "xl:flex" : "lg:flex")}>
              <CurrentLink
                href="/me/profile"
                title={current.profile.display_name}
                className="hdr-key flex min-h-10 items-center gap-2 rounded-md py-1 pl-1.5 pr-3 text-sm font-medium"
              >
                <Avatar url={current.profile.avatar_url} name={current.profile.display_name} size={28} />
                <span className="hdr-key-name max-w-32 truncate">{current.profile.display_name}</span>
              </CurrentLink>
              <form action={signOut}>
                <button type="submit" className="hdr-key flex min-h-10 items-center rounded-md px-3 text-sm font-medium">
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
            desktopFrom={wide ? "xl" : "lg"}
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
