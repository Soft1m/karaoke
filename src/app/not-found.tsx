import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/server";
import { ButtonLink, Card } from "@/components/ui";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.common.pageNotFound };
}

export default async function NotFound() {
  const { t } = await getDictionary();
  return (
    <Card className="mx-auto max-w-md space-y-4 text-center">
      {/* Plain accent ink: the brand gradient is "none" in the player and admin looks, which made the number invisible. */}
      <p className="display-type text-6xl text-accent">404</p>
      <h1 className="text-lg font-semibold">{t.common.pageNotFound}</h1>
      <ButtonLink href="/" variant="secondary">
        ← {t.common.goHome}
      </ButtonLink>
    </Card>
  );
}
