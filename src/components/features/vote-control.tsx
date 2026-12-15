"use client";
import { useState, useTransition } from "react";
import { Button, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import { castVote } from "@/app/vote-actions";

export function VoteControl({
  performanceId,
  current,
  min,
  max,
  t,
}: {
  performanceId: string;
  current: number | null;
  min: number;
  max: number;
  t: Dictionary["voting"];
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(current);
  const [saved, setSaved] = useState<number | null>(current);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const scores = Array.from({ length: max - min + 1 }, (_, i) => min + i);

  function submit() {
    if (selected === null) return;
    start(async () => {
      const r = await castVote(performanceId, selected);
      if (r.ok) {
        setSaved(selected);
        setOpen(false);
        setMessage({ ok: true, text: t.saved });
      } else {
        setMessage({ ok: false, text: t.errors[r.error] });
      }
    });
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        {saved !== null ? (
          <>
            <span className="my-rating inline-flex items-center rounded-full border border-accent/50 bg-accent/10 px-3 py-1 text-sm font-semibold text-accent">
              {format(t.yourRating, { r: saved })}
            </span>
            <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
              {t.change}
            </Button>
          </>
        ) : (
          <Button size="sm" onClick={() => setOpen(true)}>
            <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z" />
            </svg>
            {t.rate}
          </Button>
        )}
        {message && (
          <span role="status" className={cn("text-sm", message.ok ? "text-success" : "text-danger")}>
            {message.text}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="vote-picker space-y-3 rounded-md border border-accent/40 bg-bg/60 p-3">
      <p className="text-sm text-muted">{format(t.pickHint, { min, max })}</p>
      <div role="radiogroup" aria-label={t.rate} className="grid grid-cols-5 gap-2 sm:grid-cols-10">
        {scores.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={selected === n}
            onClick={() => setSelected(n)}
            className={cn(
              "vote-score h-11 rounded-md border text-lg font-bold tabular-nums transition-colors",
              selected === n ? "is-selected border-accent bg-accent text-inverse" : "border-border-strong bg-surface hover:border-accent hover:text-accent",
            )}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={selected === null || pending} onClick={submit}>
          {saved !== null ? t.update : t.submit}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          {t.cancel}
        </Button>
        {message && !message.ok && (
          <span role="alert" className="text-sm text-danger">
            {message.text}
          </span>
        )}
      </div>
    </div>
  );
}
