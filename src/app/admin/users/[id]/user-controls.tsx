"use client";
import { useActionState, useState, useTransition } from "react";
import { Button, Card, CardTitle, Field, Input } from "@/components/ui";
import { submitWith } from "@/components/ui/use-form-submit";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { Tables } from "@/lib/supabase/database.types";
import { deleteUserAction, setRoleAction, setStatusAction, updatePublicProfileAction } from "../actions";

export function UserControls({
  profile,
  isSelf,
  isLastAdmin,
  t,
}: {
  profile: Tables<"profiles">;
  isSelf: boolean;
  isLastAdmin: boolean;
  t: Dictionary;
}) {
  const u = t.adminUsers;
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  const [armDelete, setArmDelete] = useState(false);
  const run = (fn: () => Promise<{ ok: boolean }>) =>
    start(async () => {
      const r = await fn().catch(() => ({ ok: false }));
      setError(!r?.ok);
    });

  const [saveState, saveAction, saving] = useActionState(updatePublicProfileAction.bind(null, profile.id), null);

  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap gap-2">
        {profile.role === "admin" ? (
          <Button variant="secondary" disabled={pending || isLastAdmin} onClick={() => run(() => setRoleAction(profile.id, "user"))}>
            {u.removeAdmin}
          </Button>
        ) : (
          <Button disabled={pending} onClick={() => run(() => setRoleAction(profile.id, "admin"))}>
            {u.makeAdmin}
          </Button>
        )}
        {!isSelf &&
          (profile.status === "active" ? (
            <Button variant="secondary" disabled={pending} onClick={() => run(() => setStatusAction(profile.id, "disabled"))}>
              {u.disable}
            </Button>
          ) : (
            <Button variant="secondary" disabled={pending} onClick={() => run(() => setStatusAction(profile.id, "active"))}>
              {u.enable}
            </Button>
          ))}
        {!isSelf && (
          <Button
            variant="danger"
            disabled={pending}
            onBlur={() => setArmDelete(false)}
            onClick={() => (armDelete ? run(() => deleteUserAction(profile.id)) : setArmDelete(true))}
          >
            {armDelete ? u.deleteConfirm : u.deleteNow}
          </Button>
        )}
        {isLastAdmin && <p className="w-full text-sm text-muted">{u.lastAdmin}</p>}
        {error && (
          <p role="alert" className="w-full text-sm text-danger">
            {u.error}
          </p>
        )}
      </Card>

      <form onSubmit={submitWith(saveAction)} noValidate>
        <Card className="space-y-4">
          <CardTitle>{u.editProfile}</CardTitle>
          <Field label={t.profile.displayName} htmlFor="display_name">
            <Input id="display_name" name="display_name" required maxLength={40} defaultValue={profile.display_name} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.profile.discord} htmlFor="discord_nickname">
              <Input id="discord_nickname" name="discord_nickname" maxLength={64} defaultValue={profile.discord_nickname ?? ""} />
            </Field>
            <Field label={t.profile.twitch} htmlFor="twitch_nickname">
              <Input id="twitch_nickname" name="twitch_nickname" maxLength={64} defaultValue={profile.twitch_nickname ?? ""} />
            </Field>
          </div>
          <Field label={t.profile.avatarUrl} htmlFor="avatar_url">
            <Input id="avatar_url" name="avatar_url" type="url" defaultValue={profile.avatar_url ?? ""} />
          </Field>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={saving}>
              {saving ? t.common.saving : t.common.save}
            </Button>
            <span aria-live="polite" className="text-sm">
              {saveState?.ok === true && <span className="text-success">{t.common.saved}</span>}
              {saveState?.ok === false && <span className="text-danger">{t.common.somethingWentWrong}</span>}
            </span>
          </div>
        </Card>
      </form>
    </div>
  );
}
