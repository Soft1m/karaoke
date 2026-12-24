import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/server";
import { requireUser } from "@/lib/data/session";
import { getMyVoteHistory } from "@/lib/data/votes";
import { Card, PageHeader } from "@/components/ui";
import { LocalTime } from "@/components/ui/local-time";
import { format } from "@/lib/i18n/config";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.myVotes.title };
}

export default async function MyVotesPage() {
  const [{ locale, t }, current] = await Promise.all([getDictionary(), requireUser("/me/votes")]);
  const votes = await getMyVoteHistory(current.id);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.myVotes.title} />
      {votes.length === 0 ? (
        <Card className="text-muted">{t.myVotes.empty}</Card>
      ) : (
        <ul className="lcd-panel lcd-rows space-y-2">
          {votes.map((v) => (
            <li key={v.id} className="lcd-row flex items-center gap-4 rounded-lg border border-border bg-surface/90 p-4">
              <span className="rating-readout flex size-12 shrink-0 items-center justify-center rounded-md border border-accent/40 bg-accent/10 font-mono text-xl font-bold text-accent">
                <span className="sr-only">{format(t.voting.yourRating, { r: v.rating })}</span>
                <span aria-hidden>{v.rating}</span>
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{v.performer}</p>
                <p className="truncate text-sm text-muted">
                  {v.song_title} — {v.artist}
                </p>
              </div>
              <div className="hidden text-right text-xs text-muted sm:block">
                <p>{v.event_name}</p>
                <p>
                  <LocalTime iso={v.updated_at} locale={locale} options={{ dateStyle: "medium", timeStyle: "short" }} />
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
