import { z } from "zod";

// ═══════════════════════════════════════════════════════════════════════════
// Getting a shed or coop design built (client-safe)
//
// A homeowner finds a Storage Network builder by ZIP and sends them the
// design, or sends it to someone they know who builds, who is invited to
// join. Before or after the $29 unlock. The server does the rest
// (lib/server/build-requests).
// ═══════════════════════════════════════════════════════════════════════════

/** A builder near the homeowner, as the search shows them */
export interface BuilderCard {
  id: string;
  name: string;
  /** "Austin, TX" from their home ZIP, when known */
  place: string | null;
  logoUrl: string | null;
  completedJobs: number;
}

const trimmed = (max: number) => z.string().trim().max(max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const email = trimmed(200)
  .toLowerCase()
  .refine((v) => EMAIL.test(v), "That email doesn't look right.");

export const HomeownerSchema = z.object({
  name: trimmed(80).min(1, "Add your name."),
  email,
  phone: trimmed(30)
    .optional()
    .transform((v) => v || null),
  zip: trimmed(10)
    .optional()
    .transform((v) => v || null),
});

export const BuildTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("network"), installerId: z.string().uuid() }),
  z.object({
    kind: z.literal("invite"),
    name: trimmed(80)
      .optional()
      .transform((v) => v || null),
    email,
  }),
]);

export const BuildRequestSchema = z.object({
  homeowner: HomeownerSchema,
  to: BuildTargetSchema,
  message: trimmed(1000)
    .optional()
    .transform((v) => v || null),
});

export type BuildRequestInput = z.input<typeof BuildRequestSchema>;
export type BuildTarget = z.output<typeof BuildTargetSchema>;

/** Invitations one person can get in BUILDER_INVITE_WINDOW_DAYS, from anyone */
export const BUILDER_INVITE_CAP = 3;
export const BUILDER_INVITE_WINDOW_DAYS = 30;
/** Requests one homeowner can send in a day */
export const HOMEOWNER_DAILY_CAP = 8;
/** The one reminder to an invited builder: this many days on, and not after the second number */
export const INVITE_REMINDER_AFTER_DAYS = 3;
export const INVITE_REMINDER_UNTIL_DAYS = 14;

/** What the homeowner is told, by where it went */
export function sentNote(target: { kind: "network" | "invite" }, builderName: string): string {
  return target.kind === "network"
    ? `Sent to ${builderName}. They have your design and your details, and they'll be in touch with a price. We emailed you a copy.`
    : `Sent to ${builderName}. They'll get your design and an invitation to join Storage Network free to price it. We'll email you when they join.`;
}
