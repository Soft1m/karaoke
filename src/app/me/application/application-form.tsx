"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Avatar, Button, Card, Field, Input, Textarea } from "@/components/ui";
import { submitWith, useUnstick } from "@/components/ui/use-form-submit";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import type { PerformanceType } from "@/lib/domain/application";
import { saveApplication, searchMembers, type ApplicationFormState, type MemberOption } from "./actions";
import { SongPicker, type SongSelection } from "@/components/karaoke/song-picker";

type Participant = { user_id: string | null; display_name: string };

export type ApplicationInitial = {
  performance_type: PerformanceType;
  song_title: string;
  artist: string;
  track_url: string;
  additional_notes: string;
  participants: Participant[];
};

type FormProps = {
  eventId: string;
  /** The application being edited; none for a new song. */
  performanceId?: string;
  initial: ApplicationInitial;
  /** Just created: say so. */
  saved: boolean;
  t: Dictionary;
};

export function ApplicationForm({ eventId, performanceId, initial, saved, t }: FormProps) {
  const isEdit = !!performanceId;
  const a = t.application;
  const [state, action, pending] = useActionState<ApplicationFormState, FormData>(async (prev, formData) => {
    const next = await saveApplication(prev, formData);
    // A new song has its own address: without it the next save would create yet another one. A full page load,
    // because the client router sometimes dropped a redirect sent by the action.
    if (next.status === "created") window.location.replace(`/me/application?song=${next.id}&saved=1`);
    return next;
  }, { status: "idle" });
  useUnstick(pending);
  const [selection, setSelection] = useState<SongSelection | null>(null);
  // "Lyrics are on the video": known only for a track picked or typed now; "" leaves the saved value alone.
  const [videoHasLyrics, setVideoHasLyrics] = useState<"" | "0" | "1">("");
  const songRef = useRef<HTMLInputElement>(null);
  const artistRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const errors = state.status === "error" ? state.errors : {};
  const formRef = useRef<HTMLFormElement>(null);
  // After a failed submit, move focus to the first invalid field so the error is found (and announced).
  useEffect(() => {
    if (state.status === "error") formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  const msg = (key?: string) => {
    if (!key) return undefined;
    if (key === "required") return t.validation.required;
    if (key.startsWith("tooLong:")) return format(t.validation.tooLong, { max: key.split(":")[1] });
    const k = key.replace(":", "_") as keyof typeof a.errors;
    return a.errors[k] ?? a.errors.generic;
  };

  return (
    <form ref={formRef} onSubmit={submitWith(action)} className="space-y-6" noValidate>
      <input type="hidden" name="event_id" value={eventId} />
      <input type="hidden" name="performance_id" value={performanceId ?? ""} />
      <input type="hidden" name="performance_type" value="solo" />
      <input type="hidden" name="participants" value="[]" />
      <input type="hidden" name="video_has_lyrics" value={videoHasLyrics} />
      <input type="hidden" name="original_url" value={selection?.original?.url ?? ""} />
      <input type="hidden" name="lrclib_id" value={selection?.lrclibId ?? ""} />

      <Card className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={a.songTitle} htmlFor="song_title" error={msg(errors.song_title)}>
            <Input ref={songRef} id="song_title" name="song_title" required maxLength={200} defaultValue={initial.song_title} aria-invalid={!!errors.song_title} />
          </Field>
          <Field label={a.artist} htmlFor="artist" error={msg(errors.artist)}>
            <Input ref={artistRef} id="artist" name="artist" required maxLength={200} defaultValue={initial.artist} aria-invalid={!!errors.artist} />
          </Field>
        </div>
        <Field label={a.trackUrl} htmlFor="track_url" hint={a.trackUrlHint} error={msg(errors.track_url)}>
          <Input
            ref={urlRef}
            id="track_url"
            name="track_url"
            type="url"
            inputMode="url"
            required
            placeholder="https://www.youtube.com/watch?v=…"
            defaultValue={initial.track_url}
            onChange={() => setVideoHasLyrics("0")}
            aria-invalid={!!errors.track_url}
          />
        </Field>
        <SongPicker
          t={t.songPicker}
          getQuery={() => ({ artist: artistRef.current?.value ?? "", title: songRef.current?.value ?? "" })}
          onSelect={(sel) => {
            setSelection(sel);
            const main = sel.minus ?? sel.original;
            if (!main) return;
            setVideoHasLyrics(sel.minus ? "1" : "0");
            if (urlRef.current) urlRef.current.value = main.url;
          }}
        />
      </Card>

      <Card>
        <Field label={a.notes} htmlFor="additional_notes" optionalLabel={t.common.optional} error={msg(errors.additional_notes)}>
          <Textarea
            id="additional_notes"
            name="additional_notes"
            maxLength={1000}
            rows={3}
            defaultValue={initial.additional_notes}
            aria-invalid={!!errors.additional_notes}
          />
        </Field>
      </Card>

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" size="lg" disabled={pending || state.status === "created"}>
          {pending ? a.submitting : isEdit ? a.update : a.submit}
        </Button>
        <p aria-live="polite" role="status" className="text-sm">
          {(state.status === "saved" || (saved && state.status === "idle")) && <span className="text-success">{a.saved}</span>}
          {errors.form && <span className="text-danger">{msg(errors.form)}</span>}
        </p>
      </div>
    </form>
  );
}

export function ParticipantPicker({
  t,
  exclude,
  onAdd,
}: {
  t: Dictionary["application"];
  exclude: string[];
  onAdd: (p: Participant) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MemberOption[]>([]);
  const [guest, setGuest] = useState("");
  const [, startTransition] = useTransition();
  const latest = useRef("");

  useEffect(() => {
    const q = query.trim();
    latest.current = q;
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const id = setTimeout(() => {
      startTransition(async () => {
        const found = await searchMembers(q);
        if (latest.current === q) setResults(found);
      });
    }, 250);
    return () => clearTimeout(id);
  }, [query]);

  const visible = results.filter((r) => !exclude.includes(r.id));

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="relative">
        <Input
          type="search"
          aria-label={t.searchPlaceholder}
          placeholder={t.searchPlaceholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {visible.length > 0 && (
          <ul className="absolute inset-x-0 top-12 z-10 max-h-64 overflow-auto rounded-md border border-border-strong bg-surface-2 py-1 shadow-xl">
            {visible.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent/10"
                  onClick={() => {
                    onAdd({ user_id: m.id, display_name: m.display_name });
                    setQuery("");
                    setResults([]);
                  }}
                >
                  <Avatar url={m.avatar_url} name={m.display_name} size={28} />
                  <span className="min-w-0 flex-1 truncate">{m.display_name}</span>
                  {m.discord_nickname && <span className="truncate text-xs text-muted">{m.discord_nickname}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex gap-2">
        <Input
          aria-label={t.guestPlaceholder}
          placeholder={t.guestPlaceholder}
          maxLength={40}
          value={guest}
          onChange={(e) => setGuest(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (guest.trim()) {
                onAdd({ user_id: null, display_name: guest.trim() });
                setGuest("");
              }
            }
          }}
        />
        <Button
          type="button"
          variant="secondary"
          disabled={!guest.trim()}
          onClick={() => {
            onAdd({ user_id: null, display_name: guest.trim() });
            setGuest("");
          }}
        >
          {t.addGuest}
        </Button>
      </div>
    </div>
  );
}
