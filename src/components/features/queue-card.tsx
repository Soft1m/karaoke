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

/**
 * Presentational card for one performance. No business logic.
 * - hero: the performance on stage now (big, lit)
 * - default: a standalone card (up next)
 * - row: one line of a list (waiting, finished); the list draws the frame
 */
export function QueueCard({
  item,
  position,
  t,
  variant = "default",
  highlightMine,
  footer,
  meta,
}: {
  item: QueueItem;
  position?: number;
  t: Dictionary;
  variant?: "default" | "hero" | "compact" | "row";
  highlightMine?: boolean;
  footer?: React.ReactNode;
  /** Small figure shown on the right of the hero card, e.g. "8/10". */
  meta?: React.ReactNode;
}) {
  const hero = variant === "hero";
  const row = variant === "row" || variant === "compact";
  const done = item.queue_status === "completed" || item.queue_status === "skipped";
  const others = item.participants.map((p) => p.display_name);
  // Section headings already say "now / next / waiting"; the badge is only needed for finished items.
  const showBadge = done;

  return (
    <article
      className={cn(
        "queue-card relative",
        hero && "now-card lcd overflow-hidden rounded-lg border border-accent/60 bg-surface p-5 glow-strong sm:p-6",
        variant === "default" && "rounded-lg border border-border bg-surface/90 p-4 shadow-[var(--shadow-card)]",
        row && "queue-row px-3 py-3 sm:px-4",
        highlightMine && "is-mine",
      )}
    >
      {hero && <div aria-hidden className="now-card-light pointer-events-none absolute inset-0" />}
      <div className={cn("relative flex items-center gap-3 sm:gap-4", done && item.queue_status === "skipped" && "opacity-70")}>
        {position !== undefined && (
          <span className="queue-pos w-7 shrink-0 text-center text-lg font-semibold tabular-nums text-muted" aria-label={`#${position}`}>
            {position}
          </span>
        )}
        <Avatar url={item.avatar_url} name={item.owner_display_name} size={hero ? 72 : row ? 40 : 48} />
        <div className="min-w-0 flex-1">
          <p className={cn("font-semibold", hero ? "lcd-name display-type break-words text-2xl leading-tight sm:text-3xl" : "truncate text-base")}>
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
            {highlightMine && (
              <span className="mine-tag ml-2 inline-flex rounded-full bg-accent px-2 align-middle font-sans text-xs font-semibold leading-5 text-inverse">
                {t.queue.you}
              </span>
            )}
          </p>
          <p className={cn(hero ? "lcd-song mt-1 line-clamp-2 text-lg text-text/90" : "truncate text-sm text-muted")}>
            {item.song_title} <span className="text-muted">— {item.artist}</span>
          </p>
        </div>
        {hero && meta && <span className="lcd-meta self-start font-lcd text-xs tabular-nums text-muted">{meta}</span>}
        {(showBadge || item.performance_type !== "solo") && (
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            {showBadge && <Badge tone={statusTone[item.queue_status]}>{t.queueStatus[item.queue_status]}</Badge>}
            {item.performance_type !== "solo" && <span className="text-xs text-muted">{t.performanceType[item.performance_type]}</span>}
          </div>
        )}
      </div>
      {footer && <div className={cn("queue-row-footer relative mt-3 pt-3", row ? "sm:pl-14" : "border-t border-border")}>{footer}</div>}
    </article>
  );
}
