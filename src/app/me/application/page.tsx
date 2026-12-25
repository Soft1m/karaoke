import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/server";
import { requireUser } from "@/lib/data/session";
import { getActiveEvent } from "@/lib/data/events";
import { getQueue } from "@/lib/data/queue";
import { createClient } from "@/lib/supabase/server";
import { getNotes } from "@/lib/data/notes";
import { isRegistrationOpen } from "@/lib/domain/event";
import { format } from "@/lib/i18n/config";
import { Badge, ButtonLink, Card, PageHeader, cn } from "@/components/ui";
import { MAX_SONGS, pickSong, songSlots } from "@/lib/domain/songs";
import { RealtimeRefresh } from "@/components/features/realtime-refresh";
import { ApplicationForm, type ApplicationInitial } from "./application-form";
import { CancelApplicationButton } from "./cancel-button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.application.title };
}

type Search = { song?: string; saved?: string; cancelled?: string };

export default async function MyApplicationPage({ searchParams }: { searchParams: Promise<Search> }) {
  const query = await searchParams;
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
  // Every row of this member for the event: cancelled ones matter too, a sung song keeps its place.
  const { data: rows, error } = await supabase
    .from("performances")
    .select("id, event_id, owner_user_id, owner_display_name, song_title, artist, track_url, performance_type, application_status, queue_status, performance_participants(user_id, display_name, created_at)")
    .eq("event_id", event.id)
    .eq("owner_user_id", current.id)
    .order("created_at");
  // An empty form after a failed read would invite a second copy of the same song.
  if (error) throw new Error(error.message);

  const open = isRegistrationOpen(event);
  const { songs, canAdd } = songSlots(rows ?? []);
  const mine = pickSong(songs, query.song, canAdd);
  // On stage or already sung: no edit or cancel. The database enforces the same rule.
  const performed = !!mine && (mine.queue_status === "performing" || mine.queue_status === "completed");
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

      {songs.length > 0 && (
        // Plain links (a full page load): switching songs through the client router was sometimes ignored.
        <nav aria-label={a.songs} className="flex flex-wrap items-center gap-2">
          {songs.map((song, i) => (
            <a
              key={song.id}
              href={`/me/application?song=${song.id}`}
              aria-current={song.id === mine?.id ? "page" : undefined}
              className={cn(
                "max-w-full truncate rounded-md border px-3 py-2 text-sm font-semibold",
                song.id === mine?.id ? "border-accent bg-accent text-inverse" : "border-border bg-surface text-text hover:border-accent",
              )}
            >
              {format(a.songNumber, { n: i + 1 })} · {song.song_title}
            </a>
          ))}
          {open && canAdd && (
            <a
              href="/me/application?song=new"
              aria-current={!mine ? "page" : undefined}
              className={cn("rounded-md border border-dashed px-3 py-2 text-sm font-semibold", !mine ? "border-accent bg-accent text-inverse" : "border-border-strong text-accent hover:border-accent")}
            >
              + {a.addSong}
            </a>
          )}
          <span className="basis-full text-sm text-muted">{format(a.songsHint, { n: MAX_SONGS })}</span>
        </nav>
      )}

      {query.cancelled && (
        <Card role="status" className="text-muted">
          {a.cancelled}
        </Card>
      )}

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
      ) : open && !mine && !canAdd ? (
        <Card role="status" className="text-muted">
          {a.errors.limitReached}
        </Card>
      ) : open ? (
        <>
          {/* a new key per song: the fields of one must never be saved over another */}
          <ApplicationForm key={mine?.id ?? "new"} eventId={event.id} performanceId={mine?.id} initial={initial} saved={!!query.saved} t={t} />
          {mine && (
            <div className="border-t border-border pt-6">
              <CancelApplicationButton key={mine.id} id={mine.id} label={a.cancel} confirmLabel={a.cancelConfirm} failedLabel={t.common.somethingWentWrong} />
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
