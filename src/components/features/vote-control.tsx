"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button, Icon, cn } from "@/components/ui";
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
  // The server value can change under us (votes reset by an admin, a vote from another tab).
  const [lastCurrent, setLastCurrent] = useState(current);
  if (current !== lastCurrent) {
    setLastCurrent(current);
    setSaved(current);
    if (!open) setSelected(current);
  }
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const scores = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  const groupRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  // Focus follows the swap between the closed button and the picker, so keyboard users don't land on <body>.
  const focusNext = useRef<"picker" | "toggle" | null>(null);
  useEffect(() => {
    if (focusNext.current === "picker") groupRef.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus();
    if (focusNext.current === "toggle") toggleRef.current?.focus();
    focusNext.current = null;
  }, [open]);

  const openPicker = () => {
    focusNext.current = "picker";
    setMessage(null);
    setOpen(true);
  };
  const closePicker = () => {
    focusNext.current = "toggle";
    setSelected(saved); // discard an unsent choice
    setOpen(false);
  };

  function submit() {
    if (selected === null) return;
    start(async () => {
      const r = await castVote(performanceId, selected).catch(() => ({ ok: false as const, error: "generic" as const }));
      if (r.ok) {
        setSaved(selected);
        focusNext.current = "toggle";
        setOpen(false);
        setMessage({ ok: true, text: t.saved });
      } else {
        setMessage({ ok: false, text: t.errors[r.error] });
      }
    });
  }

  // Radio group keyboard pattern: arrows move (and select), Home/End jump; only one radio is in the tab order.
  const onRadioKey = (e: React.KeyboardEvent, n: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    const to = e.key === "Home" ? min : e.key === "End" ? max : step ? Math.min(max, Math.max(min, n + step)) : null;
    if (to === null) return;
    e.preventDefault();
    setSelected(to);
    groupRef.current?.querySelector<HTMLButtonElement>(`[data-score="${to}"]`)?.focus();
  };
  const tabStop = selected ?? min;

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        {saved !== null ? (
          <>
            <span className="my-rating inline-flex items-center rounded-full border border-accent/50 bg-accent/10 px-3 py-1 text-sm font-semibold text-accent">
              {format(t.yourRating, { r: saved })}
            </span>
            <Button ref={toggleRef} size="sm" variant="ghost" onClick={openPicker}>
              {t.change}
            </Button>
          </>
        ) : (
          <Button ref={toggleRef} size="sm" onClick={openPicker}>
            <Icon name="star" />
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
      <div ref={groupRef} role="radiogroup" aria-label={t.rate} className="grid grid-cols-5 gap-2 sm:grid-cols-10">
        {scores.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            data-score={n}
            aria-checked={selected === n}
            tabIndex={n === tabStop ? 0 : -1}
            onClick={() => setSelected(n)}
            onKeyDown={(e) => onRadioKey(e, n)}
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
        <Button size="sm" variant="ghost" onClick={closePicker}>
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
