import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getDictionary } from "@/lib/i18n/server";
import { getCurrentUser } from "@/lib/data/session";
import { safeNextPath } from "@/lib/domain/auth";
import { Card } from "@/components/ui";
import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.login.title };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const nextPath = safeNextPath(next);
  if (await getCurrentUser()) redirect(nextPath);
  const { t } = await getDictionary();

  return (
    <div className="mx-auto max-w-md pt-4 sm:pt-10">
      <Card glow className="space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">{t.login.title}</h1>
          <p className="text-sm text-muted">{t.login.subtitle}</p>
        </div>
        <LoginForm t={t.login} next={nextPath} linkFailed={error === "link"} />
      </Card>
    </div>
  );
}
