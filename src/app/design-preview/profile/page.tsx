/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import Link from "next/link";
import { getDictionary } from "@/lib/i18n/server";
import { Button, Card, CardTitle, PageHeader } from "@/components/ui";
import { ProfileForm } from "@/app/me/profile/profile-form";
import { fakeProfile } from "../_data";

export default async function ProfilePreview() {
  const { t } = await getDictionary();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.profile.title}>
        <Link href="/design-preview/public-profile" className="text-sm text-accent hover:underline">
          {t.profile.viewPublic}
        </Link>
      </PageHeader>
      <ProfileForm
        t={t}
        initial={{
          display_name: fakeProfile.display_name,
          discord_nickname: fakeProfile.discord_nickname ?? "",
          twitch_nickname: "",
          avatar_url: "",
          contact_information: "t.me/lisova",
          contact_is_public: true,
        }}
      />
      <Card className="mt-10 space-y-3 border-danger/30">
        <CardTitle>{t.profile.deleteTitle}</CardTitle>
        <p className="text-sm text-muted">{t.profile.deleteBody}</p>
        <Button variant="danger">{t.profile.deleteRequest}</Button>
      </Card>
    </div>
  );
}
