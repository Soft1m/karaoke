import type { Metadata } from "next";
import Link from "next/link";
import { getDictionary } from "@/lib/i18n/server";
import { requireUser } from "@/lib/data/session";
import { createClient } from "@/lib/supabase/server";
import { isDefaultDisplayName, safeNextPath } from "@/lib/domain/auth";
import { SITE_TIME_ZONE, format } from "@/lib/i18n/config";
import { Button, Card, CardTitle, PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { ProfileForm } from "./profile-form";
import { cancelDeletion, requestDeletion } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.profile.title };
}

export default async function MyProfilePage({ searchParams }: { searchParams: Promise<{ welcome?: string; next?: string }> }) {
  const [{ welcome, next }, { locale, t }, current] = await Promise.all([searchParams, getDictionary(), requireUser()]);
  const supabase = await createClient();
  const { data: contact } = await supabase
    .from("profile_contacts")
    .select("contact_information, is_public")
    .eq("user_id", current.id)
    .maybeSingle();

  const p = current.profile;
  const showWelcome = welcome === "1" || isDefaultDisplayName(p.display_name);
  const deletionDate = p.deletion_requested_at
    ? new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", { dateStyle: "long", timeZone: SITE_TIME_ZONE }).format(
        new Date(p.deletion_requested_at),
      )
    : null;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.profile.title}>
        <Link href={`/u/${p.id}`} className="text-sm text-accent hover:underline">
          {t.profile.viewPublic} →
        </Link>
      </PageHeader>

      {showWelcome && (
        <Card glow className="mb-6">
          <CardTitle>{t.profile.welcomeTitle}</CardTitle>
          <p className="mt-1 text-sm text-muted">{t.profile.welcomeBody}</p>
        </Card>
      )}

      <ProfileForm
        t={t}
        continueHref={safeNextPath(next, "") || undefined}
        initial={{
          display_name: isDefaultDisplayName(p.display_name) && showWelcome ? "" : p.display_name,
          discord_nickname: p.discord_nickname ?? "",
          twitch_nickname: p.twitch_nickname ?? "",
          avatar_url: p.avatar_url ?? "",
          contact_information: contact?.contact_information ?? "",
          contact_is_public: contact?.is_public ?? false,
        }}
      />

      <Card className="mt-10 space-y-3 border-danger/30">
        <CardTitle>{t.profile.deleteTitle}</CardTitle>
        {deletionDate ? (
          <>
            <p className="text-sm text-warning">{format(t.profile.deleteRequested, { date: deletionDate })}</p>
            <form action={cancelDeletion}>
              <Button type="submit" variant="secondary">
                {t.profile.deleteCancel}
              </Button>
            </form>
          </>
        ) : (
          <>
            <p className="text-sm text-muted">{t.profile.deleteBody}</p>
            <form action={requestDeletion}>
              <ConfirmSubmit label={t.profile.deleteRequest} confirmLabel={t.profile.deleteConfirm} />
            </form>
          </>
        )}
      </Card>
    </div>
  );
}
