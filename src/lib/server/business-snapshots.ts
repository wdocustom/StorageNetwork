import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { isDemoSlug } from "@/lib/tote-business";
import { lastFullWeek, snapshotMetrics, type SnapshotRows } from "@/lib/business-snapshots";

// ═══════════════════════════════════════════════════════════════════════════
// Daily: for every real tote rental business,
//   • a "signup" snapshot the first day we see it (where it started), and
//   • a "weekly" snapshot of the last full week, once.
// Idempotent (unique per business, kind and start date): safe to rerun.
// ═══════════════════════════════════════════════════════════════════════════

const db = () => getServiceClient();

export async function rowsFor(businessId: string): Promise<SnapshotRows> {
  const [bookings, reviews, messages, contacts, visits, maxLeads] = await Promise.all([
    db().from("tote_business_bookings").select("created_at, status, price_cents, source, discount_code").eq("business_id", businessId).eq("is_seed", false).limit(5000),
    db().from("tote_business_reviews").select("created_at, rating").eq("business_id", businessId).limit(5000),
    db().from("tote_business_messages").select("created_at").eq("business_id", businessId).limit(5000),
    db().from("tote_business_contacts").select("created_at, updated_at, kind, stage, discount_code").eq("business_id", businessId).eq("is_seed", false).limit(5000),
    db().from("tote_business_visits").select("day, source").eq("business_id", businessId).limit(20000),
    db().from("max_leads").select("created_at, kind, status, status_at").eq("business_id", businessId).limit(5000),
  ]);
  for (const r of [bookings, reviews, messages, contacts, visits, maxLeads]) if (r.error) throw new Error(r.error.message);
  return {
    bookings: (bookings.data ?? []) as SnapshotRows["bookings"],
    reviews: (reviews.data ?? []) as SnapshotRows["reviews"],
    messages: (messages.data ?? []) as SnapshotRows["messages"],
    contacts: (contacts.data ?? []) as SnapshotRows["contacts"],
    visits: (visits.data ?? []) as SnapshotRows["visits"],
    maxLeads: (maxLeads.data ?? []) as SnapshotRows["maxLeads"],
  };
}

export async function runBusinessSnapshots(now: Date = new Date()): Promise<{ businesses: number; signup: number; weekly: number; errors: string[] }> {
  const { data, error } = await db().from("tote_businesses").select("id, slug, created_at").limit(1000);
  if (error) throw new Error(error.message);
  const businesses = (data ?? []).filter((b) => !isDemoSlug(b.slug as string));
  const week = lastFullWeek(now);
  const today = now.toISOString().slice(0, 10);
  const tomorrow = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
  const { data: have } = await db().from("tote_business_snapshots").select("business_id, kind, period_start").in("kind", ["signup", "weekly"]);
  const has = new Set((have ?? []).map((s) => `${s.business_id}|${s.kind}|${s.kind === "signup" ? "" : s.period_start}`));

  let signup = 0;
  let weekly = 0;
  const errors: string[] = [];
  for (const b of businesses) {
    const id = b.id as string;
    const needSignup = !has.has(`${id}|signup|`);
    // Weekly only once the business existed for that whole week's end
    const needWeekly = !has.has(`${id}|weekly|${week.start}`) && (b.created_at as string).slice(0, 10) < week.end;
    if (!needSignup && !needWeekly) continue;
    try {
      const rows = await rowsFor(id);
      const created = (b.created_at as string).slice(0, 10);
      const inserts = [];
      if (needSignup) inserts.push({ business_id: id, kind: "signup", period_start: created, period_end: today, metrics: snapshotMetrics(rows, created, tomorrow) });
      if (needWeekly) inserts.push({ business_id: id, kind: "weekly", period_start: week.start, period_end: week.end, metrics: snapshotMetrics(rows, week.start, week.end) });
      const { error: insErr } = await db().from("tote_business_snapshots").upsert(inserts, { onConflict: "business_id,kind,period_start", ignoreDuplicates: true });
      if (insErr) throw new Error(insErr.message);
      if (needSignup) signup++;
      if (needWeekly) weekly++;
    } catch (err) {
      errors.push(`${b.slug}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  console.log(JSON.stringify({ tag: "business-snapshots", businesses: businesses.length, signup, weekly, errors: errors.length }));
  return { businesses: businesses.length, signup, weekly, errors };
}
