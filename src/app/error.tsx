"use client";
import { startTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink, Card } from "@/components/ui";

const TEXT = {
  en: { title: "Something went wrong", hint: "Try again in a moment.", retry: "Try again", home: "Back to the event page" },
  uk: { title: "Щось пішло не так", hint: "Спробуйте ще раз за мить.", retry: "Спробувати ще раз", home: "На сторінку події" },
};

/**
 * Last-resort error screen (a server/data call threw). The dictionary is server-side, so the few strings live here
 * and follow <html lang>. The details stay in the console; `digest` lets the owner find the server log on Vercel.
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  const t = TEXT[typeof document !== "undefined" && document.documentElement.lang === "uk" ? "uk" : "en"];
  useEffect(() => {
    console.error(error);
  }, [error]);
  // reset() alone re-renders the failed server output; refresh() asks the server again.
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  return (
    <Card role="alert" className="mx-auto max-w-md space-y-4 text-center">
      <h1 className="display-type text-xl text-balance">{t.title}</h1>
      <p className="text-sm text-muted">{t.hint}</p>
      {error.digest && <p className="break-all font-mono text-sm text-muted">{error.digest}</p>}
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={retry}>{t.retry}</Button>
        <ButtonLink href="/" variant="secondary">
          {t.home}
        </ButtonLink>
      </div>
    </Card>
  );
}
