import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { getDictionary } from "@/lib/i18n/server";
import { getSiteTitle } from "@/lib/data/events";
import { DesignSync } from "@/components/layout/design-sync";
import { SiteHeader } from "@/components/layout/site-header";
import { ADMIN_THEME_COOKIE, parseAdminTheme } from "@/lib/admin-theme";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const [{ t }, siteTitle] = await Promise.all([getDictionary(), getSiteTitle()]);
  // The tab shows the current event's name (same cached lookup as the header brand), else the i18n title.
  return {
    title: { default: siteTitle, template: `%s · ${siteTitle}` },
    description: t.meta.description,
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { locale, t } = await getDictionary();
  const plain = (await headers()).get("x-plain-ui") === "1";
  // Admin light/dark/auto; only takes effect with data-design="admin" (tokens.css), harmless on public pages.
  const adminTheme = parseAdminTheme((await cookies()).get(ADMIN_THEME_COOKIE)?.value);
  return (
    <html lang={locale} data-design={plain ? "admin" : "F"} data-admin-theme={adminTheme} className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-dvh antialiased">
        <DesignSync />
        {/* WCAG 2.4.1: keyboard users can jump past the header; invisible until focused */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[200] focus:rounded-md focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-inverse"
        >
          {t.nav.skipToContent}
        </a>
        <SiteHeader />
        <main id="main" tabIndex={-1} className="mx-auto w-full outline-none max-w-[var(--content-width)] px-4 py-8 sm:px-6 sm:py-10">{children}</main>
        <footer className="site-footer mx-auto max-w-[var(--content-width)] px-4 pb-10 pt-6 text-center text-sm text-balance text-muted sm:px-6">
          {t.footer.note}
        </footer>
      </body>
    </html>
  );
}
