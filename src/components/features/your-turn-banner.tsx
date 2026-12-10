import { ButtonLink } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { QueueItem } from "@/lib/data/queue";

/** Shown to the performers of the current/next song with a shortcut to their karaoke screen. */
export function YourTurnBanner({ items, userId, t }: { items: QueueItem[]; userId?: string; t: Dictionary }) {
  if (!userId) return null;
  const mine = items.find(
    (i) =>
      (i.queue_status === "performing" || i.queue_status === "next") &&
      (i.owner_user_id === userId || i.participants.some((p) => p.user_id === userId)),
  );
  if (!mine) return null;
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-accent/60 bg-accent/10 p-4 glow sm:flex-row sm:items-center">
      <p className="flex-1 font-semibold">
        {mine.queue_status === "performing" ? "🎤 " : "⏭ "}
        {t.karaoke.yourTurn}
        <span className="block text-sm font-normal text-muted">
          {mine.song_title} — {mine.artist}
        </span>
      </p>
      <ButtonLink href={`/karaoke/${mine.id}`}>{t.karaoke.open}</ButtonLink>
    </div>
  );
}
