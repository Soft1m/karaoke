import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { getNotes } from "@/lib/data/notes";
import { getAdminCurrentEvent } from "@/lib/data/admin";
import { PageHeader } from "@/components/ui";
import { AdminApplicationForm, type AdminAppInitial } from "../admin-application-form";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const [{ id }, { t }] = await Promise.all([params, getDictionary()]);
  return { title: id === "new" ? t.adminApps.newTitle : t.adminApps.editTitle };
}

export default async function AdminApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ event?: string }>;
}) {
  const [{ id }, { event: eventParam }, { t }] = await Promise.all([params, searchParams, getDictionary()]);
  const x = t.adminApps;
  let initial: AdminAppInitial;

  if (id === "new") {
    const event = eventParam && UUID_RE.test(eventParam) ? { id: eventParam } : await getAdminCurrentEvent();
    if (!event) notFound();
    initial = {
      id: null,
      event_id: event.id,
      owner_user_id: null,
      owner_display_name: "",
      performance_type: "solo",
      song_title: "",
      artist: "",
      track_url: "",
      additional_notes: "",
      application_status: "approved",
      participants: [],
    };
  } else {
    if (!UUID_RE.test(id)) notFound();
    const supabase = await createClient();
    const { data: p } = await supabase
      .from("performances")
      .select("id, event_id, owner_user_id, owner_display_name, song_title, artist, track_url, performance_type, application_status, queue_status, performance_participants(user_id, display_name, created_at)")
      .eq("id", id)
      .maybeSingle();
    if (!p) notFound();
    initial = {
      id: p.id,
      event_id: p.event_id,
      owner_user_id: p.owner_user_id,
      owner_display_name: p.owner_display_name,
      performance_type: p.performance_type,
      song_title: p.song_title,
      artist: p.artist,
      track_url: p.track_url,
      additional_notes: (await getNotes([p.id])).get(p.id) ?? "",
      application_status: p.application_status,
      participants: [...p.performance_participants]
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map(({ user_id, display_name }) => ({ user_id, display_name })),
    };
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/admin/applications" className="text-sm text-muted hover:text-text">
        {x.back}
      </Link>
      <PageHeader title={initial.id ? x.editTitle : x.newTitle}>
        {initial.id && (
          <Link href={`/karaoke/${initial.id}`} className="text-sm text-accent hover:underline">
            {t.karaoke.open} →
          </Link>
        )}
      </PageHeader>
      <AdminApplicationForm initial={initial} t={t} />
    </div>
  );
}
