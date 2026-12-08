import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { message: `tooLong:${max}` })
    .transform((v) => (v === "" ? null : v));

export const profileSchema = z.object({
  display_name: z.string().trim().min(1, { message: "required" }).max(40, { message: "tooLong:40" }),
  discord_nickname: optionalText(64),
  twitch_nickname: optionalText(64),
  avatar_url: z
    .string()
    .trim()
    .max(500, { message: "tooLong:500" })
    .refine((v) => v === "" || /^https:\/\/[^\s]+$/i.test(v), { message: "invalidUrl" })
    .transform((v) => (v === "" ? null : v)),
  contact_information: optionalText(200),
  contact_is_public: z.boolean(),
});

export type ProfileInput = z.input<typeof profileSchema>;
export type ProfileValues = z.output<typeof profileSchema>;

/** Field errors as translation keys: { display_name: "required" | "tooLong:40" | … } */
export type FieldErrors = Partial<Record<keyof ProfileInput, string>>;

export function parseProfile(input: unknown):
  | { ok: true; data: ProfileValues }
  | { ok: false; errors: FieldErrors } {
  const result = profileSchema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0] as keyof ProfileInput;
    if (key && !errors[key]) errors[key] = issue.message;
  }
  return { ok: false, errors };
}
