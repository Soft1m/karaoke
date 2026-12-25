import { ButtonLink, Icon } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { QueueItem } from "@/lib/data/queue";

/** Shown to the performers of the current/next song with a shortcut to their karaoke screen. */
export function YourTurnBanner({ items, userId, t }: { items: QueueItem[]; userId?: string; t: Dictionary }) {
  if (!userId) return null;
  const own = items.filter((i) => i.owner_user_id === userId || i.participants.some((p) => p.user_id === userId));
  const mine = own.find((i) => i.queue_status === "performing") ?? own.find((i) => i.queue_status === "next");
  if (!mine) return null;
  return (
    <div className="your-turn flex flex-col items-start gap-3 rounded-lg border border-accent bg-accent/10 p-4 sm:flex-row sm:items-center sm:p-5">
      <p className="flex-1">
        <span className="display-type flex items-center gap-2 text-lg leading-snug">
          <Icon name={mine.queue_status === "performing" ? "play" : "next"} className="your-turn-icon text-accent" />
          {mine.queue_status === "performing" ? t.karaoke.yourTurn : t.karaoke.youAreNext}
        </span>
        <span className="mt-1 block pl-6 text-sm text-muted">
          {mine.song_title} — {mine.artist}
        </span>
      </p>
      <ButtonLink href={`/karaoke/${mine.id}`} size="lg" className="w-full sm:w-auto">
        {t.karaoke.open}
      </ButtonLink>
    </div>
  );
}
