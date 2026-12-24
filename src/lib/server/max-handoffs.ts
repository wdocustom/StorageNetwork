import "server-only";
import zipcodes from "@/lib/zipcodes";
import type { PlanBill } from "@/lib/plan-bill";
import { BILL_COLUMNS, planBill, type BillRow } from "@/lib/server/plan-bill";
import { getServiceClient } from "@/lib/supabase-server";
import { pushToToteOwner } from "@/lib/server/push";
import { escapeHtml } from "@/lib/emails/giftTemplates";
import { formatCents } from "@/lib/tote-business";
import { pickPackage } from "@/lib/moving-guides";
import { matchFind, socialHandle } from "@/lib/max-leads";
import { listingById } from "@/lib/server/tote-rental-cities";
import { distanceFeeSummary, readDistanceFees } from "@/lib/tote-distance-fees";
import { bookingLink, realtorGiftsLink, serviceArea, type MaxBusiness } from "@/lib/server/max-leads/engine";
import { handoffLines, handoffSubject, sourceName, type Handoff, type HandoffStatus } from "@/lib/max-handoffs";

// ═══════════════════════════════════════════════════════════════════════════
// Storing the finder's hand-offs and telling the business (see
// src/lib/max-handoffs.ts). Businesses on Storage Network: a Contacts row,
// a push and an email. Outside clients: an email and their private page
// (/max/<token>). Resending the same key updates the hand-off; when someone
// planning ahead becomes ready, the business hears about it again.
// ═══════════════════════════════════════════════════════════════════════════

const BASE = "https://storage-network.app";
const DAY = 86400000;
const db = () => getServiceClient();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const clientLink = (token: string) => `${BASE}/max/${token}`;

export type HandoffResult = { key: string; result: "added" | "updated" | "no_business" | "bad_input"; id?: string; error?: string };

type BizRow = { id: string; name: string; slug: string; max_only: boolean; external_url: string | null; max_from_cents: number | null; max_link_token: string; contact_email: string | null };

/** Whose customer: the business of the find it came from, the one named, or the one delivering to the ZIP. */
async function resolveBusiness(h: Handoff, businesses: MaxBusiness[]): Promise<MaxBusiness | null> {
  const byId = new Map(businesses.map((b) => [b.id, b]));
  if (h.leadId) {
    const { data } = await db().from("max_leads").select("business_id").eq("id", h.leadId).maybeSingle();
    const b = data ? byId.get(data.business_id as string) : undefined;
    if (b) return b;
  }
  if (h.businessId && byId.has(h.businessId)) return byId.get(h.businessId)!;
  if (h.zip) {
    const m = matchFind({ zip: h.zip, city: null, state: null }, businesses.map(serviceArea), (z) => !!zipcodes.lookup(z));
    if (m) return byId.get(m.businessId) ?? null;
  }
  return null;
}

/** Store a batch of hand-offs (checked by the caller) and notify each business. */
export async function saveHandoffs(handoffs: Handoff[], businesses: MaxBusiness[]): Promise<HandoffResult[]> {
  const out: HandoffResult[] = [];
  for (const h of handoffs) {
    const b = await resolveBusiness(h, businesses);
    if (!b) {
      out.push({ key: h.externalKey, result: "no_business" });
      continue;
    }
    const fields = {
      max_lead_id: h.leadId,
      readiness: h.readiness,
      name: h.name,
      email: h.email,
      phone: h.phone,
      source: h.source,
      handle: h.handle,
      profile_url: h.profileUrl,
      conversation_url: h.conversationUrl,
      contact_by: h.contactBy,
      zip: h.zip,
      to_zip: h.toZip,
      move_date: h.moveDate,
      home_size: h.homeSize,
      totes: h.totes,
      worries: h.worries,
      summary: h.summary,
      audience: h.audience,
      updated_at: new Date().toISOString(),
    };
    const { data: prior } = await db().from("max_handoffs").select("id, readiness, contact_id").eq("business_id", b.id).eq("external_key", h.externalKey).maybeSingle();
    if (prior) {
      const nowReady = prior.readiness === "planning" && h.readiness === "ready";
      // Keep what the finder didn't resend
      const patch = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null && !(Array.isArray(v) && !v.length)));
      await db().from("max_handoffs").update(patch).eq("id", prior.id);
      if (nowReady) await notify(prior.id as string, b.id, true);
      out.push({ key: h.externalKey, result: "updated", id: prior.id as string });
      continue;
    }
    const { data, error } = await db()
      .from("max_handoffs")
      .insert({ ...fields, business_id: b.id, external_key: h.externalKey })
      .select("id")
      .single();
    if (error || !data) {
      // A resend racing the first: treat as updated
      if (error?.code === "23505") out.push({ key: h.externalKey, result: "updated" });
      else out.push({ key: h.externalKey, result: "bad_input", error: "Couldn't save it. Send it again later." });
      continue;
    }
    if (h.leadId) await db().from("max_leads").update({ status: "contacted", status_at: new Date().toISOString() }).eq("id", h.leadId).eq("status", "new");
    await notify(data.id as string, b.id, false);
    out.push({ key: h.externalKey, result: "added", id: data.id as string });
  }
  return out;
}

type Row = {
  id: string;
  readiness: "ready" | "planning";
  name: string | null;
  email: string | null;
  phone: string | null;
  source: string | null;
  handle: string | null;
  profile_url: string | null;
  conversation_url: string | null;
  contact_by: Handoff["contactBy"];
  zip: string | null;
  to_zip: string | null;
  move_date: string | null;
  home_size: Handoff["homeSize"];
  totes: number | null;
  worries: Handoff["worries"];
  summary: string | null;
  audience: string | null;
  contact_id: string | null;
  status: HandoffStatus;
  created_at: string;
};
const ROW = "id, readiness, name, email, phone, source, handle, profile_url, conversation_url, contact_by, zip, to_zip, move_date, home_size, totes, worries, summary, audience, contact_id, status, created_at";

const asHandoff = (r: Row) => ({
  email: r.email,
  phone: r.phone,
  handle: r.handle,
  source: r.source,
  contactBy: r.contact_by,
  moveDate: r.move_date,
  zip: r.zip,
  toZip: r.to_zip,
  homeSize: r.home_size,
  totes: r.totes,
  worries: r.worries ?? [],
  readiness: r.readiness,
  name: r.name,
  audience: r.audience,
});

const td = "padding:6px 12px 6px 0;vertical-align:top;font-size:14px;";
const button = (href: string, label: string) =>
  `<a href="${escapeHtml(href)}" style="display:inline-block;background:#FFC42E;color:#0E1A2B;font-weight:800;padding:12px 20px;border-radius:10px;text-decoration:none;margin:0 8px 8px 0;">${escapeHtml(label)}</a>`;

/** Tell the business: Contacts and a push (on Storage Network), and an email (everyone). */
async function notify(id: string, businessId: string, nowReady: boolean): Promise<void> {
  const [{ data: row }, { data: biz }] = await Promise.all([
    db().from("max_handoffs").select(ROW).eq("id", id).single(),
    db().from("tote_businesses").select("id, name, slug, max_only, external_url, max_from_cents, max_link_token, contact_email").eq("id", businessId).single(),
  ]);
  if (!row || !biz) return;
  const r = row as Row;
  const b = biz as BizRow;
  const h = asHandoff(r);

  let suggested: { name: string; totes: number; from: string | null } | null = null;
  if (!b.max_only && r.totes) {
    const l = await listingById(b.id);
    const p = l ? pickPackage(l.packages, r.totes) : null;
    if (p) suggested = { name: p.name, totes: p.toteCount, from: p.tiers[0] ? formatCents(p.tiers[0].price_cents) : null };
  }
  const lines = handoffLines(h, suggested);
  const subject = handoffSubject(h, nowReady);
  const where = sourceName(r.source);

  if (!b.max_only) {
    if (!r.contact_id) {
      const { count } = await db().from("tote_business_contacts").select("id", { count: "exact", head: true }).eq("business_id", b.id);
      if ((count ?? 0) < 1000) {
        const notes = [`From MAX with Marketing (${r.readiness === "ready" ? "ready to book" : "planning ahead"}).`, ...lines.map((l) => `${l.label}: ${l.value}`), r.summary, r.conversation_url ? `Conversation: ${r.conversation_url}` : null]
          .filter(Boolean)
          .join("\n");
        const { data } = await db()
          .from("tote_business_contacts")
          .insert({
            business_id: b.id,
            name: (r.name || r.handle || r.email?.split("@")[0] || "Moving lead").slice(0, 80),
            kind: "customer",
            stage: "lead",
            email: r.email,
            phone: r.phone,
            notes: notes.slice(0, 2000),
            next_follow_up: new Date().toISOString().slice(0, 10),
          })
          .select("id")
          .single();
        if (data?.id) await db().from("max_handoffs").update({ contact_id: data.id }).eq("id", id);
      }
    }
    await pushToToteOwner(b.id, "lead", {
      title: subject,
      body: [r.phone || r.email || (r.handle && where ? `${r.handle} on ${where}` : r.handle), r.totes ? `about ${r.totes} totes` : null, r.zip ? `ZIP ${r.zip}` : null].filter(Boolean).join(", "),
      url: "/rentals/dashboard",
      tag: `max-handoff-${id}`,
    });
  }

  if (b.contact_email) {
    const intro =
      r.readiness === "planning"
        ? "They're planning a move and happy to hear from you. We'll keep in touch with them and let you know when they're ready to book."
        : nowReady
          ? "They were planning ahead and just told us they're ready. Reach out today."
          : "We talked with them and they're ready for totes. Reach out today while they're ready.";
    const rows = lines.map((l) => `<tr><td style="${td}color:#94a3b8;white-space:nowrap;">${escapeHtml(l.label)}</td><td style="${td}color:#f1f5f9;">${escapeHtml(l.value)}</td></tr>`).join("");
    const buttons = [
      r.conversation_url ? button(r.conversation_url, "See the conversation") : r.profile_url ? button(r.profile_url, "See their profile") : "",
      b.max_only ? button(clientLink(b.max_link_token), "See all your leads") : button(`${BASE}/rentals/dashboard`, "Open your dashboard"),
    ].join("");
    const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
    await sendTransactionalEmail({
      to: b.contact_email,
      subject,
      replyTo: r.email ?? undefined,
      html: emailShell(
        r.readiness === "planning" ? "Planning a move" : "Ready to book",
        `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">${escapeHtml(intro)}</p>
<table role="presentation" style="border-collapse:collapse;margin:0 0 16px;">${rows}</table>
${r.summary ? `<p style="margin:0 0 20px;color:#e2e8f0;font-size:15px;white-space:pre-line;"><strong>What we learned:</strong> ${escapeHtml(r.summary)}</p>` : ""}
<p style="margin:0 0 12px;">${buttons}</p>
<p style="margin:0;color:#94a3b8;font-size:13px;">${r.email ? `Reply to this email to reach ${escapeHtml(r.name || "them")} directly.` : "Reach them the way they asked, above."}${b.max_only ? "" : " They're also in your Contacts."}</p>`,
      ),
    }).catch((err: unknown) => console.error("[max-handoffs] email failed:", err));
  }
  await db().from("max_handoffs").update({ notified_at: new Date().toISOString() }).eq("id", id);
}

// ── What the business sees ───────────────────────────────────────────────

export interface HandoffView {
  id: string;
  createdAt: string;
  readiness: "ready" | "planning";
  status: HandoffStatus;
  name: string | null;
  email: string | null;
  phone: string | null;
  profileUrl: string | null;
  conversationUrl: string | null;
  summary: string | null;
  lines: { label: string; value: string }[];
}

export const toView = (r: Row): HandoffView => ({
  id: r.id,
  createdAt: r.created_at,
  readiness: r.readiness,
  status: r.status,
  name: r.name || r.handle,
  email: r.email,
  phone: r.phone,
  profileUrl: r.profile_url,
  conversationUrl: r.conversation_url,
  summary: r.summary,
  lines: handoffLines(asHandoff(r)),
});

/** A business's hand-offs, newest first (last 120 days). */
export async function handoffsFor(businessId: string, now: Date = new Date()): Promise<HandoffView[]> {
  const { data } = await db()
    .from("max_handoffs")
    .select(ROW)
    .eq("business_id", businessId)
    .gte("created_at", new Date(now.getTime() - 120 * DAY).toISOString())
    .order("created_at", { ascending: false })
    .limit(200);
  return ((data ?? []) as Row[]).map(toView);
}

export async function setHandoffStatus(businessId: string, id: string, status: HandoffStatus): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const { data } = await db().from("max_handoffs").update({ status, status_at: new Date().toISOString() }).eq("id", id).eq("business_id", businessId).select("id");
  return !!data?.length;
}

// ── An outside client's private page (/max/<token>) ──────────────────────

export async function clientBusiness(token: string): Promise<{ id: string; name: string; active: boolean; status: string; comped: boolean; hasBilling: boolean } | null> {
  if (!UUID.test(token)) return null;
  const { data } = await db()
    .from("tote_businesses")
    .select("id, name, max_marketing_status, max_comped, stripe_customer_id")
    .eq("max_link_token", token)
    .eq("max_only", true)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id as string,
    name: data.name as string,
    active: ["active", "trialing"].includes(data.max_marketing_status as string),
    status: (data.max_marketing_status as string) ?? "none",
    comped: !!data.max_comped,
    hasBilling: !!data.stripe_customer_id,
  };
}

export interface ClientPage {
  name: string;
  active: boolean;
  status: string;
  comped: boolean;
  hasBilling: boolean;
  week: { found: number; reached: number; handedOff: number };
  handoffs: HandoffView[];
}

export async function clientPage(token: string, now: Date = new Date()): Promise<ClientPage | null> {
  const biz = await clientBusiness(token);
  if (!biz) return null;
  const weekAgo = new Date(now.getTime() - 7 * DAY).toISOString();
  const [found, reached, handoffs] = await Promise.all([
    db().from("max_leads").select("id", { count: "exact", head: true }).eq("business_id", biz.id).gte("created_at", weekAgo),
    db().from("max_leads").select("id", { count: "exact", head: true }).eq("business_id", biz.id).gte("replied_at", weekAgo),
    handoffsFor(biz.id, now),
  ]);
  return {
    name: biz.name,
    active: biz.active,
    status: biz.status,
    comped: biz.comped,
    hasBilling: biz.hasBilling,
    week: { found: found.count ?? 0, reached: reached.count ?? 0, handedOff: handoffs.filter((h) => h.createdAt >= weekAgo).length },
    handoffs,
  };
}

/** What a client pays, for their page */
export async function clientBill(token: string): Promise<PlanBill | null> {
  const { data } = await db().from("tote_businesses").select(BILL_COLUMNS).eq("max_link_token", token).eq("max_only", true).maybeSingle();
  return data ? planBill(data as unknown as BillRow) : null;
}

/** Exposed for the areas feed: what the finder may tell people about each business. */
export async function businessFacts(businesses: MaxBusiness[]) {
  const out = [];
  for (const b of businesses) {
    const l = b.max_only ? null : await listingById(b.id);
    // Outside clients: what we keep for them (their packages and their terms as questions and answers)
    const { data } = await db()
      .from("tote_businesses")
      .select("distance_fees, max_from_cents, min_notice_days, faqs, tote_business_packages ( name, description, tote_count, pricing_tiers, active, sort_order )")
      .eq("id", b.id)
      .maybeSingle<Record<string, unknown>>();
    const delivery = distanceFeeSummary(readDistanceFees(data?.distance_fees), formatCents);
    // Not live yet (or an outside client): the packages and terms we keep for them
    const own = ((l ? null : data?.tote_business_packages) ?? []) as { name: string; description: string | null; tote_count: number; pricing_tiers: { duration_days: number; price_cents: number }[]; active: boolean; sort_order: number | null }[];
    const ownPackages = own
      .filter((p) => p.active)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((p) => ({ name: p.name, totes: p.tote_count, prices: (p.pricing_tiers ?? []).map((t) => ({ days: t.duration_days, price: formatCents(t.price_cents) })), ...(p.description ? { includes: p.description } : {}) }));
    const faqs = ((data?.faqs ?? []) as { q?: unknown; a?: unknown }[]).filter((f) => typeof f?.q === "string" && typeof f?.a === "string") as { q: string; a: string }[];
    out.push({
      businessId: b.id,
      name: l?.name ?? b.name,
      link: bookingLink(b),
      // How comments name them: the handle tags them on its own platform
      instagram: socialHandle(b.instagram_url),
      facebook: socialHandle(b.facebook_url),
      // Closing gifts for realtors: the listing template to use, and the page to
      // send a listing agent in DMs (names this business, with its prices)
      realtorGifts: !b.max_only && !!b.realtor_gifts_opt_in,
      ...(!b.max_only && b.realtor_gifts_opt_in ? { realtorLink: realtorGiftsLink(b.slug) } : {}),
      city: b.city,
      state: b.state,
      phone: b.contact_phone,
      zips: [...(b.service_zips ?? [])].sort(),
      packages: l ? l.packages.map((p) => ({ name: p.name, totes: p.toteCount, prices: p.tiers.map((t) => ({ days: t.duration_days, price: formatCents(t.price_cents) })) })) : ownPackages,
      // Delivery charges by distance ("Free delivery within 30 miles. More than 30 miles: $30.")
      ...(delivery ? { delivery } : {}),
      // Their delivery fees, extras and rules, for answering questions
      ...(faqs.length ? { faqs } : {}),
      fromPrice: l?.fromCents != null ? formatCents(l.fromCents) : data?.max_from_cents != null ? formatCents(data.max_from_cents as number) : null,
      minNoticeDays: l?.minNoticeDays ?? (data?.min_notice_days as number | null | undefined) ?? null,
      rating: l?.rating ?? null,
    });
  }
  return out;
}
