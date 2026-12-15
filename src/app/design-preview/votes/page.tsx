/** DESIGN PREVIEW SCAFFOLDING — mirrors src/app/me/votes/page.tsx with fake data. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { fakeEvent, fakeQueue } from "../_data";

export default async function VotesPreview() {
  const { t } = await getDictionary();
  const votes = fakeQueue.slice(2, 6).map((q, i) => ({ id: q.id, rating: [8, 10, 6, 9][i], q }));
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.myVotes.title} />
      <ul className="space-y-2">
        {votes.map((v) => (
          <li key={v.id} className="flex items-center gap-4 rounded-lg border border-border bg-surface/90 p-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-md border border-accent/40 bg-accent/10 font-mono text-xl font-bold text-accent">
              {v.rating}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{v.q.owner_display_name}</p>
              <p className="truncate text-sm text-muted">
                {v.q.song_title} — {v.q.artist}
              </p>
            </div>
            <div className="hidden text-right text-xs text-muted sm:block">
              <p>{fakeEvent.name}</p>
              <p>13 груд. 2026 р., 21:14</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
