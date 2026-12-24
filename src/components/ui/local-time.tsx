"use client";
import { useEffect, useState } from "react";
import { SITE_TIME_ZONE, intlLocale, type Locale } from "@/lib/i18n/config";
import { ghostOf } from "@/components/player/lcd";

/**
 * A date in the viewer's own time zone. The server can't know that zone (and runs in UTC on Vercel), so the first
 * render uses the organizers' zone and the browser corrects it after hydration.
 */
export function LocalTime({
  iso,
  locale,
  options,
  className,
  ghost,
}: {
  iso: string;
  locale: Locale;
  options: Intl.DateTimeFormatOptions;
  className?: string;
  /** LCD readouts: draw the unlit segments behind the digits. */
  ghost?: boolean;
}) {
  const [timeZone, setTimeZone] = useState(SITE_TIME_ZONE);
  useEffect(() => setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || SITE_TIME_ZONE), []);
  const text = new Intl.DateTimeFormat(intlLocale(locale), { ...options, timeZone }).format(new Date(iso));
  return (
    // Node and the browser may ship different ICU data (spaces, "р."), hence suppressHydrationWarning.
    <time dateTime={iso} className={className} data-ghost={ghost ? ghostOf(text) : undefined} suppressHydrationWarning>
      {text}
    </time>
  );
}
