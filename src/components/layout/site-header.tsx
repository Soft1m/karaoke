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
    <header className="sticky top-0 z-40 border-b border-border/70 bg-bg/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[var(--content-width)] items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-bold tracking-tight">
          <span aria-hidden className="inline-block size-7 rounded-md bg-[image:var(--gradient-brand)] glow" />
          <span className="text-gradient text-lg">Karaoke Night</span>
        </Link>

        <nav aria-label="Main" className="ml-4 hidden items-center gap-1 lg:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-md px-3 py-2 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-text"
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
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
            <ButtonLink href="/login" size="sm" className="hidden lg:inline-flex">
              {t.nav.login}
            </ButtonLink>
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
