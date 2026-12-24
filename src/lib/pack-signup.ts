// ═══════════════════════════════════════════════════════════════════════════
// A lead pack carried into signup (/rentals/join?pack=<token>): the pack's
// packages become the new business's packages, and its partners become
// contacts in Sales with a follow-up date each. Nobody is contacted.
// ═══════════════════════════════════════════════════════════════════════════

import { packPackages, type LeadPack } from "@/lib/lead-pack";
import { normalizeContact, type ContactKind, type SalesContact } from "@/lib/tote-sales";
import type { PricingTier } from "@/lib/tote-business";

/** "1 Week" → 7, "per 2 weeks" → 14, "10 days" → 10. Anything else: a week. */
export function periodDays(period: string | null): number {
  const m = /(\d+)?\s*(day|week|month)s?\b/i.exec(period ?? "");
  if (!m) return 7;
  const days = (m[1] ? Number(m[1]) : 1) * { day: 1, week: 7, month: 30 }[m[2].toLowerCase() as "day" | "week" | "month"];
  return days >= 1 && days <= 90 ? days : 7;
}

export interface PackPackageRow {
  name: string;
  description: string | null;
  tote_count: number;
  dolly_count: number;
  pricing_tiers: PricingTier[];
}

/** The packages the pack page showed. The same package at two lengths becomes one with two prices. */
export function packPackageRows(pack: LeadPack): PackPackageRow[] {
  const rows = new Map<string, PackPackageRow>();
  for (const p of packPackages(pack)) {
    const key = `${p.name.toLowerCase()}|${p.totes}`;
    const tier = { duration_days: periodDays(p.period), price_cents: p.price_cents };
    const row = rows.get(key);
    if (!row) rows.set(key, { name: p.name, description: p.description ?? null, tote_count: p.totes, dolly_count: p.dollies ?? 0, pricing_tiers: [tier] });
    else if (!row.pricing_tiers.some((t) => t.duration_days === tier.duration_days)) {
      row.pricing_tiers = [...row.pricing_tiers, tier].sort((a, b) => a.duration_days - b.duration_days);
    }
  }
  return [...rows.values()];
}

/** What a pack's group of partners is, in Sales */
export function groupKind(title: string): ContactKind {
  const t = title.toLowerCase();
  if (/real estate|realt|listing agent|\bagents?\b/.test(t)) return "realtor";
  if (/apartment|student housing|property manag|leasing/.test(t)) return "apartment";
  if (/\bmov(er|ers|es|ing)\b|labor/.test(t)) return "mover";
  if (/storage/.test(t)) return "storage";
  if (/school|campus|universit/.test(t)) return "school";
  return "other";
}

export const FOLLOW_UPS_PER_DAY = 5;

/** The nth weekday from a date (0: that day, or the Monday after a weekend) */
function weekdayFrom(today: string, n: number): string {
  const d = new Date(`${today}T12:00:00Z`);
  const skipWeekend = () => {
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  };
  skipWeekend();
  for (let i = 0; i < n; i++) {
    d.setUTCDate(d.getUTCDate() + 1);
    skipWeekend();
  }
  return d.toISOString().slice(0, 10);
}

/**
 * The pack's partners as Sales contacts, five follow-ups per weekday, the
 * ones with a phone or email first. Moving posts aren't contacts and stay on
 * the pack page.
 */
export function packContacts(pack: LeadPack, today: string): Omit<SalesContact, "id" | "updated_at">[] {
  const seen = new Set<string>();
  const leads = pack.groups
    .flatMap((g) => g.leads.map((l) => ({ g, l })))
    .filter(({ l }) => {
      const key = `${l.name.toLowerCase()}|${(l.url ?? "").toLowerCase()}`;
      return !seen.has(key) && !!seen.add(key);
    })
    .sort((a, b) => Number(!!(b.l.phone || b.l.email)) - Number(!!(a.l.phone || a.l.email)));
  const out: Omit<SalesContact, "id" | "updated_at">[] = [];
  for (const { g, l } of leads) {
    const base = {
      name: l.name,
      kind: groupKind(g.title),
      stage: "lead" as const,
      next_follow_up: weekdayFrom(today, Math.floor(out.length / FOLLOW_UPS_PER_DAY)),
      notes: [`From your lead pack: ${g.title}`, l.area, l.note, l.url, l.instagram].filter(Boolean).join("\n"),
    };
    // Sales is stricter about lengths than the pack: drop a contact detail before dropping the contact
    const email = l.email && l.email.length <= 120 ? l.email : null;
    const phone = l.phone && l.phone.length <= 30 ? l.phone : null;
    const c = normalizeContact({ ...base, email, phone });
    const kept = c.ok ? c : normalizeContact(base);
    if (kept.ok) out.push(kept.row);
  }
  return out;
}
