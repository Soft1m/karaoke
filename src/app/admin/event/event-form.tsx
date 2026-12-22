"use client";
import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Checkbox, Field, Input, Textarea } from "@/components/ui";
import { submitWith } from "@/components/ui/use-form-submit";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import { EVENT_STATUSES } from "@/lib/domain/event";
import type { Tables } from "@/lib/supabase/database.types";
import { Select } from "../select";
import { guarded, useFocusInvalid } from "../use-admin-action";
import { saveEvent, type EventFormState } from "./actions";

/** ISO → value for <input type="datetime-local"> in the admin's own timezone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const DATE_FIELDS = ["starts_at", "registration_start", "registration_end"] as const;

export function EventForm({ event, t }: { event: Tables<"events"> | null; t: Dictionary }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<EventFormState, FormData>(
    guarded(saveEvent, { status: "error", id: event?.id ?? null, errors: { form: "generic" } }),
    { status: "idle" },
  );
  // The component stays mounted when another event is picked: a result belongs only to the event it was for.
  const mine = state.status !== "idle" && state.id === (event?.id ?? null);
  const errors = mine && state.status === "error" ? state.errors : {};
  const formRef = useFocusInvalid(state, state.status === "error");
  // Created, but the redirect to its page is still loading: a second click would create a duplicate.
  const redirecting = state.status === "saved" && !event;
  const e = t.adminEvent;

  useEffect(() => {
    if (state.status === "saved" && !event) router.replace(`/admin/event?id=${state.id}`);
  }, [state, event, router]);

  // datetime-local has no timezone: convert to ISO in the browser before submitting.
  const submit = submitWith(action, (fd) => {
    for (const key of DATE_FIELDS) {
      const v = String(fd.get(key) ?? "");
      fd.set(key, v ? new Date(v).toISOString() : "");
    }
  });

  const msg = (key?: string) => {
    if (!key) return undefined;
    if (key === "required") return t.validation.required;
    if (key === "invalidUrl") return t.validation.invalidUrl;
    if (key.startsWith("tooLong:")) return format(t.validation.tooLong, { max: key.split(":")[1] });
    if (key in e.errors) return e.errors[key as keyof typeof e.errors];
    return t.common.somethingWentWrong;
  };

  return (
    <form ref={formRef} onSubmit={submit} className="space-y-6" key={event?.id ?? "new"} noValidate>
      <input type="hidden" name="id" value={event?.id ?? ""} />
      <Card className="space-y-5">
        <Field label={e.name} htmlFor="name" error={msg(errors.name)}>
          <Input id="name" name="name" required maxLength={120} defaultValue={event?.name ?? ""} aria-invalid={!!errors.name} />
        </Field>
        <Field label={e.description} htmlFor="description" optionalLabel={t.common.optional} error={msg(errors.description)}>
          <Textarea id="description" name="description" aria-invalid={!!errors.description} rows={4} maxLength={5000} defaultValue={event?.description ?? ""} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={e.startsAt} htmlFor="starts_at" error={msg(errors.starts_at)}>
            <Input id="starts_at" name="starts_at" aria-invalid={!!errors.starts_at} type="datetime-local" defaultValue={toLocalInput(event?.starts_at ?? null)} />
          </Field>
          <Field label={e.status} htmlFor="status">
            <Select id="status" name="status" defaultValue={event?.status ?? "draft"}>
              {EVENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t.home.status[s]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Card>

      <Card className="space-y-5">
        <p className="text-sm text-muted">{e.registrationWindowHint}</p>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={e.registrationStart} htmlFor="registration_start" optionalLabel={t.common.optional} error={msg(errors.registration_start)}>
            <Input id="registration_start" name="registration_start" aria-invalid={!!errors.registration_start} type="datetime-local" defaultValue={toLocalInput(event?.registration_start ?? null)} />
          </Field>
          <Field label={e.registrationEnd} htmlFor="registration_end" optionalLabel={t.common.optional} error={msg(errors.registration_end)}>
            <Input id="registration_end" name="registration_end" aria-invalid={!!errors.registration_end} type="datetime-local" defaultValue={toLocalInput(event?.registration_end ?? null)} />
          </Field>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={e.maxPerformances} htmlFor="max_performances" optionalLabel={t.common.optional} error={msg(errors.max_performances)}>
            <Input id="max_performances" name="max_performances" aria-invalid={!!errors.max_performances} type="number" min={1} max={1000} inputMode="numeric" defaultValue={event?.max_performances ?? ""} />
          </Field>
          <Field label={e.coverUrl} htmlFor="cover_url" optionalLabel={t.common.optional} error={msg(errors.cover_url)}>
            <Input id="cover_url" name="cover_url" aria-invalid={!!errors.cover_url} type="url" placeholder="https://" defaultValue={event?.cover_url ?? ""} />
          </Field>
        </div>
        <div className="space-y-1">
          <Checkbox name="auto_approve" label={e.autoApprove} aria-describedby="auto_approve-hint" defaultChecked={event?.auto_approve ?? true} />
          <p id="auto_approve-hint" className="pl-8 text-sm text-muted">{e.autoApproveHint}</p>
        </div>
        <Checkbox name="is_public" label={e.isPublic} defaultChecked={event?.is_public ?? true} />
      </Card>

      <div className="flex items-center gap-4">
        <Button type="submit" size="lg" disabled={pending || redirecting}>
          {pending || redirecting ? t.common.saving : event ? e.save : e.create}
        </Button>
        <p aria-live="polite" role="status" className="text-sm">
          {mine && state.status === "saved" && <span className="text-success">{e.saved}</span>}
          {errors.form && <span className="text-danger">{t.common.somethingWentWrong}</span>}
        </p>
      </div>
    </form>
  );
}
