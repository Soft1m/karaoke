"use client";
import { useEffect, useRef, useState } from "react";
import { Button, Icon, Input } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import { useAdminAction } from "../use-admin-action";
import { updateTrackUrlAction } from "../applications/actions";

export function LinkEditor({ id, url, song, t }: { id: string; url: string; song: string; t: Dictionary["adminMedia"] }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(url);
  const [problem, setProblem] = useState<"invalid" | "generic" | null>(null);
  const { pending, run } = useAdminAction();
  const input = useRef<HTMLInputElement>(null);
  const editKey = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);

  // The pressed key is replaced by the other view, so hand the focus over in both directions.
  useEffect(() => {
    if (editing) input.current?.select();
    else if (wasEditing.current) editKey.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const save = () =>
    run(async () => {
      setProblem(null);
      const r = await updateTrackUrlAction(id, value).catch(() => ({ ok: false as const, code: "generic" as const }));
      if (r.ok) setEditing(false);
      else setProblem(r.code);
      return r;
    });

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
          {t.open}
          <span className="sr-only">: {song}</span>
        </a>
        <button
          ref={editKey}
          type="button"
          className="cursor-pointer text-sm text-muted hover:text-text hover:underline"
          onClick={() => {
            setValue(url);
            setProblem(null);
            setEditing(true);
          }}
        >
          {t.editLink}
          <span className="sr-only">: {song}</span>
        </button>
      </div>
    );
  }
  return (
    <form
      className="space-y-1"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setEditing(false);
      }}
    >
      <div className="flex gap-2">
        <Input
          ref={input}
          type="url"
          aria-label={format(t.linkFor, { song })}
          aria-invalid={problem === "invalid"}
          aria-describedby={problem ? `link-error-${id}` : undefined}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-9 min-w-0 text-sm"
        />
        <Button type="submit" size="sm" className="shrink-0" disabled={pending}>
          {t.saveLink}
        </Button>
        <Button type="button" size="sm" variant="ghost" className="shrink-0" aria-label={t.cancelEdit} title={t.cancelEdit} onClick={() => setEditing(false)}>
          <Icon name="close" />
        </Button>
      </div>
      {problem && (
        <p id={`link-error-${id}`} role="alert" className="text-sm text-danger">
          {problem === "invalid" ? t.invalidLink : t.linkFailed}
        </p>
      )}
    </form>
  );
}
