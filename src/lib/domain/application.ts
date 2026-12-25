import { z } from "zod";
import { detectSourcePlatform, normalizeTrackUrl, type SourcePlatform } from "./media";

export const PERFORMANCE_TYPES = ["solo", "duet", "group"] as const;
/** Duets and groups were dropped — applications are solo only (the DB still knows the old types). */
export const ALLOWED_PERFORMANCE_TYPES = ["solo"] as const;
export type PerformanceType = (typeof PERFORMANCE_TYPES)[number];

/** Additional performers allowed per type (agreed: duet = 1, group = 2–9). */
export const PARTICIPANT_LIMITS: Record<PerformanceType, { min: number; max: number }> = {
  solo: { min: 0, max: 0 },
  duet: { min: 1, max: 1 },
  group: { min: 2, max: 9 },
};

const participantSchema = z.object({
  user_id: z.string().uuid().nullable(),
  display_name: z.string().trim().min(1, { message: "required" }).max(40, { message: "tooLong:40" }),
});
export type ParticipantInput = z.input<typeof participantSchema>;

export const applicationSchema = z
  .object({
    event_id: z.string().uuid(),
    performance_type: z.enum(ALLOWED_PERFORMANCE_TYPES),
    song_title: z.string().trim().min(1, { message: "required" }).max(200, { message: "tooLong:200" }),
    artist: z.string().trim().min(1, { message: "required" }).max(200, { message: "tooLong:200" }),
    track_url: z
      .string()
      .trim()
      .min(1, { message: "required" })
      .transform((v, ctx) => {
        const url = normalizeTrackUrl(v);
        if (!url) {
          ctx.addIssue({ code: "custom", message: "invalidTrackUrl" });
          return z.NEVER;
        }
        return url;
      }),
    additional_notes: z
      .string()
      .trim()
      .max(1000, { message: "tooLong:1000" })
      .transform((v) => (v === "" ? null : v)),
    participants: z.array(participantSchema),
  })
  .superRefine((val, ctx) => {
    const { min, max } = PARTICIPANT_LIMITS[val.performance_type as PerformanceType];
    const n = val.participants.length;
    if (n < min || n > max) {
      ctx.addIssue({ code: "custom", path: ["participants"], message: `participants:${val.performance_type}` });
    }
    const ids = val.participants.map((p) => p.user_id).filter(Boolean);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", path: ["participants"], message: "duplicateParticipant" });
    }
  })
  .transform((val) => ({ ...val, source_platform: detectSourcePlatform(val.track_url) as SourcePlatform }));

export type ApplicationValues = z.output<typeof applicationSchema>;
export type ApplicationErrors = Partial<
  Record<"song_title" | "artist" | "track_url" | "additional_notes" | "participants" | "performance_type" | "form", string>
>;

export function parseApplication(input: unknown):
  | { ok: true; data: ApplicationValues }
  | { ok: false; errors: ApplicationErrors } {
  const result = applicationSchema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  const errors: ApplicationErrors = {};
  for (const issue of result.error.issues) {
    const key = (issue.path[0] as keyof ApplicationErrors) ?? "form";
    if (!errors[key]) errors[key] = issue.message;
  }
  return { ok: false, errors };
}

/** Maps Postgres exception text from save_my_application to translation keys. */
export function mapApplicationDbError(message: string): string {
  if (message.includes("already performed")) return "alreadyPerformed";
  if (message.includes("application limit")) return "limitReached";
  if (message.includes("registration is closed")) return "registrationClosed";
  if (message.includes("can no longer be edited")) return "registrationClosed";
  if (message.includes("maximum number of performances")) return "eventFull";
  if (message.includes("already the main performer")) return "selfParticipant";
  if (message.includes("duet") || message.includes("group") || message.includes("solo")) return "participants";
  if (message.includes("participant not found")) return "participantNotFound";
  return "generic";
}
