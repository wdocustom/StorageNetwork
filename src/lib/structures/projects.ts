// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — projects: a saved design with the customer it's for
//
// An installer saves a design as a project, adds the customer and their
// price, and sends the customer the project's link. The customer sees the
// basics of the build (not the framing and engineering detail), the price
// and the deposit, and can book.
//
// This file is the part both sides share and tests can reach: the input
// schema the server actions check, the customer's summary, and the status.
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import { z } from "zod";
import type { FramingResult } from "@/lib/structures/framing";
import { designSummary, type SummarySection } from "@/lib/structures/summary";
import type { StructureSpec } from "@/lib/structures/spec";

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s === "" ? null : s))
    .nullable()
    .optional();

/** What the designer sends to save a project (the spec is checked on its own, with parseSpec) */
export const ProjectFieldsSchema = z.object({
  name: z.string().trim().min(1, "Give the project a name.").max(120),
  customerName: text(120),
  customerEmail: z
    .string()
    .trim()
    .max(200)
    .transform((s) => (s === "" ? null : s.toLowerCase()))
    .nullable()
    .optional()
    .refine((s) => !s || z.string().email().safeParse(s).success, "That email doesn't look right."),
  customerPhone: text(40),
  siteAddress: text(300),
  siteZip: z
    .string()
    .trim()
    .transform((s) => (s === "" ? null : s))
    .nullable()
    .optional()
    .refine((s) => !s || /^\d{5}$/.test(s), "Use a 5-digit ZIP code."),
  price: z.number().positive("The price has to be more than $0.").max(1_000_000).nullable().optional(),
  customerNote: text(2000),
  notes: text(4000),
});

export type ProjectFields = z.input<typeof ProjectFieldsSchema>;
export type CleanProjectFields = z.output<typeof ProjectFieldsSchema>;

/** Where a project stands, from the installer's side */
export type ProjectStatus = "draft" | "sent" | "booking" | "booked";

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  draft: "Not sent",
  sent: "Sent",
  booking: "Booking started",
  booked: "Booked, deposit paid",
};

export function projectStatus(p: { sharedAt: string | null; leadId: string | null; depositPaid: boolean }): ProjectStatus {
  if (p.leadId && p.depositPaid) return "booked";
  if (p.leadId) return "booking";
  return p.sharedAt ? "sent" : "draft";
}

/** What the customer may book: a price is set */
export const canBook = (p: { price: number | null }) => p.price !== null && p.price > 0;

// The rows of the design summary a customer sees: what they're getting,
// not how it's framed. Anything not listed stays on the installer's side.
const CUSTOMER_ROWS: Record<string, ReadonlySet<string> | "all"> = {
  size: new Set(["Building", "Footprint", "Height"]),
  flock: new Set(["Birds", "Style", "Nest boxes", "Pop door"]),
  run: new Set(["Run", "Side", "Size", "Height", "Top", "Moving", "Door"]),
  roof: new Set(["Style", "Roofing", "Overhangs"]),
  openings: "all",
  walls: new Set(["Siding", "Trim", "Doors", "Window frames"]),
  site: new Set(["Foundation", "Front faces"]),
};

const CUSTOMER_TITLES: Record<string, string> = { size: "The building", walls: "Siding and colors", site: "Foundation" };

export interface BasicsSection {
  id: string;
  title: string;
  rows: { label: string; value: string }[];
}

/** The design summary cut to what a customer needs to know about their build */
export function customerBasics(spec: StructureSpec, framing: FramingResult): BasicsSection[] {
  return designSummary(spec, framing)
    .map((s: SummarySection) => {
      const allow = CUSTOMER_ROWS[s.id];
      if (!allow) return null;
      const rows = allow === "all" ? s.rows : s.rows.filter((r) => allow.has(r.label) || (s.id === "walls" && / wall$/.test(r.label)));
      return rows.length ? { id: s.id, title: CUSTOMER_TITLES[s.id] ?? s.title, rows } : null;
    })
    .filter((s): s is BasicsSection => s !== null);
}

/** A short line for the project list and the lead: "Chicken coop, 6 × 8 ft" */
export function projectHeadline(spec: StructureSpec): string {
  const ft = (n: number) => Math.round((n / 12) * 10) / 10;
  return `${spec.kind === "coop" ? "Chicken coop" : "Shed"}, ${ft(spec.width)} × ${ft(spec.depth)} ft`;
}
