// Sales: the people a tote rental business works with to get bookings —
// realtors, leasing offices, movers, storage places, past customers.

export const CONTACT_KINDS = ["realtor", "apartment", "mover", "storage", "school", "customer", "other"] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];
export const CONTACT_KIND_LABEL: Record<ContactKind, string> = {
  realtor: "Realtor",
  apartment: "Apartments",
  mover: "Mover",
  storage: "Storage",
  school: "School",
  customer: "Customer",
  other: "Other",
};

export const CONTACT_STAGES = ["lead", "contacted", "talking", "partner", "lost"] as const;
export type ContactStage = (typeof CONTACT_STAGES)[number];
export const CONTACT_STAGE_LABEL: Record<ContactStage, string> = {
  lead: "Lead",
  contacted: "Reached out",
  talking: "Talking",
  partner: "Partner",
  lost: "Not now",
};

export interface SalesContact {
  id: string;
  name: string;
  company: string | null;
  kind: ContactKind;
  stage: ContactStage;
  email: string | null;
  phone: string | null;
  discount_code: string | null;
  next_follow_up: string | null;
  notes: string | null;
  updated_at: string;
}

export type ContactInput = Partial<Omit<SalesContact, "id" | "updated_at">> & { id?: string };

const clean = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "") || null;

/** Tidy a contact from the form; an error when it can't be saved. */
export function normalizeContact(input: ContactInput): { ok: true; row: Omit<SalesContact, "id" | "updated_at"> } | { ok: false; error: string } {
  const name = clean(input.name, 80);
  if (!name) return { ok: false, error: "Enter a name." };
  const email = clean(input.email, 120)?.toLowerCase() ?? null;
  if (email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return { ok: false, error: "That email doesn't look right." };
  const phone = clean(input.phone, 30);
  if (phone && phone.replace(/\D/g, "").length < 7) return { ok: false, error: "That phone number looks too short." };
  const follow = typeof input.next_follow_up === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.next_follow_up) ? input.next_follow_up : null;
  const code = clean(input.discount_code, 30)?.toUpperCase().replace(/\s+/g, "") ?? null;
  const notes = typeof input.notes === "string" ? input.notes.trim().slice(0, 2000) || null : null;
  return {
    ok: true,
    row: {
      name,
      company: clean(input.company, 80),
      kind: CONTACT_KINDS.includes(input.kind as ContactKind) ? (input.kind as ContactKind) : "other",
      stage: CONTACT_STAGES.includes(input.stage as ContactStage) ? (input.stage as ContactStage) : "lead",
      email,
      phone,
      discount_code: code,
      next_follow_up: follow,
      notes,
    },
  };
}

/** Who to follow up with by today, longest waiting first, and who's next after that. "Not now" is left alone. */
export function followUps<C extends Pick<SalesContact, "next_follow_up" | "stage">>(contacts: C[], today: string): { due: C[]; next: C | null } {
  const dated = contacts.filter((c) => c.next_follow_up && c.stage !== "lost").sort((a, b) => a.next_follow_up!.localeCompare(b.next_follow_up!));
  return { due: dated.filter((c) => c.next_follow_up! <= today), next: dated.find((c) => c.next_follow_up! > today) ?? null };
}

/** What the home screen knows about Sales */
export interface SalesGlance {
  contacts: Pick<SalesContact, "next_follow_up" | "stage">[];
  /** People handed over who haven't been answered */
  ready: number;
}

export interface CustomerSummary {
  email: string;
  name: string;
  phone: string | null;
  bookings: number;
  spentCents: number;
  lastMove: string;
}

/** Past customers from bookings: one row per email, most recent first. */
export function customersFromBookings(
  bookings: { customer_email: string; customer_name: string; customer_phone: string | null; status: string; price_cents: number; delivery_date: string | null; created_at?: string }[],
): CustomerSummary[] {
  const by = new Map<string, CustomerSummary>();
  for (const b of bookings) {
    if (b.status === "cancelled" || b.status === "requested") continue;
    const key = b.customer_email.trim().toLowerCase();
    const when = b.delivery_date ?? (b.created_at ?? "").slice(0, 10);
    const c = by.get(key);
    if (!c) {
      by.set(key, { email: key, name: b.customer_name, phone: b.customer_phone, bookings: 1, spentCents: b.price_cents, lastMove: when });
    } else {
      c.bookings += 1;
      c.spentCents += b.price_cents;
      if (when > c.lastMove) {
        c.lastMove = when;
        c.name = b.customer_name;
        c.phone = b.customer_phone ?? c.phone;
      }
    }
  }
  return [...by.values()].sort((a, b) => b.lastMove.localeCompare(a.lastMove));
}
