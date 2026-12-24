"use client";
import { useTransition } from "react";
import { setLocale } from "@/lib/i18n/actions";
import type { Locale } from "@/lib/i18n/config";
import { cn } from "@/components/ui";

export function LocaleSwitcher({ locale, label }: { locale: Locale; label: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("hw-segment inline-flex rounded-md border border-border p-0.5 text-xs", pending && "opacity-60")}
    >
      {(["en", "uk"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={locale === l}
          disabled={pending}
          onClick={() => startTransition(() => setLocale(l))}
          className={cn(
            "min-h-8 min-w-9 rounded px-2 font-semibold uppercase transition-colors",
            locale === l ? "bg-accent/15 text-accent" : "text-muted hover:text-text",
          )}
        >
          {l === "uk" ? "UA" : "EN"}
        </button>
      ))}
    </div>
  );
}
