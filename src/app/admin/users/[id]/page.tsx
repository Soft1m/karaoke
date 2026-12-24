import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/session";
import { SITE_TIME_ZONE, format, intlLocale } from "@/lib/i18n/config";
import { Avatar, Badge, Card, CardTitle } from "@/components/ui";
import { UserControls } from "./user-controls";

const appTone = { pending: "warning", approved: "success", rejected: "danger", cancelled: "neutral" } as const;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.adminUsers.title };
}

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { locale, t }, me] = await Promise.all([params, getDictionary(), getCurrentUser()]);
  if (!UUID_RE.test(id)) notFound();
  const u = t.adminUsers;
  const supabase = await createClient();
  const [{ data: profile }, { data: contact }, { data: apps }, { count: adminCount }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", id).maybeSingle(),
    supabase.from("profile_contacts").select("contact_information, is_public").eq("user_id", id).maybeSingle(),
    supabase
      .from("performances")
      .select("id, song_title, artist, application_status, events!performances_event_id_fkey(name)")
      .eq("owner_user_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin").eq("status", "active"),
  ]);
  if (!profile) notFound();

  const dateFmt = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "medium", timeZone: SITE_TIME_ZONE });
  const isLastAdmin = profile.role === "admin" && profile.status === "active" && (adminCount ?? 0) <= 1;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/admin/users" className="text-sm text-muted hover:text-text">
        ← {u.title}
      </Link>
      <Card className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
        <Avatar url={profile.avatar_url} name={profile.display_name} size={72} />
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-2xl font-bold">
            {profile.display_name} {profile.id === me?.id && <span className="text-base font-normal text-muted">({u.you})</span>}
          </h1>
          <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
            <Badge tone={profile.role === "admin" ? "accent" : "neutral"}>{profile.role === "admin" ? u.admin : u.user}</Badge>
            <Badge tone={profile.status === "active" ? "success" : "danger"}>{profile.status === "active" ? u.active : u.disabled}</Badge>
            {profile.deletion_requested_at && <Badge tone="warning">{u.deletionRequested}</Badge>}
          </div>
          <p className="text-sm text-muted">
            {u.joined}: {dateFmt.format(new Date(profile.created_at))}
            {contact?.contact_information && (
              <>
                {" · "}
                {t.profile.contact}: {contact.contact_information}
              </>
            )}
          </p>
          {profile.deletion_requested_at && (
            <p className="text-sm text-warning">
              {format(u.deletesOn, {
                date: dateFmt.format(new Date(new Date(profile.deletion_requested_at).getTime() + 7 * 86_400_000)),
              })}
            </p>
          )}
        </div>
      </Card>

      <UserControls profile={profile} isSelf={profile.id === me?.id} isLastAdmin={isLastAdmin} t={t} />

      <Card>
        <CardTitle>{u.applications}</CardTitle>
        {(apps?.length ?? 0) === 0 ? (
          <p className="mt-2 text-sm text-muted">{u.noApplications}</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {apps!.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/admin/applications/${a.id}`} className="min-w-0 hover:text-accent">
                  <p className="truncate font-medium">
                    {a.song_title} <span className="text-muted">— {a.artist}</span>
                  </p>
                  <p className="text-xs text-muted">{a.events?.name}</p>
                </Link>
                <Badge tone={appTone[a.application_status]} className="shrink-0">
                  {t.applicationStatus[a.application_status]}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
