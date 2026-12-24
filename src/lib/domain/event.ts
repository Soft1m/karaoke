import { z } from "zod";

export const EVENT_STATUSES = ["draft", "registration_open", "registration_closed", "live", "completed"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

/** Same rule as private.is_registration_open in the database: the status plus the optional time window. */
export function isRegistrationOpen(e: { status: string; registration_start: string | null; registration_end: string | null }, now = Date.now()) {
  return (
    e.status === "registration_open" &&
    (!e.registration_start || now >= new Date(e.registration_start).getTime()) &&
    (!e.registration_end || now < new Date(e.registration_end).getTime())
  );
}

const optionalIsoDate = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: "custom", message: "invalidDate" });
      return z.NEVER;
    }
    return d.toISOString();
  });

export const eventSchema = z
  .object({
    name: z.string().trim().min(1, { message: "required" }).max(120, { message: "tooLong:120" }),
    description: z
      .string()
      .trim()
      .max(5000, { message: "tooLong:5000" })
      .transform((v) => (v === "" ? null : v)),
    starts_at: optionalIsoDate,
    registration_start: optionalIsoDate,
    registration_end: optionalIsoDate,
    max_performances: z
      .string()
      .trim()
      .transform((v, ctx) => {
        if (v === "") return null;
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1 || n > 1000) {
          ctx.addIssue({ code: "custom", message: "invalidNumber" });
          return z.NEVER;
        }
        return n;
      }),
    cover_url: z
      .string()
      .trim()
      .refine((v) => v === "" || /^https:\/\/\S+$/i.test(v), { message: "invalidUrl" })
      .transform((v) => (v === "" ? null : v)),
    status: z.enum(EVENT_STATUSES),
    is_public: z.boolean(),
    auto_approve: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.registration_start && v.registration_end && v.registration_end <= v.registration_start) {
      ctx.addIssue({ code: "custom", path: ["registration_end"], message: "endBeforeStart" });
    }
  });

export type EventValues = z.output<typeof eventSchema>;
export type EventErrors = Partial<Record<keyof EventValues | "form", string>>;

export function parseEvent(input: unknown): { ok: true; data: EventValues } | { ok: false; errors: EventErrors } {
  const result = eventSchema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  const errors: EventErrors = {};
  for (const issue of result.error.issues) {
    const key = (issue.path[0] as keyof EventErrors) ?? "form";
    if (!errors[key]) errors[key] = issue.message;
  }
  return { ok: false, errors };
}
