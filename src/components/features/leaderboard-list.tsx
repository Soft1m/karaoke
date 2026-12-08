import Link from "next/link";
import { Avatar, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { PublicLeaderboardRow } from "@/lib/data/votes";

const medal: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

/** Public ranking: place, performer, song. No points by design. */
export function LeaderboardList({ rows, t, final }: { rows: PublicLeaderboardRow[]; t: Dictionary; final: boolean }) {
  return (
    <ol className="space-y-2">
      {rows.map((r) => (
        <li
          key={r.performance_id}
          className={cn(
            "flex items-center gap-4 rounded-lg border bg-surface/90 p-4",
            r.position === 1 ? "border-accent/60 glow" : "border-border",
          )}
        >
          <span className="w-10 shrink-0 text-center text-2xl font-bold" aria-label={`${t.leaderboard.position} ${r.position}`}>
            {medal[r.position] ?? <span className="font-mono text-lg text-muted">{r.position}</span>}
          </span>
          <Avatar url={r.avatar_url} name={r.owner_display_name} size={44} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">
              {r.owner_user_id ? (
                <Link href={`/u/${r.owner_user_id}`} className="hover:text-accent">
                  {r.owner_display_name}
                </Link>
              ) : (
                r.owner_display_name
              )}
              {r.participants.length > 0 && (
                <span className="font-normal text-muted">
                  {" "}
                  {t.queue.with} {r.participants.join(", ")}
                </span>
              )}
            </p>
            <p className="truncate text-sm text-muted">
              {r.song_title} — {r.artist}
            </p>
          </div>
          {final && r.position === 1 && (
            <span className="hidden rounded-full bg-[image:var(--gradient-brand)] px-3 py-1 text-xs font-bold text-inverse sm:inline">
              {t.leaderboard.winner}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
