import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { isDemoSlug } from "@/lib/tote-business";
import { personName, type Person, type Role } from "@/lib/admin-people";
import { whatNeedsYou, type Need } from "@/lib/admin-needs";
import { stepCounts, type StepCounts } from "@/lib/outreach-steps";
import { loadPeople } from "@/lib/server/admin-people";
import { listProspects } from "@/lib/server/tote-prospects";

export interface AdminOverview {
  needs: Need[];
  /** Something didn't load, so the list may be short */
  incomplete: boolean;
  people: Record<Role, number> & { all: number };
  outreach: StepCounts;
}

/** The admin home in one go. Callers check for an admin first. */
export async function adminOverview(): Promise<AdminOverview> {
  const db = getServiceClient();
  let incomplete = false;
  const rows = async <T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> => {
    const { data, error } = await q;
    if (error) {
      console.error("[Admin overview]", error.message);
      incomplete = true;
    }
    return (data ?? []) as T[];
  };
  const safe = async <T>(p: Promise<T[]>): Promise<T[]> =>
    p.catch((err) => {
      console.error("[Admin overview]", err instanceof Error ? err.message : err);
      incomplete = true;
      return [];
    });
  type App = { id: string; applicant_id: string; submitted_at: string };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());

  const [people, prospects, aff, pro, splits, affPaid, proPaid, questions, held, disputes, rentals, calls] = await Promise.all([
    safe(loadPeople()),
    safe(listProspects({ limit: 300 })),
    rows<App>(db.from("affiliate_applications").select("id, applicant_id, submitted_at").eq("status", "pending").order("submitted_at", { ascending: false })),
    rows<App>(db.from("promoter_applications").select("id, applicant_id, submitted_at").eq("status", "pending").order("submitted_at", { ascending: false })),
    rows<{ amount_cents: number }>(db.from("plan_split_payouts").select("amount_cents").eq("status", "failed")),
    rows<{ amount_cents: number }>(db.from("affiliate_payouts").select("amount_cents").eq("status", "failed")),
    rows<{ commission_cents: number }>(db.from("promoter_payouts").select("commission_cents").eq("status", "failed")),
    rows<{ id: string; last_message_at: string }>(db.from("plan_help_threads").select("id, last_message_at").eq("status", "waiting_owner").order("last_message_at")),
    rows<{ id: string }>(db.from("plan_reviews").select("id").eq("status", "held")),
    rows<{ installer_id: string | null; amount_cents: number; evidence_due_at: string | null }>(db.from("disputes").select("installer_id, amount_cents, evidence_due_at").in("status", ["needs_response", "warning_needs_response"])),
    rows<{ id: string; name: string; slug: string; status: string; created_at: string; subscription_status: string | null; max_marketing_status: string | null }>(
      db.from("tote_businesses").select("id, name, slug, status, created_at, subscription_status, max_marketing_status").order("created_at", { ascending: false }),
    ),
    rows<{ name: string; email: string | null; phone: string | null; date: string; time: string }>(
      db.from("demo_bookings").select("name, email, phone, date, time").eq("status", "confirmed").gte("date", today).order("date").order("time"),
    ),
  ]);

  const byId = new Map<string, Person>(people.map((p) => [p.id, p]));
  const who = (id: string | null) => {
    const p = id ? byId.get(id) : undefined;
    return p ? personName(p) : null;
  };
  const apps = (list: App[]) => list.map((a) => ({ id: a.id, name: who(a.applicant_id) ?? "Someone", at: a.submitted_at }));

  const needs = whatNeedsYou({
    affiliateApps: apps(aff),
    promoterApps: apps(pro),
    failedPayouts: [...splits.map((p) => ({ cents: p.amount_cents })), ...affPaid.map((p) => ({ cents: p.amount_cents })), ...proPaid.map((p) => ({ cents: p.commission_cents }))],
    questions: questions.map((q) => ({ id: q.id, at: q.last_message_at })),
    heldReviews: held.length,
    disputes: disputes.map((d) => ({ installerId: d.installer_id, name: who(d.installer_id), cents: d.amount_cents, due: d.evidence_due_at })),
    paymentLocked: people.filter((p) => p.is_suspended && p.suspension_reason === "payment").map((p) => ({ id: p.id, name: personName(p) })),
    rentals: rentals.map((r) => ({
      id: r.id,
      name: r.name,
      status: r.status,
      createdAt: r.created_at,
      pastDue: r.subscription_status === "past_due" || r.max_marketing_status === "past_due",
      demo: isDemoSlug(r.slug),
    })),
    calls: calls.map((c) => ({ name: c.name, contact: c.phone ? `tel:${c.phone}` : `mailto:${c.email ?? ""}`, date: c.date, time: c.time })),
    failedPacks: prospects.filter((p) => p.status === "failed").length,
  });

  const count = (r: Role) => people.filter((p) => p.roles.includes(r)).length;
  return {
    needs,
    incomplete,
    // Some rental businesses are set up before they have an owner
    people: { all: people.length, installer: count("installer"), rental: rentals.filter((r) => !isDemoSlug(r.slug)).length, realtor: count("realtor"), affiliate: count("affiliate"), promoter: count("promoter"), partner: count("partner") },
    outreach: stepCounts(prospects),
  };
}
