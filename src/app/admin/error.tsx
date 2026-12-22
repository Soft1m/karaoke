"use client";
import { startTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button, Card } from "@/components/ui";

const TEXT = {
  en: { title: "Couldn't load the data", hint: "Check your connection and try again.", retry: "Try again" },
  uk: { title: "Не вдалося завантажити дані", hint: "Перевірте з'єднання і спробуйте ще раз.", retry: "Спробувати ще раз" },
};

/**
 * Error screen inside the admin layout, so the tabs stay usable. The dictionary is server-side, so the few strings
 * live here and follow <html lang>. The data is read on the server, so "try again" has to refetch it (router.refresh) and not only re-render.
 */
export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  const t = TEXT[typeof document !== "undefined" && document.documentElement.lang === "uk" ? "uk" : "en"];
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <Card role="alert" className="mx-auto max-w-md space-y-4 text-center">
      <h1 className="display-type text-xl text-balance">{t.title}</h1>
      <p className="text-sm text-muted">{t.hint}</p>
      {error.digest && <p className="break-all font-mono text-sm text-muted">{error.digest}</p>}
      <Button
        onClick={() =>
          startTransition(() => {
            router.refresh();
            reset();
          })
        }
      >
        {t.retry}
      </Button>
    </Card>
  );
}
