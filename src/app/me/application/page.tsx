import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/server";
import { requireUser } from "@/lib/data/session";
import { getActiveEvent } from "@/lib/data/events";
import { getQueue } from "@/lib/data/queue";
import { createClient } from "@/lib/supabase/server";
import { getNotes } from "@/lib/data/notes";
import { isRegistrationOpen } from "@/lib/domain/event";
import { format } from "@/lib/i18n/config";
import { Badge, ButtonLink, Card, PageHeader } from "@/components/ui";
import { RealtimeRefresh } from "@/components/features/realtime-refresh";
import { ApplicationForm, type ApplicationInitial } from "./application-form";
import { CancelApplicationButton } from "./cancel-button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.application.title };
}

export default async function MyApplicationPage() {
  const [{ t }, current, event] = await Promise.all([getDictionary(), requireUser("/me/application"), getActiveEvent()]);
  const a = t.application;

  if (!event) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title={a.title} />
        <Card className="text-muted">{a.noEvent}</Card>
      </div>
    );
  }

  const supabase = await createClient();
  const { data: mine } = await supabase
    .from("performances")
    .select("id, event_id, owner_user_id, owner_display_name, song_title, artist, track_url, performance_type, application_status, queue_status, performance_participants(user_id, display_name, created_at)")
    .eq("event_id", event.id)
    .eq("owner_user_id", current.id)
    .neq("application_status", "cancelled")
    .maybeSingle();

  const open = isRegistrationOpen(event);
  // On stage or already sung (a cancelled row counts too): no edit, cancel or second application.
  // The database enforces the same rule; this only replaces a form that would fail.
  const { count: performedCount } = await supabase
    .from("performances")
    .select("id", { count: "exact", head: true })
    .eq("event_id", event.id)
    .eq("owner_user_id", current.id)
    .in("queue_status", ["performing", "completed"]);
  const performed = (performedCount ?? 0) > 0;
  let position: number | null = null;
  if (mine?.application_status === "approved" && ["waiting", "next"].includes(mine.queue_status)) {
    const queue = (await getQueue(event.id)).filter((q) => q.queue_status === "waiting" || q.queue_status === "next");
    const idx = queue.findIndex((q) => q.id === mine.id);
    position = idx >= 0 ? idx + 1 : null;
  }

  const initial: ApplicationInitial = mine
    ? {
        performance_type: mine.performance_type,
        song_title: mine.song_title,
        artist: mine.artist,
        track_url: mine.track_url,
        additional_notes: (await getNotes([mine.id])).get(mine.id) ?? "",
        participants: [...mine.performance_participants]
          .sort((x, y) => x.created_at.localeCompare(y.created_at))
          .map(({ user_id, display_name }) => ({ user_id, display_name })),
      }
    : { performance_type: "solo", song_title: "", artist: "", track_url: "", additional_notes: "", participants: [] };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* Approval and the queue position change while this page is open; typed form values survive the refresh. */}
      <RealtimeRefresh eventId={event.id} />
      <PageHeader title={performed ? a.title : mine ? a.editTitle : a.newTitle}>
        <span className="text-sm text-muted">{event.name}</span>
      </PageHeader>

      {mine && (
        <Card className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-muted">{a.status}:</span>
          <Badge tone={mine.application_status === "approved" ? "success" : mine.application_status === "rejected" ? "danger" : "warning"}>
            {t.applicationStatus[mine.application_status]}
          </Badge>
          {mine.application_status === "approved" && <Badge tone="violet">{t.queueStatus[mine.queue_status]}</Badge>}
          {position && <span className="text-sm">{format(a.yourPosition, { n: position })}</span>}
          {mine.application_status === "approved" && (
            <ButtonLink href={`/karaoke/${mine.id}`} size="sm" className="ml-auto">
              {t.karaoke.open}
            </ButtonLink>
          )}
        </Card>
      )}

      {performed ? (
        <>
          <Card role="status" className="text-muted">
            {a.performedLocked}
          </Card>
          {mine && (
            <Card className="space-y-1">
              <p className="font-semibold">
                {mine.song_title} <span className="font-normal text-muted">— {mine.artist}</span>
              </p>
            </Card>
          )}
        </>
      ) : open ? (
        <>
          <ApplicationForm eventId={event.id} initial={initial} isEdit={!!mine} t={t} />
          {mine && (
            <div className="border-t border-border pt-6">
              <CancelApplicationButton id={mine.id} label={a.cancel} confirmLabel={a.cancelConfirm} failedLabel={t.common.somethingWentWrong} />
            </div>
          )}
        </>
      ) : (
        <>
          <Card className="text-muted">{mine ? a.closed : a.noEvent}</Card>
          {mine && (
            <Card className="space-y-1">
              <p className="font-semibold">
                {mine.song_title} <span className="font-normal text-muted">— {mine.artist}</span>
              </p>
              <p className="text-sm text-muted">{t.performanceType[mine.performance_type]}</p>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
