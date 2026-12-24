"use client";
import { useActionState } from "react";
import { Button, Card, CardTitle, Field, Input } from "@/components/ui";
import { submitWith } from "@/components/ui/use-form-submit";
import { format } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { Tables } from "@/lib/supabase/database.types";
import { ConfirmButton } from "../../confirm-button";
import { guarded, useAdminAction, useFocusInvalid } from "../../use-admin-action";
import { deleteUserAction, setRoleAction, setStatusAction, updatePublicProfileAction, type ProfileField, type ProfileResult } from "../actions";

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
  const name = profile.display_name;
  const { pending, error, done, run } = useAdminAction();

  const [saveState, saveAction, saving] = useActionState<ProfileResult | null, FormData>(
    guarded<ProfileResult | null>(updatePublicProfileAction.bind(null, profile.id), { ok: false }),
    null,
  );
  const formRef = useFocusInvalid(saveState, saveState?.ok === false);
  const fieldErr = (f: ProfileField) => {
    if (saveState?.ok !== false || saveState.field !== f) return undefined;
    return f === "avatar_url" ? t.validation.invalidUrl : f === "display_name" ? t.validation.required : u.fieldInvalid;
  };

  return (
    <div className="space-y-6">
      <Card data-action-scope tabIndex={-1} className="flex flex-wrap gap-2">
        {/* Role and status changes ask first and say who is affected; removing your own admin rights gets a stronger warning.
            Blocking yourself is not offered (the RPC refuses it too). */}
        {profile.role === "admin" ? (
          <ConfirmButton
            size="md"
            label={u.removeAdmin}
            confirmLabel={u.removeAdminConfirm}
            description={isSelf ? u.removeSelfAdminWarn : format(u.removeAdminWarn, { name })}
            emphasis={isSelf}
            cancelLabel={t.common.cancel}
            disabled={pending || isLastAdmin}
            onConfirm={() => run(() => setRoleAction(profile.id, "user"))}
          />
        ) : (
          <ConfirmButton
            size="md"
            variant="primary"
            label={u.makeAdmin}
            confirmLabel={u.makeAdminConfirm}
            description={format(u.makeAdminWarn, { name })}
            cancelLabel={t.common.cancel}
            disabled={pending}
            onConfirm={() => run(() => setRoleAction(profile.id, "admin"))}
          />
        )}
        {!isSelf &&
          (profile.status === "active" ? (
            <ConfirmButton
              size="md"
              label={u.disable}
              confirmLabel={u.disableConfirm}
              description={
                format(u.disableWarn, { name }) + (profile.role === "admin" ? ` ${format(u.disableAdminWarn, { name })}` : "")
              }
              cancelLabel={t.common.cancel}
              disabled={pending}
              onConfirm={() => run(() => setStatusAction(profile.id, "disabled"))}
            />
          ) : (
            <ConfirmButton
              size="md"
              label={u.enable}
              confirmLabel={u.enableConfirm}
              description={format(u.enableWarn, { name })}
              cancelLabel={t.common.cancel}
              disabled={pending}
              onConfirm={() => run(() => setStatusAction(profile.id, "active"))}
            />
          ))}
        {!isSelf && (
          <ConfirmButton
            size="md"
            variant="danger"
            label={u.deleteNow}
            confirmLabel={u.deleteConfirm}
            disabled={pending}
            onConfirm={() => run(() => deleteUserAction(profile.id))}
          />
        )}
        {isLastAdmin && <p className="w-full text-sm text-muted">{u.lastAdmin}</p>}
        {error && (
          <p role="alert" className="w-full text-sm text-danger">
            {u.error}
          </p>
        )}
        <span role="status" className="sr-only">
          {done ? t.common.saved : ""}
        </span>
      </Card>

      <form ref={formRef} onSubmit={submitWith(saveAction)} noValidate>
        <Card className="space-y-4">
          <CardTitle>{u.editProfile}</CardTitle>
          <Field label={t.profile.displayName} htmlFor="display_name" error={fieldErr("display_name")}>
            <Input id="display_name" name="display_name" aria-invalid={!!fieldErr("display_name")} required maxLength={40} defaultValue={profile.display_name} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.profile.discord} htmlFor="discord_nickname" error={fieldErr("discord_nickname")}>
              <Input id="discord_nickname" name="discord_nickname" aria-invalid={!!fieldErr("discord_nickname")} maxLength={64} defaultValue={profile.discord_nickname ?? ""} />
            </Field>
            <Field label={t.profile.twitch} htmlFor="twitch_nickname" error={fieldErr("twitch_nickname")}>
              <Input id="twitch_nickname" name="twitch_nickname" aria-invalid={!!fieldErr("twitch_nickname")} maxLength={64} defaultValue={profile.twitch_nickname ?? ""} />
            </Field>
          </div>
          <Field label={t.profile.avatarUrl} htmlFor="avatar_url" error={fieldErr("avatar_url")}>
            <Input id="avatar_url" name="avatar_url" aria-invalid={!!fieldErr("avatar_url")} type="url" maxLength={500} placeholder="https://" defaultValue={profile.avatar_url ?? ""} />
          </Field>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={saving}>
              {saving ? t.common.saving : t.common.save}
            </Button>
            <span aria-live="polite" className="text-sm">
              {saveState?.ok === true && <span className="text-success">{t.common.saved}</span>}
              {saveState?.ok === false && !saveState.field && <span className="text-danger">{t.common.somethingWentWrong}</span>}
            </span>
          </div>
        </Card>
      </form>
    </div>
  );
}
