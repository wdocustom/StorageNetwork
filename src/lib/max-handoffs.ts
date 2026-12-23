// ═══════════════════════════════════════════════════════════════════════════
// MAX Marketing hand-offs. Our finder (Grokbot) runs on its own schedule:
// it finds people who may need moving totes, talks with them from the
// Storage Network account and warms them up. When someone is ready to book
// (or planning a move and happy to be contacted), it hands them off with
// POST /api/max-leads/handoff. The business then sees the person, how to
// reach them, their move and what the finder learned.
//
// We never text anyone. Pure: checking the payload and the words the
// business reads. Storing and notifying: src/lib/server/max-handoffs.ts.
// ═══════════════════════════════════════════════════════════════════════════

import { HOME_SIZES, isHomeSize, toteEstimate, type HomeSize } from "@/lib/moving-guides";
import { AUDIENCE_BY_KEY, isAudienceKey } from "@/lib/max-audiences";
import { formatPhoneForDisplay, normalizePhone } from "@/lib/phone";

export const WORRIES = [
  { id: "stairs", label: "Stairs or an elevator" },
  { id: "timing", label: "Short on time" },
  { id: "cost", label: "Keeping the cost down" },
  { id: "weather", label: "Rain or weather" },
  { id: "between", label: "Time between homes (needs them longer)" },
  { id: "packing", label: "Help packing" },
  { id: "kids", label: "Packing around kids or pets" },
] as const;
export type Worry = (typeof WORRIES)[number]["id"];
export const isWorry = (x: unknown): x is Worry => WORRIES.some((w) => w.id === x);
export const worryLabel = (id: string) => WORRIES.find((w) => w.id === id)?.label ?? id;

/** How they'd like the business to reach them. No texting. */
export const CONTACT_BY = ["call", "email", "message"] as const;
export type ContactBy = (typeof CONTACT_BY)[number];

export const HANDOFF_STATUSES = ["new", "contacted", "booked", "not_a_fit"] as const;
export type HandoffStatus = (typeof HANDOFF_STATUSES)[number];
export const HANDOFF_STATUS_LABEL: Record<HandoffStatus, string> = { new: "New", contacted: "Contacted", booked: "Booked", not_a_fit: "Not a fit" };

export type Readiness = "ready" | "planning";

/** A hand-off, checked */
export interface Handoff {
  externalKey: string;
  leadId: string | null;
  businessId: string | null;
  readiness: Readiness;
  name: string | null;
  email: string | null;
  phone: string | null;
  source: string | null;
  handle: string | null;
  profileUrl: string | null;
  conversationUrl: string | null;
  contactBy: ContactBy | null;
  zip: string | null;
  toZip: string | null;
  moveDate: string | null;
  homeSize: HomeSize | null;
  totes: number | null;
  worries: Worry[];
  summary: string | null;
  audience: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : null);
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const url = (v: unknown) => {
  const u = str(v, 500);
  return u && /^https?:\/\/\S+$/i.test(u) ? u : null;
};
const zip5 = (v: unknown) => {
  const z = str(v, 10)?.slice(0, 5);
  return z && /^\d{5}$/.test(z) ? z : null;
};

/** Check the finder's payload. Errors name the field so the finder can fix it. */
export function parseHandoff(o: unknown, now: Date = new Date()): { ok: true; handoff: Handoff } | { ok: false; error: string } {
  if (!o || typeof o !== "object") return { ok: false, error: "Send an object." };
  const r = o as Record<string, unknown>;
  const externalKey = str(r.key, 120);
  if (!externalKey) return { ok: false, error: "key: your own id for this person, so a resend updates it." };
  const leadId = typeof r.leadId === "string" && UUID.test(r.leadId) ? r.leadId : null;
  const businessId = typeof r.businessId === "string" && UUID.test(r.businessId) ? r.businessId : null;
  const zip = zip5(r.zip);
  if (!leadId && !businessId && !zip) return { ok: false, error: "Send leadId (from ingest), businessId (from areas) or zip, so we know whose customer this is." };

  const email = str(r.email, 200)?.toLowerCase() ?? null;
  if (email && !EMAIL.test(email)) return { ok: false, error: "email isn't valid." };
  const rawPhone = str(r.phone, 30);
  const phone = rawPhone ? (normalizePhone(rawPhone) ?? rawPhone) : null;
  const profileUrl = url(r.profileUrl);
  const conversationUrl = url(r.conversationUrl);
  const handle = str(r.handle, 80);
  if (!email && !phone && !profileUrl && !conversationUrl && !handle) return { ok: false, error: "Send a way to reach them: email, phone, handle, profileUrl or conversationUrl." };

  let moveDate: string | null = null;
  if (r.moveDate != null && r.moveDate !== "") {
    const d = str(r.moveDate, 10);
    const t = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.parse(`${d}T12:00:00Z`) : NaN;
    if (!Number.isFinite(t)) return { ok: false, error: "moveDate: YYYY-MM-DD." };
    if (t < now.getTime() - 2 * 86400000) return { ok: false, error: "moveDate is in the past." };
    moveDate = d;
  }
  const homeSize = isHomeSize(r.homeSize) ? r.homeSize : null;
  const totesIn = typeof r.totes === "number" && Number.isFinite(r.totes) ? Math.round(r.totes) : null;
  const totes = totesIn && totesIn > 0 && totesIn <= 500 ? totesIn : homeSize ? toteEstimate(homeSize) : null;
  const contactBy = (CONTACT_BY as readonly string[]).includes(r.contactBy as string) ? (r.contactBy as ContactBy) : null;

  return {
    ok: true,
    handoff: {
      externalKey,
      leadId,
      businessId,
      readiness: r.readiness === "planning" ? "planning" : "ready",
      name: str(r.name, 80),
      email,
      phone,
      source: str(r.source, 20)?.toLowerCase().replace(/[^a-z0-9_]/g, "") || null,
      handle,
      profileUrl,
      conversationUrl,
      contactBy,
      zip,
      toZip: zip5(r.toZip),
      moveDate,
      homeSize,
      totes,
      worries: Array.isArray(r.worries) ? [...new Set(r.worries.filter(isWorry))] : [],
      summary: text(r.summary, 1500),
      // Any audience key: Grokbot can add audiences to the live playbook
      audience: isAudienceKey(r.audience) || (typeof r.audience === "string" && /^[a-z][a-z0-9_]{1,39}$/.test(r.audience)) ? (r.audience as string) : null,
    },
  };
}

const utcDay = (iso: string) => Date.parse(`${iso.slice(0, 10)}T12:00:00Z`);
export const formatDay = (iso: string) => new Date(utcDay(iso)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const sizeLabel = (s: string | null) => HOME_SIZES.find((h) => h.id === s)?.label ?? null;

const SOURCE: Record<string, string> = { reddit: "Reddit", facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", nextdoor: "Nextdoor", x: "X", web: "the web" };
export const sourceName = (s: string | null) => (s ? (SOURCE[s] ?? s.charAt(0).toUpperCase() + s.slice(1)) : null);

/** The lines a business reads about a hand-off, most useful first. */
export function handoffLines(h: Pick<Handoff, "email" | "phone" | "handle" | "source" | "contactBy" | "moveDate" | "zip" | "toZip" | "homeSize" | "totes" | "worries" | "readiness"> & { audience?: string | null }, suggested?: { name: string; totes: number; from: string | null } | null): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  const where = sourceName(h.source);
  const reach = [h.phone ? (formatPhoneForDisplay(h.phone) ?? h.phone) : null, h.email, h.handle ? `${h.handle}${where ? ` on ${where}` : ""}` : null].filter(Boolean).join(", ");
  const prefers = h.contactBy === "call" ? "a call" : h.contactBy === "email" ? "email" : h.contactBy === "message" ? `a message${where ? ` on ${where}` : ""}` : null;
  if (reach) out.push({ label: "Reach them", value: `${reach}${prefers ? ` (prefers ${prefers})` : ""}` });
  out.push({ label: "Move date", value: h.moveDate ? formatDay(h.moveDate) : "Not set yet" });
  if (h.zip) out.push({ label: "Moving", value: h.toZip && h.toZip !== h.zip ? `From ${h.zip} to ${h.toZip}` : `From ${h.zip}` });
  const size = sizeLabel(h.homeSize);
  if (size || h.totes) out.push({ label: "Home", value: [size, h.totes ? `about ${h.totes} totes` : null].filter(Boolean).join(", ") });
  if (suggested) out.push({ label: "Fits", value: `${suggested.name}, ${suggested.totes} totes${suggested.from ? `, from ${suggested.from}` : ""}` });
  if (h.worries.length) out.push({ label: "On their mind", value: h.worries.map(worryLabel).join(", ") });
  // Where we found them: the place, and the kind of person (so the business sees what's working)
  const aud = h.audience ? AUDIENCE_BY_KEY.get(h.audience)?.label : null;
  const found = [where, aud ? (where ? aud.charAt(0).toLowerCase() + aud.slice(1) : aud) : null].filter(Boolean).join(", ");
  if (found) out.push({ label: "Found", value: found });
  return out;
}

export function handoffSubject(h: Pick<Handoff, "name" | "handle" | "email" | "moveDate" | "readiness">, update: boolean): string {
  const who = h.name || h.handle || h.email || "someone moving";
  const when = h.moveDate ? `, moving ${formatDay(h.moveDate)}` : "";
  if (h.readiness === "planning") return `Planning a move${when}: ${who}`;
  return `${update ? "Now ready to book" : "Ready to book"}: ${who}${when}`;
}
