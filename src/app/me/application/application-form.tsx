"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Avatar, Button, Card, CardTitle, Field, Input, Textarea, cn } from "@/components/ui";
import { submitWith } from "@/components/ui/use-form-submit";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import { PARTICIPANT_LIMITS, PERFORMANCE_TYPES, type PerformanceType } from "@/lib/domain/application";
import { saveApplication, searchKaraokeTracks, searchMembers, type ApplicationFormState, type MemberOption } from "./actions";
import { TrackSearch } from "@/components/karaoke/track-search";

type Participant = { user_id: string | null; display_name: string };

export type ApplicationInitial = {
  performance_type: PerformanceType;
  song_title: string;
  artist: string;
  track_url: string;
  additional_notes: string;
  participants: Participant[];
};

export function ApplicationForm({
  eventId,
  initial,
  isEdit,
  t,
}: {
  eventId: string;
  initial: ApplicationInitial;
  isEdit: boolean;
  t: Dictionary;
}) {
  const a = t.application;
  const [state, action, pending] = useActionState<ApplicationFormState, FormData>(saveApplication, { status: "idle" });
  const [type, setType] = useState<PerformanceType>(initial.performance_type);
  const [participants, setParticipants] = useState<Participant[]>(initial.participants);
  const [searchOpen, setSearchOpen] = useState(false);
  const [picked, setPicked] = useState<{ title: string; hasLyrics: boolean } | null>(null);
  const songRef = useRef<HTMLInputElement>(null);
  const artistRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const errors = state.status === "error" ? state.errors : {};
  const limits = PARTICIPANT_LIMITS[type];

  const msg = (key?: string) => {
    if (!key) return undefined;
    if (key === "required") return t.validation.required;
    if (key.startsWith("tooLong:")) return format(t.validation.tooLong, { max: key.split(":")[1] });
    const k = key.replace(":", "_") as keyof typeof a.errors;
    return a.errors[k] ?? a.errors.generic;
  };

  function changeType(next: PerformanceType) {
    setType(next);
    setParticipants((p) => p.slice(0, PARTICIPANT_LIMITS[next].max));
  }

  return (
    <form onSubmit={submitWith(action)} className="space-y-6" noValidate>
      <input type="hidden" name="event_id" value={eventId} />
      <input type="hidden" name="performance_type" value={type} />
      <input type="hidden" name="participants" value={JSON.stringify(participants)} />
      <input type="hidden" name="video_has_lyrics" value={picked?.hasLyrics ? "1" : ""} />

      <Card className="space-y-5">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{a.typeLabel}</legend>
          <div className="grid grid-cols-3 gap-2" role="radiogroup">
            {PERFORMANCE_TYPES.map((pt) => (
              <button
                key={pt}
                type="button"
                role="radio"
                aria-checked={type === pt}
                onClick={() => changeType(pt)}
                className={cn(
                  "h-12 rounded-md border text-sm font-semibold transition-colors",
                  type === pt ? "border-accent bg-accent/10 text-accent glow" : "border-border text-muted hover:text-text",
                )}
              >
                {t.performanceType[pt]}
              </button>
            ))}
          </div>
        </fieldset>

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
            aria-invalid={!!errors.track_url}
            onChange={() => setPicked(null)}
          />
        </Field>
        <div className="space-y-2">
          <button type="button" className="text-sm text-accent hover:underline" onClick={() => setSearchOpen((o) => !o)}>
            {t.trackSearch.open}
          </button>
          {picked && (
            <p className="text-sm text-success">
              ✓ {t.trackSearch.picked}: {picked.title}
            </p>
          )}
          {searchOpen && (
            <TrackSearch
              loader={searchKaraokeTracks}
              defaultQuery={[artistRef.current?.value, songRef.current?.value].filter(Boolean).join(" ")}
              autoSearch={!!(songRef.current?.value || artistRef.current?.value)}
              t={t.trackSearch}
              onPick={(v) => {
                if (urlRef.current) urlRef.current.value = v.url;
                setPicked({ title: v.title, hasLyrics: v.hasLyrics });
                setSearchOpen(false);
              }}
            />
          )}
        </div>
      </Card>

      {type !== "solo" && (
        <Card className="space-y-4">
          <div>
            <CardTitle>{a.participants}</CardTitle>
            <p className="mt-1 text-sm text-muted">{type === "duet" ? a.participantsHintDuet : a.participantsHintGroup}</p>
          </div>
          {participants.length > 0 && (
            <ul className="space-y-2">
              {participants.map((p, i) => (
                <li key={`${p.user_id ?? "g"}-${i}`} className="flex items-center gap-3 rounded-md border border-border bg-bg/40 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate">{p.display_name}</span>
                  <span className="text-xs text-muted">{p.user_id ? a.registered : a.guest}</span>
                  <button
                    type="button"
                    onClick={() => setParticipants((list) => list.filter((_, j) => j !== i))}
                    className="min-h-9 rounded px-2 text-sm text-danger hover:bg-danger/10"
                  >
                    {a.remove}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {participants.length < limits.max && (
            <ParticipantPicker
              t={a}
              exclude={participants.map((p) => p.user_id).filter((x): x is string => !!x)}
              onAdd={(p) => setParticipants((list) => [...list, p])}
            />
          )}
          {errors.participants && (
            <p className="text-sm text-danger" role="alert">
              {msg(errors.participants)}
            </p>
          )}
        </Card>
      )}

      <Card>
        <Field label={a.notes} htmlFor="additional_notes" optionalLabel={t.common.optional} error={msg(errors.additional_notes)}>
          <Textarea id="additional_notes" name="additional_notes" maxLength={1000} rows={3} defaultValue={initial.additional_notes} />
        </Field>
      </Card>

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? a.submitting : isEdit ? a.update : a.submit}
        </Button>
        <p aria-live="polite" className="text-sm">
          {state.status === "saved" && <span className="text-success">{a.saved}</span>}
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
