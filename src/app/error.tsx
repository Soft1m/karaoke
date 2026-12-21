"use client";
import { useEffect } from "react";
import { Button, ButtonLink, Card } from "@/components/ui";

/**
 * Last-resort error screen (a server/data call threw). Bilingual because the dictionary is server-side.
 * The details stay in the console; `digest` lets the owner find the matching server log on Vercel.
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <Card role="alert" className="mx-auto max-w-md space-y-4 text-center">
      <h1 className="display-type text-xl text-balance">Something went wrong · Щось пішло не так</h1>
      <p className="text-sm text-muted">Try again in a moment. · Спробуйте ще раз за мить.</p>
      {error.digest && <p className="break-all font-mono text-sm text-muted">{error.digest}</p>}
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={reset}>Try again · Спробувати ще раз</Button>
        <ButtonLink href="/" variant="secondary">
          Home · На головну
        </ButtonLink>
      </div>
    </Card>
  );
}
