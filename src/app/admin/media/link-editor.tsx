"use client";
import { useState, useTransition } from "react";
import { Button, Icon, Input } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { updateTrackUrlAction } from "../applications/actions";

export function LinkEditor({ id, url, t }: { id: string; url: string; t: Dictionary["adminMedia"] }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(url);
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
          {t.open}
        </a>
        <button type="button" className="text-sm text-muted hover:text-text" onClick={() => setEditing(true)}>
          {t.editLink}
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <div className="flex gap-2">
        <Input type="url" value={value} onChange={(e) => setValue(e.target.value)} className="h-9 text-sm" aria-invalid={error} />
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await updateTrackUrlAction(id, value);
              setError(!r.ok);
              if (r.ok) setEditing(false);
            })
          }
        >
          {t.saveLink}
        </Button>
        <Button size="sm" variant="ghost" aria-label={t.cancelEdit} onClick={() => setEditing(false)}>
          <Icon name="close" />
        </Button>
      </div>
      {error && <p className="text-xs text-danger">{t.invalidLink}</p>}
    </div>
  );
}
