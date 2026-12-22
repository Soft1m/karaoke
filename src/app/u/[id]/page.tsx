import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { Avatar, Card, CardTitle } from "@/components/ui";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cached per request: the page title and the page itself both need it. */
const loadProfile = cache(async (id: string) => {
  if (!UUID_RE.test(id)) return null;
  const supabase = await createClient();
  // Only public columns are selected; contact rows are filtered by RLS (is_public).
  const [{ data: profile }, { data: contact }, { data: history }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, discord_nickname, twitch_nickname, avatar_url, created_at")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("profile_contacts").select("contact_information").eq("user_id", id).maybeSingle(),
    supabase
      .from("performances")
      .select("id, song_title, artist, performance_type, events!performances_event_id_fkey(name, starts_at)")
      .eq("owner_user_id", id)
      .eq("application_status", "approved")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  return profile ? { profile, contact, history: history ?? [] } : null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const [data, { t }] = await Promise.all([params.then((p) => loadProfile(p.id)), getDictionary()]);
  return { title: data?.profile.display_name ?? t.publicProfile.notFound };
}

export default async function PublicProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { t }] = await Promise.all([params, getDictionary()]);
  const data = await loadProfile(id);
  if (!data) notFound();
  const { profile, contact, history } = data;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
        <Avatar url={profile.avatar_url} name={profile.display_name} size={88} />
        <div className="min-w-0 space-y-1">
          <h1 className="break-words text-2xl font-bold">{profile.display_name}</h1>
          <dl className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-muted sm:justify-start">
            {profile.discord_nickname && (
              <div>
                <dt className="inline">Discord: </dt>
                <dd className="inline text-text">{profile.discord_nickname}</dd>
              </div>
            )}
            {profile.twitch_nickname && (
              <div>
                <dt className="inline">Twitch: </dt>
                <dd className="inline text-text">{profile.twitch_nickname}</dd>
              </div>
            )}
            {contact?.contact_information && (
              <div>
                <dt className="inline">{t.publicProfile.contact}: </dt>
                <dd className="inline text-text">{contact.contact_information}</dd>
              </div>
            )}
          </dl>
        </div>
      </Card>

      <Card>
        <CardTitle>{t.publicProfile.history}</CardTitle>
        {history.length === 0 ? (
          <p className="mt-2 text-sm text-muted">{t.publicProfile.historyEmpty}</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {history.map((h) => (
              <li key={h.id} className="py-3">
                <p className="font-medium">
                  {h.song_title} <span className="text-muted">— {h.artist}</span>
                </p>
                {h.events && <p className="text-sm text-muted">{h.events.name}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
