// ═══════════════════════════════════════════════════════════════════════════
// Tote rental notifications: which kinds there are (each can be turned off
// in Settings → Notifications) and what each one says.
//
// Written to be read from the notification list without opening it: the
// title says it's a tote rental and who, the body has the facts (what,
// when, where). Owners who also build tote racks get installer
// notifications too, so every title here starts with "Tote".
// ═══════════════════════════════════════════════════════════════════════════

export const TOTE_PUSH_KINDS = [
  { kind: "booking", label: "New bookings", hint: "Package, totes, length and what was paid" },
  { kind: "details", label: "Move details", hint: "When a customer sets their drop-off, or asks to change something" },
  { kind: "pickup", label: "Ready for pickup", hint: "When a customer's totes are packed" },
  { kind: "review", label: "Reviews", hint: "Each new review, with the stars" },
  { kind: "message", label: "Booking site messages", hint: "Questions sent from your booking site" },
  { kind: "lead", label: "Moving leads", hint: "People planning a move in your area, from Storage Network's moving guides" },
] as const;

export type TotePushKind = (typeof TOTE_PUSH_KINDS)[number]["kind"];

export const isTotePushKind = (k: unknown): k is TotePushKind => TOTE_PUSH_KINDS.some((x) => x.kind === k);

export interface TotePush {
  title: string;
  body: string;
}

const MAX_BODY = 120;
const clip = (s: string) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > MAX_BODY ? `${one.slice(0, MAX_BODY - 1).trimEnd()}…` : one;
};
const span = (days: number) => (days % 7 === 0 ? `${days / 7} wk` : `${days} days`);
const money = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
/** "Thu Dec 10" */
export const pushDay = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const when = (date: string, window: string | null | undefined) => `${pushDay(date)}${window ? `, ${window}` : ""}`;
/** The street only: "100 Sample St" from "100 Sample St, 68105" */
const street = (a: string | null | undefined) => (a ?? "").split(",")[0].trim();
const join = (parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ");

export function bookingPush(b: { name: string; packageName: string; totes: number; days: number; paidCents: number | null; /** "Buy 1 more hand truck by Sat, Dec 26" */ buy?: string }): TotePush {
  return {
    title: `Tote booking: ${b.name}`,
    body: join([`${b.packageName}, ${b.totes} totes`, span(b.days), b.paidCents !== null ? `${money(b.paidCents)} paid` : "Move details to come", b.buy]),
  };
}

export function detailsPush(b: { name: string; updated: boolean; date: string; window?: string | null; address: string | null; buy?: string }): TotePush {
  return {
    title: `${b.updated ? "Tote move changed" : "Tote drop-off set"}: ${b.name}`,
    body: join([`Drop-off ${when(b.date, b.window)}`, street(b.address), b.buy ?? (!b.updated && "Confirm it")]),
  };
}

export function changePush(c: { name: string; what: string; cents: number }): TotePush {
  return { title: `Tote change asked for: ${c.name}`, body: clip(`${c.what}${c.cents ? `, ${money(c.cents)}` : ""}. Say yes or no.`) };
}

export function pickupPush(b: { name: string; totes: number; date: string | null; window?: string | null; address: string | null }): TotePush {
  return {
    title: `Totes ready for pickup: ${b.name}`,
    body: join([`${b.totes} totes`, street(b.address), b.date && `Due ${when(b.date, b.window)}`]),
  };
}

export function reviewPush(r: { name: string; rating: number; body: string | null }): TotePush {
  return {
    title: `Tote review ${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}: ${r.name}`,
    body: r.body ? clip(`“${r.body}”`) : "Stars only, no comment",
  };
}

export function messagePush(m: { name: string; body: string }): TotePush {
  return { title: `Tote site message: ${m.name}`, body: clip(m.body) };
}

export function leadPush(l: { name: string; zip: string; totes: number | null; moveDate: string | null }): TotePush {
  return {
    title: `Tote lead: ${l.name}`,
    body: join([l.moveDate ? `Moving ${pushDay(l.moveDate)}` : "Planning a move", l.totes ? `~${l.totes} totes` : null, `ZIP ${l.zip}`, "In your Contacts"]),
  };
}
