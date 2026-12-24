"use client";
import { useActionState, useEffect, useRef } from "react";
import { Button, ButtonLink, Card, CardTitle, Checkbox, Field, Input } from "@/components/ui";
import { submitWith } from "@/components/ui/use-form-submit";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import { updateProfile, type ProfileFormState } from "./actions";

type Initial = {
  display_name: string;
  discord_nickname: string;
  twitch_nickname: string;
  avatar_url: string;
  contact_information: string;
  contact_is_public: boolean;
};

export function ProfileForm({ initial, continueHref, t }: { initial: Initial; /** Where a new member was going before the welcome step. */ continueHref?: string; t: Dictionary }) {
  const [state, action, pending] = useActionState<ProfileFormState, FormData>(updateProfile, { status: "idle" });
  const errors = state.status === "error" ? (state.errors ?? {}) : {};
  const formRef = useRef<HTMLFormElement>(null);
  // After a failed submit, move focus to the first invalid field (same as the application form).
  useEffect(() => {
    if (state.status === "error") formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  const msg = (key?: string) => {
    if (!key) return undefined;
    if (key === "required") return t.validation.required;
    if (key === "invalidUrl") return t.validation.invalidUrl;
    if (key.startsWith("tooLong:")) return format(t.validation.tooLong, { max: key.split(":")[1] });
    return key;
  };
  const err = (name: keyof Initial) => ({
    error: msg(errors[name]),
    inputProps: {
      "aria-invalid": !!errors[name],
      "aria-describedby": errors[name] ? `${name}-error` : undefined,
    },
  });

  return (
    <form ref={formRef} onSubmit={submitWith(action)} className="space-y-6" noValidate>
      <Card className="space-y-5">
        <CardTitle>{t.profile.publicSection}</CardTitle>
        <Field label={t.profile.displayName} htmlFor="display_name" hint={t.profile.displayNameHint} error={err("display_name").error}>
          <Input id="display_name" name="display_name" defaultValue={initial.display_name} maxLength={40} required {...err("display_name").inputProps} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t.profile.discord} htmlFor="discord_nickname" optionalLabel={t.common.optional} error={err("discord_nickname").error}>
            <Input id="discord_nickname" name="discord_nickname" defaultValue={initial.discord_nickname} maxLength={64} {...err("discord_nickname").inputProps} />
          </Field>
          <Field label={t.profile.twitch} htmlFor="twitch_nickname" optionalLabel={t.common.optional} error={err("twitch_nickname").error}>
            <Input id="twitch_nickname" name="twitch_nickname" defaultValue={initial.twitch_nickname} maxLength={64} {...err("twitch_nickname").inputProps} />
          </Field>
        </div>
        <Field label={t.profile.avatarUrl} htmlFor="avatar_url" hint={t.profile.avatarHint} optionalLabel={t.common.optional} error={err("avatar_url").error}>
          <Input id="avatar_url" name="avatar_url" type="url" inputMode="url" placeholder="https://" defaultValue={initial.avatar_url} {...err("avatar_url").inputProps} />
        </Field>
      </Card>

      <Card className="space-y-5">
        <CardTitle>{t.profile.contactSection}</CardTitle>
        <Field label={t.profile.contact} htmlFor="contact_information" hint={t.profile.contactHint} optionalLabel={t.common.optional} error={err("contact_information").error}>
          <Input id="contact_information" name="contact_information" defaultValue={initial.contact_information} maxLength={200} {...err("contact_information").inputProps} />
        </Field>
        <Checkbox name="contact_is_public" label={t.profile.contactPublic} defaultChecked={initial.contact_is_public} />
      </Card>

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? t.common.saving : t.common.save}
        </Button>
        <p aria-live="polite" className="text-sm">
          {state.status === "saved" && <span className="text-success">{t.common.saved}</span>}
          {state.status === "error" && state.message && <span className="text-danger">{t.common.somethingWentWrong}</span>}
        </p>
        {continueHref && state.status === "saved" && (
          <ButtonLink href={continueHref} size="lg" variant="secondary">
            {t.profile.continue} →
          </ButtonLink>
        )}
      </div>
    </form>
  );
}
