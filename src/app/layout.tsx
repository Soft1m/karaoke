import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { getDictionary } from "@/lib/i18n/server";
import { SiteHeader } from "@/components/layout/site-header";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return {
    title: { default: t.meta.title, template: `%s · ${t.meta.title}` },
    description: t.meta.description,
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { locale, t } = await getDictionary();
  return (
    <html lang={locale} data-design="F" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-dvh antialiased">
        <SiteHeader />
        <main className="mx-auto w-full max-w-[var(--content-width)] px-4 py-8 sm:px-6 sm:py-10">{children}</main>
        <footer className="site-footer mx-auto max-w-[var(--content-width)] px-4 pb-10 pt-6 text-sm text-muted sm:px-6">
          {t.footer.note}
        </footer>
      </body>
    </html>
  );
}
