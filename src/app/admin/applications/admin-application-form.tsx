"use client";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, CardTitle, Field, Input, Textarea } from "@/components/ui";
import { submitWith } from "@/components/ui/use-form-submit";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import type { PerformanceType } from "@/lib/domain/application";
import { ParticipantPicker } from "@/app/me/application/application-form";
import { Select } from "../select";
import { guarded, useFocusInvalid } from "../use-admin-action";
import { saveAdminApplication, type AdminAppState } from "./actions";

type Participant = { user_id: string | null; display_name: string };
const STATUSES = ["approved", "pending", "rejected", "cancelled"] as const;

export type AdminAppInitial = {
  id: string | null;
  event_id: string;
  owner_user_id: string | null;
  owner_display_name: string;
  performance_type: PerformanceType;
  song_title: string;
  artist: string;
  track_url: string;
  additional_notes: string;
  application_status: (typeof STATUSES)[number];
  participants: Participant[];
};

export function AdminApplicationForm({ initial, t }: { initial: AdminAppInitial; t: Dictionary }) {
  const a = t.application;
  const x = t.adminApps;
  const router = useRouter();
  const [state, action, pending] = useActionState<AdminAppState, FormData>(guarded(saveAdminApplication, { status: "error", code: "generic" }), {
    status: "idle",
  });
  const formRef = useFocusInvalid(state, state.status === "error");
  const [owner, setOwner] = useState<Participant | null>(
    initial.owner_user_id ? { user_id: initial.owner_user_id, display_name: initial.owner_display_name } : null,
  );
  const [guestName, setGuestName] = useState(initial.owner_user_id ? "" : initial.owner_display_name);
  const isNew = !initial.id;
  // Created, but the redirect to its page is still loading: a second click would create a duplicate.
  const redirecting = isNew && state.status === "saved";

  useEffect(() => {
    if (state.status === "saved" && isNew) router.replace(`/admin/applications/${state.id}`);
  }, [state, isNew, router]);

  const err = state.status === "error" ? state : null;
  const msg = (code?: string) => {
    if (!code) return undefined;
    if (code === "required") return t.validation.required;
    if (code.startsWith("tooLong:")) return format(t.validation.tooLong, { max: code.split(":")[1] });
    if (code === "ownerRequired") return x.ownerRequired;
    if (code in x.errors) return x.errors[code as keyof typeof x.errors];
    const k = code.replace(":", "_") as keyof typeof a.errors;
    return a.errors[k] ?? x.errors.generic;
  };
  const fieldErr = (f: string) => (err?.field === f ? msg(err.code) : undefined);

  return (
    <form ref={formRef} onSubmit={submitWith(action)} className="space-y-6" noValidate>
      <input type="hidden" name="id" value={initial.id ?? ""} />
      <input type="hidden" name="event_id" value={initial.event_id} />
      <input type="hidden" name="performance_type" value="solo" />
      <input type="hidden" name="participants" value="[]" />
      <input type="hidden" name="owner_user_id" value={owner?.user_id ?? ""} />
      <input type="hidden" name="owner_display_name" value={owner ? owner.display_name : guestName} />

      <Card className="space-y-4">
        <CardTitle>{x.owner}</CardTitle>
        {owner ? (
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-bg/40 px-3 py-2">
            <span>{format(x.ownerRegistered, { name: owner.display_name })}</span>
            {isNew && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setOwner(null)}>
                {x.changeOwner}
              </Button>
            )}
          </div>
        ) : isNew ? (
          <>
            <p className="text-sm text-muted">{x.ownerHint}</p>
            <ParticipantPicker t={a} exclude={[]} onAdd={(p) => (p.user_id ? setOwner(p) : setGuestName(p.display_name))} />
            {guestName && (
              <p className="text-sm">
                {x.ownerGuestName}: <strong>{guestName}</strong>
              </p>
            )}
          </>
        ) : (
          <Field label={x.ownerGuestName} htmlFor="guest_name">
            <Input id="guest_name" maxLength={40} value={guestName} onChange={(e) => setGuestName(e.target.value)} />
          </Field>
        )}
        {fieldErr("owner") && (
          <p role="alert" className="text-sm text-danger">
            {fieldErr("owner")}
          </p>
        )}
      </Card>

      <Card className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={a.songTitle} htmlFor="song_title" error={fieldErr("song_title")}>
            <Input id="song_title" name="song_title" aria-invalid={!!fieldErr("song_title")} maxLength={200} defaultValue={initial.song_title} />
          </Field>
          <Field label={a.artist} htmlFor="artist" error={fieldErr("artist")}>
            <Input id="artist" name="artist" aria-invalid={!!fieldErr("artist")} maxLength={200} defaultValue={initial.artist} />
          </Field>
        </div>
        <Field label={a.trackUrl} htmlFor="track_url" error={fieldErr("track_url")}>
          <Input id="track_url" name="track_url" aria-invalid={!!fieldErr("track_url")} type="url" defaultValue={initial.track_url} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={x.status} htmlFor="application_status">
            <Select id="application_status" name="application_status" defaultValue={initial.application_status}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t.applicationStatus[s]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label={a.notes} htmlFor="additional_notes" optionalLabel={t.common.optional}>
          <Textarea id="additional_notes" name="additional_notes" rows={2} maxLength={1000} defaultValue={initial.additional_notes} />
        </Field>
      </Card>

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" size="lg" disabled={pending || redirecting}>
          {pending || redirecting ? t.common.saving : x.save}
        </Button>
        <span aria-live="polite" className="text-sm">
          {state.status === "saved" && <span className="text-success">{x.saved}</span>}
          {err && !err.field && <span className="text-danger">{msg(err.code)}</span>}
        </span>
      </div>
    </form>
  );
}
