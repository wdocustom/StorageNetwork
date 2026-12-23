// A storefront's FAQ and social/review links. The default questions are
// written from the business's own rental agreement terms, so they never
// disagree with what customers sign.

import type { AgreementTerms } from "./tote-agreement";

export interface Faq {
  q: string;
  a: string;
}

export const FAQ_LIMITS = { max: 12, q: 140, a: 800 };

const money = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;
const hrs = (h: number) => (h % 24 === 0 && h >= 24 ? `${h / 24} ${h === 24 ? "day" : "days"}` : `${h} hours`);

/** The questions customers ask most, answered from this business's terms. */
export function defaultFaqs(t: AgreementTerms, o: { minNoticeDays: number; servesZips: boolean; paysOnline: boolean; delivery?: string }): Faq[] {
  const notice =
    o.minNoticeDays <= 0 ? "You can book for as soon as today." : o.minNoticeDays === 1 ? "Book at least a day ahead." : `Book at least ${o.minNoticeDays} days ahead.`;
  const cancel = [
    t.full_refund_hours > 0 ? `Cancel ${hrs(t.full_refund_hours)} or more before delivery for a full refund.` : "",
    t.partial_refund_pct > 0 ? `After that, you get ${t.partial_refund_pct}% back.` : t.full_refund_hours > 0 ? "After that, it isn't refundable." : "",
    t.reschedule_hours > 0 ? `You can move your dates for free up to ${hrs(t.reschedule_hours)} before.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return [
    { q: "How far ahead should I book?", a: notice },
    ...(o.servesZips ? [{ q: "Do you deliver to my area?", a: o.delivery ? `${o.delivery} Enter your ZIP code when you book and you'll see your delivery cost right away.` : "Ask us with your ZIP code, or book and we'll confirm your address." }] : []),
    {
      q: "What if I need them longer?",
      a: t.extra_week_advance_cents !== null
        ? `No problem. Each extra week is ${money(t.extra_week_advance_cents)} when you set it up before your pickup date, or ${money(t.extra_week_cents)} if you keep them without telling us first.`
        : t.extra_week_cents > 0 ? `No problem. Each extra week is ${money(t.extra_week_cents)}. Just let us know before your pickup date.` : "No problem. Just let us know before your pickup date.",
    },
    ...(cancel ? [{ q: "Can I cancel or change my dates?", a: cancel }] : []),
    {
      q: "What if a tote gets damaged or lost?",
      a:
        t.damaged_tote_cents || t.missing_tote_cents
          ? `Normal wear is fine. A broken tote is ${money(t.damaged_tote_cents)} and a missing one is ${money(t.missing_tote_cents)}${t.lid_cents !== null ? `. A lost or broken lid is ${money(t.lid_cents)}` : ""}${t.lid_cents !== null ? ". You" : ", and you"} have ${t.missing_grace_days} days to return a missing tote first.`
          : "Normal wear is fine. Tell us if something breaks and we'll sort it out.",
    },
    ...(o.paysOnline ? [{ q: "When do I pay?", a: "When you book, by card. If we can't take your dates, you're refunded in full." }] : []),
  ];
}

/** The business's own questions, tidied; or the first problem. */
export function normalizeFaqs(raw: unknown): { ok: true; faqs: Faq[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "Something went wrong." };
  const out: Faq[] = [];
  for (const r of raw) {
    const x = (r ?? {}) as Record<string, unknown>;
    const q = String(x.q ?? "").replace(/\s+/g, " ").trim();
    const a = String(x.a ?? "").replace(/[ \t]+/g, " ").trim();
    if (!q && !a) continue;
    if (!q || !a) return { ok: false, error: "Each question needs an answer." };
    if (q.length > FAQ_LIMITS.q) return { ok: false, error: `Keep questions under ${FAQ_LIMITS.q} characters.` };
    if (a.length > FAQ_LIMITS.a) return { ok: false, error: `Keep answers under ${FAQ_LIMITS.a} characters.` };
    out.push({ q, a });
  }
  if (out.length > FAQ_LIMITS.max) return { ok: false, error: `Up to ${FAQ_LIMITS.max} questions.` };
  return { ok: true, faqs: out };
}

export function readFaqs(raw: unknown): Faq[] {
  const r = normalizeFaqs(Array.isArray(raw) ? raw : []);
  return r.ok ? r.faqs : [];
}

/** Customers see both: the business's own first, then ours on topics they didn't cover. */
const FAQ_TOPICS = [/\bdeliver/, /\bdamaged?\b|\blost\b|\bbroken?\b/, /\bcancel|\breschedul/, /\bahead\b|\bnotice\b/, /\bpay\b/, /\blonger\b|\bextra weeks?\b/];

export function storefrontFaqs(own: Faq[], defaults: Faq[] | null): Faq[] {
  if (!defaults) return own;
  const asked = own.map((f) => f.q.toLowerCase());
  // Ours is left out when they ask the same question, or one on the same
  // topic in their own words ("How far do you deliver?" covers "Do you
  // deliver to my area?").
  const covered = (q: string) => {
    const l = q.toLowerCase();
    if (asked.includes(l)) return true;
    const topic = FAQ_TOPICS.find((t) => t.test(l));
    return !!topic && asked.some((a) => topic.test(a));
  };
  return [...own, ...defaults.filter((d) => !covered(d.q))];
}

export type SocialKind = "instagram" | "facebook" | "google";

/**
 * A link as typed ("@totesomaha", "instagram.com/totesomaha", a full URL)
 * → a full https URL on the right site, "" for blank, or null if it isn't one.
 */
export function socialUrl(kind: SocialKind, raw: string): string | null {
  const v = (raw ?? "").trim();
  if (!v) return "";
  if ((kind === "instagram" || kind === "facebook") && /^@?[A-Za-z0-9._]{1,60}$/.test(v) && !v.includes("..") && !/\.(com|net|app)$/i.test(v)) {
    return `https://www.${kind}.com/${v.replace(/^@/, "")}`;
  }
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const ok =
    kind === "instagram"
      ? host === "instagram.com"
      : kind === "facebook"
        ? host === "facebook.com" || host === "fb.com" || host === "m.facebook.com"
        : host === "g.page" || host === "maps.app.goo.gl" || host === "goo.gl" || /^(maps\.)?google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host) || host === "search.google.com";
  if (!ok || (u.protocol !== "https:" && u.protocol !== "http:")) return null;
  u.protocol = "https:";
  const out = u.toString();
  return out.length <= (kind === "google" ? 300 : 200) ? out : null;
}
