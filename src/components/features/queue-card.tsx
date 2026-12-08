import type React from "react";
import Link from "next/link";
import { Avatar, Badge, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { QueueItem } from "@/lib/data/queue";

const statusTone = {
  waiting: "neutral",
  next: "violet",
  performing: "accent",
  completed: "success",
  skipped: "warning",
} as const;

/** Presentational card for one performance. No business logic. */
export function QueueCard({
  item,
  position,
  t,
  variant = "default",
  highlightMine,
  footer,
}: {
  item: QueueItem;
  position?: number;
  t: Dictionary;
  variant?: "default" | "hero" | "compact";
  highlightMine?: boolean;
  footer?: React.ReactNode;
}) {
  const hero = variant === "hero";
  const done = item.queue_status === "completed" || item.queue_status === "skipped";
  const others = item.participants.map((p) => p.display_name);

  return (
    <article
      className={cn(
        "rounded-lg border bg-surface/90 transition-colors",
        hero ? "border-accent/60 p-5 glow-strong sm:p-6" : "border-border p-4",
        item.queue_status === "next" && !hero && "border-accent-2/50",
        highlightMine && "ring-1 ring-accent-3/60",
      )}
    >
      <div className={cn("flex items-center gap-4", done && !footer && "opacity-60")}>
      {position !== undefined && (
        <span className="w-8 shrink-0 text-center font-mono text-lg font-semibold text-muted" aria-label={`#${position}`}>
          {position}
        </span>
      )}
      <Avatar url={item.avatar_url} name={item.owner_display_name} size={hero ? 64 : 44} />
      <div className="min-w-0 flex-1">
        <p className={cn("truncate font-semibold", hero ? "text-xl sm:text-2xl" : "text-base")}>
          {item.owner_user_id ? (
            <Link href={`/u/${item.owner_user_id}`} className="hover:text-accent">
              {item.owner_display_name}
            </Link>
          ) : (
            item.owner_display_name
          )}
          {others.length > 0 && (
            <span className="font-normal text-muted">
              {" "}
              {t.queue.with} {others.join(", ")}
            </span>
          )}
        </p>
        <p className={cn("truncate", hero ? "text-lg text-text/90" : "text-sm text-muted")}>
          {item.song_title} <span className="text-muted">— {item.artist}</span>
        </p>
      </div>
      <div className="hidden shrink-0 flex-col items-end gap-1.5 sm:flex">
        <Badge tone={statusTone[item.queue_status]}>
          {item.queue_status === "performing" && <span className="size-1.5 animate-pulse rounded-full bg-accent" />}
          {t.queueStatus[item.queue_status]}
        </Badge>
        {item.performance_type !== "solo" && <span className="text-xs text-muted">{t.performanceType[item.performance_type]}</span>}
      </div>
      </div>
      {footer && <div className="mt-3 border-t border-border pt-3">{footer}</div>}
    </article>
  );
}
