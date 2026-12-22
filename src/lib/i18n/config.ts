export const LOCALES = ["en", "uk"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "locale";
/** Dates rendered on the server (Vercel runs in UTC) use the organizers' zone; see also LocalTime. */
export const SITE_TIME_ZONE = "Europe/Kyiv";
/** BCP 47 tag for Intl formatters. */
export const intlLocale = (locale: Locale) => (locale === "uk" ? "uk-UA" : "en-GB");

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Replaces {name} placeholders: format("Hi {n}", { n: "Ann" }) */
export function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? `{${k}}`));
}
