"use client";
import { useId, useRef, useState, type ComponentProps } from "react";
import { Button, cn } from "@/components/ui";

/**
 * Two-step button for hard-to-undo actions: the first click arms it, the second one runs. Leaving it or Escape disarms.
 * The second half of a double-click (detail > 1) does not count as the confirmation.
 *
 * With `description` the armed state opens an inline panel instead: the text says who is affected and what will happen,
 * and a separate Cancel button sits next to the confirm one. `emphasis` makes the panel a stronger (danger) warning.
 */
export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  variant = "secondary",
  size = "sm",
  disabled,
  className,
  description,
  cancelLabel,
  emphasis = false,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  disabled?: boolean;
  className?: string;
  /** What the confirmation does, shown (and announced) while armed. Needs `cancelLabel`. */
  description?: string;
  cancelLabel?: string;
  emphasis?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const descId = useId();
  const detailed = !!description;

  const button = (
    <Button
      type="button"
      size={size}
      variant={armed ? "danger" : variant}
      disabled={disabled}
      className={className}
      aria-describedby={detailed && armed ? descId : undefined}
      onBlur={detailed ? undefined : () => setArmed(false)}
      onKeyDown={
        detailed
          ? undefined
          : (e) => {
              if (e.key === "Escape") setArmed(false);
            }
      }
      onClick={(e) => {
        if (!armed) return setArmed(true);
        if (e.detail > 1) return;
        setArmed(false);
        onConfirm();
      }}
    >
      {armed ? confirmLabel : label}
    </Button>
  );
  // A label change on the focused button is not announced on its own
  const status = (
    <span role="status" className="sr-only">
      {armed ? (detailed ? `${confirmLabel}. ${description}` : confirmLabel) : ""}
    </span>
  );

  if (!detailed) {
    return (
      <>
        {button}
        {status}
      </>
    );
  }

  // The confirm button keeps its place in the tree, so it keeps focus while the panel opens and closes.
  const cancel = () => {
    setArmed(false);
    wrapRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  };
  return (
    <div
      ref={wrapRef}
      className={
        armed
          ? cn(
              "w-full space-y-3 rounded-[var(--radius-button)] border p-3 text-sm text-text",
              emphasis ? "border-danger/60 bg-danger/10" : "border-border-strong bg-surface-2",
            )
          : "contents"
      }
      onBlur={(e) => {
        if (!wrapRef.current?.contains(e.relatedTarget as Node | null)) setArmed(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && armed) cancel();
      }}
    >
      {armed && (
        <p id={descId} className={cn(emphasis && "font-semibold")}>
          {description}
        </p>
      )}
      <div className={armed ? "flex flex-wrap gap-2" : "contents"}>
        {button}
        {armed && (
          <Button type="button" size={size} variant="secondary" onClick={cancel}>
            {cancelLabel}
          </Button>
        )}
      </div>
      {status}
    </div>
  );
}
