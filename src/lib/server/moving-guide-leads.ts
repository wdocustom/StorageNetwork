import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { pushToToteOwner } from "@/lib/server/push";
import { leadPush } from "@/lib/tote-push";
import { escapeHtml } from "@/lib/emails/giftTemplates";
import { businessesForZip, citySlugForZip, coveredCities, coveredZipsAmong, resolveToteRentalCity, type CityRentalBusiness } from "@/lib/server/tote-rental-cities";
import { bookingLink, HOME_SIZES, milesBetween, pickPackage, type HomeSize } from "@/lib/moving-guides";
import { formatCents } from "@/lib/tote-business";
import zipcodes from "@/lib/zipcodes";

// ═══════════════════════════════════════════════════════════════════════════
// Leads from the moving guides. A reader enters their ZIP (and optionally
// move date, home size, name, phone):
//   • A business delivers there → the lead goes straight into that
//     business's Contacts (customer · lead, with the move details in the
//     notes), the owner gets a push and an email, and the reader gets an
//     email with the right package and a booking link.
//   • No one delivers there yet → it waits. The reader is told the nearest
//     place that does, and every engine run checks waiting leads against
//     current coverage: when a business starts delivering to their ZIP,
//     the lead is routed to it and the reader is emailed. Waiting demand
//     by city also shows on the admin page, as a recruiting map.
// ═══════════════════════════════════════════════════════════════════════════

const BASE = "https://storage-network.app";
const db = () => getServiceClient();

export interface LeadInput {
  email: string;
  zip: string;
  name?: string;
  phone?: string;
  moveDate?: string | null;
  homeSize?: HomeSize | null;
  totes?: number | null;
  guideId?: string | null;
  path?: string | null;
}

export type LeadResult =
  | {
      covered: true;
      business: { name: string; profileUrl: string; bookUrl: string };
      recommended: { name: string; totes: number; fromCents: number | null } | null;
    }
  | { covered: false; city: string | null; nearest: { city: string; slug: string; miles: number } | null };

type LeadRow = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  zip: string;
  move_date: string | null;
  home_size: string | null;
  totes: number | null;
  source_path: string | null;
  guide_id: string | null;
  token: string;
};

const sizeLabel = (s: string | null) => HOME_SIZES.find((h) => h.id === s)?.label ?? null;
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

async function guideTitle(id: string | null): Promise<string | null> {
  if (!id) return null;
  const { data } = await db().from("seo_guides").select("title").eq("id", id).maybeSingle();
  return (data?.title as string | undefined) ?? null;
}

/** Hand a lead to a business: Contacts row, push, owner email, reader email. */
async function routeLead(lead: LeadRow, biz: CityRentalBusiness & { id: string }, opts: { late: boolean }): Promise<string | null> {
  const title = await guideTitle(lead.guide_id);
  const notes = [
    opts.late ? "Asked before you delivered here; you cover their ZIP now." : null,
    title ? `From the moving guide "${title}".` : "From a Storage Network moving guide.",
    lead.move_date ? `Moving ${day(lead.move_date)}.` : null,
    lead.home_size ? `${sizeLabel(lead.home_size)}${lead.totes ? `, about ${lead.totes} totes` : ""}.` : lead.totes ? `About ${lead.totes} totes.` : null,
    `ZIP ${lead.zip}.`,
  ]
    .filter(Boolean)
    .join(" ");

  let contactId: string | null = null;
  const { count } = await db().from("tote_business_contacts").select("id", { count: "exact", head: true }).eq("business_id", biz.id);
  if ((count ?? 0) < 1000) {
    const { data } = await db()
      .from("tote_business_contacts")
      .insert({
        business_id: biz.id,
        name: (lead.name || lead.email.split("@")[0]).slice(0, 80),
        kind: "customer",
        stage: "lead",
        email: lead.email,
        phone: lead.phone,
        notes: notes.slice(0, 2000),
        next_follow_up: new Date().toISOString().slice(0, 10),
      })
      .select("id")
      .single();
    contactId = (data?.id as string | undefined) ?? null;
  }

  await pushToToteOwner(biz.id, "lead", { ...leadPush({ name: lead.name || lead.email, zip: lead.zip, totes: lead.totes, moveDate: lead.move_date }), url: "/rentals/dashboard", tag: `tote-lead-${lead.id}` });

  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const { data: owner } = await db().from("tote_businesses").select("contact_email").eq("id", biz.id).maybeSingle();
  if (owner?.contact_email) {
    await sendTransactionalEmail({
      to: owner.contact_email as string,
      subject: `New moving lead: ${lead.name || lead.email}`,
      replyTo: lead.email,
      html: emailShell(
        "A new moving lead",
        `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">${escapeHtml(notes)}</p>
        <p style="margin:0 0 8px;color:#cbd5e1;font-size:14px;">${escapeHtml(lead.name ?? "")} · ${escapeHtml(lead.email)}${lead.phone ? ` · ${escapeHtml(lead.phone)}` : ""}</p>
        <p style="margin:16px 0 0;color:#94a3b8;font-size:14px;">They're in your Contacts as a lead. Reply to this email to reach them; they've been sent your booking link.</p>`,
      ),
    }).catch((err: unknown) => console.error("[guide-leads] owner email failed:", err));
  }

  const pkg = pickPackage(biz.packages, lead.totes ?? 0);
  const book = bookingLink(biz.url, lead.source_path?.split("/").pop() || "guide", opts.late ? "moving-guides-waitlist" : "moving-guides");
  const lowest = pkg?.tiers[0]?.price_cents;
  await sendTransactionalEmail({
    to: lead.email,
    subject: opts.late ? `Moving totes now deliver to ${lead.zip}` : `Your moving totes: ${biz.name}`,
    replyTo: (owner?.contact_email as string | undefined) ?? undefined,
    html: emailShell(
      opts.late ? "Totes now deliver to you" : "Your tote plan",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">${
        opts.late
          ? `You asked about moving totes for ZIP ${escapeHtml(lead.zip)}. ${escapeHtml(biz.name)} delivers there now.`
          : `${escapeHtml(biz.name)} delivers moving totes to ZIP ${escapeHtml(lead.zip)}${biz.homeCity ? `, from ${escapeHtml(biz.homeCity)}` : ""}.`
      }</p>
      ${
        pkg
          ? `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">For your move: <strong>${escapeHtml(pkg.name)}</strong>, ${pkg.toteCount} totes${lowest ? `, from ${formatCents(lowest)}` : ""}.</p>`
          : ""
      }
      <p style="margin:24px 0;"><a href="${escapeHtml(book)}" style="display:inline-block;background:#FFC42E;color:#0E1A2B;font-weight:800;padding:12px 20px;border-radius:10px;text-decoration:none;">See dates and book</a></p>
      <p style="margin:0;color:#94a3b8;font-size:13px;">Questions? Reply to this email${owner?.contact_email ? ` to reach ${escapeHtml(biz.name)}` : ""}.</p>`,
    ),
  }).catch((err: unknown) => console.error("[guide-leads] reader email failed:", err));

  return contactId;
}

/** The nearest covered city to a ZIP, within 80 miles. */
async function nearestCovered(zip: string): Promise<{ city: string; slug: string; miles: number } | null> {
  const here = zipcodes.lookup(zip);
  if (!here) return null;
  let best: { city: string; slug: string; miles: number } | null = null;
  for (const c of await coveredCities()) {
    const mi = milesBetween({ lat: here.latitude, lng: here.longitude }, c);
    if (mi <= 80 && (!best || mi < best.miles)) best = { city: `${c.city}, ${c.stateCode}`, slug: c.slug, miles: Math.round(mi) };
  }
  return best;
}

/** Save a reader's lead and route it (validated by the caller). */
export async function captureLead(input: LeadInput): Promise<LeadResult> {
  const email = input.email.trim().toLowerCase();
  const zip = input.zip.trim();
  const citySlug = citySlugForZip(zip);
  const businesses = await businessesForZip(zip);
  const biz = businesses[0];

  // The same person and ZIP within 30 days: don't hand it over twice
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const { data: dupe } = await db().from("tote_demand_leads").select("id").eq("email", email).eq("zip", zip).gte("created_at", since).limit(1).maybeSingle();

  const { data: row, error } = dupe
    ? { data: null, error: null }
    : await db()
        .from("tote_demand_leads")
        .insert({
          email,
          name: input.name?.trim() || null,
          phone: input.phone?.trim() || null,
          zip,
          city_slug: citySlug,
          move_date: input.moveDate || null,
          home_size: input.homeSize || null,
          totes: input.totes ?? null,
          source_path: input.path?.slice(0, 200) || null,
          guide_id: input.guideId || null,
          status: biz ? "routed" : "waiting",
          business_id: biz?.id ?? null,
        })
        .select("id, email, name, phone, zip, move_date, home_size, totes, source_path, guide_id, token")
        .single();
  if (error) throw new Error(error.message);

  if (row && input.guideId) {
    const { data: g } = await db().from("seo_guides").select("leads").eq("id", input.guideId).maybeSingle();
    if (g) await db().from("seo_guides").update({ leads: ((g.leads as number) ?? 0) + 1 }).eq("id", input.guideId);
  }

  if (biz) {
    if (row) {
      const contactId = await routeLead(row as LeadRow, biz, { late: false });
      if (contactId) await db().from("tote_demand_leads").update({ contact_id: contactId }).eq("id", (row as LeadRow).id);
    }
    const pkg = pickPackage(biz.packages, input.totes ?? 0);
    return {
      covered: true,
      business: { name: biz.name, profileUrl: biz.profileUrl, bookUrl: bookingLink(biz.url, input.path?.split("/").pop() || "guide", "moving-guides") },
      recommended: pkg ? { name: pkg.name, totes: pkg.toteCount, fromCents: pkg.tiers[0]?.price_cents ?? null } : null,
    };
  }

  const city = citySlug ? resolveToteRentalCity(citySlug) : null;
  if (row) await emailWaiting(row as LeadRow, city ? `${city.city}, ${city.stateCode}` : null).catch((err: unknown) => console.error("[guide-leads] waitlist email failed:", err));
  return { covered: false, city: city ? `${city.city}, ${city.stateCode}` : null, nearest: await nearestCovered(zip) };
}

async function emailWaiting(lead: LeadRow, city: string | null) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const stop = `${BASE}/api/moving-guides/unsubscribe?t=${lead.token}`;
  await sendTransactionalEmail({
    to: lead.email,
    subject: `We'll tell you when totes deliver to ${lead.zip}`,
    headers: { "List-Unsubscribe": `<${stop}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    html: emailShell(
      "You're on the list",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">No tote rental business delivers to ZIP ${escapeHtml(lead.zip)}${city ? ` (${escapeHtml(city)})` : ""} yet. The day one does, we'll email you their booking link. That's the only email you'll get from this.</p>
      <p style="margin:16px 0 0;color:#94a3b8;font-size:13px;"><a href="${escapeHtml(stop)}" style="color:#94a3b8;">Don't email me about this</a></p>`,
    ),
  });
}

/**
 * Waiting leads whose ZIP a business now delivers to: route them. Leads
 * whose move date has passed (or older than 6 months without one) expire.
 * Returns how many were routed.
 */
export async function matchWaitingLeads(): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const stale = new Date(Date.now() - 180 * 86400000).toISOString();
  await db().from("tote_demand_leads").update({ status: "expired" }).eq("status", "waiting").lt("move_date", today);
  await db().from("tote_demand_leads").update({ status: "expired" }).eq("status", "waiting").is("move_date", null).lt("created_at", stale);

  const { data } = await db()
    .from("tote_demand_leads")
    .select("id, email, name, phone, zip, move_date, home_size, totes, source_path, guide_id, token")
    .eq("status", "waiting")
    .order("created_at", { ascending: true })
    .limit(500);
  const waiting = (data ?? []) as LeadRow[];
  if (!waiting.length) return 0;
  const covered = await coveredZipsAmong([...new Set(waiting.map((l) => l.zip))]);
  let routed = 0;
  for (const lead of waiting.filter((l) => covered.has(l.zip)).slice(0, 25)) {
    const biz = (await businessesForZip(lead.zip))[0];
    if (!biz) continue;
    // Claim it first, so an overlapping run can't send it twice
    const { data: claimed } = await db().from("tote_demand_leads").update({ status: "notified", business_id: biz.id, notified_at: new Date().toISOString() }).eq("id", lead.id).eq("status", "waiting").select("id");
    if (!claimed?.length) continue;
    const contactId = await routeLead(lead, biz, { late: true });
    if (contactId) await db().from("tote_demand_leads").update({ contact_id: contactId }).eq("id", lead.id);
    routed++;
  }
  return routed;
}

/** One-click opt-out from the waitlist email. */
export async function unsubscribeLead(token: string): Promise<boolean> {
  if (!/^[a-f0-9]{32}$/.test(token)) return false;
  const { data } = await db().from("tote_demand_leads").update({ status: "unsubscribed" }).eq("token", token).eq("status", "waiting").select("id");
  return !!data?.length;
}

/** Waiting demand per city (admin, recruiting pages). */
export async function waitingDemand(): Promise<{ city: string; slug: string; leads: number }[]> {
  const { data } = await db().from("tote_demand_leads").select("city_slug").eq("status", "waiting").limit(10000);
  const counts = new Map<string, number>();
  for (const r of (data ?? []) as { city_slug: string | null }[]) if (r.city_slug) counts.set(r.city_slug, (counts.get(r.city_slug) ?? 0) + 1);
  return [...counts.entries()]
    .map(([slug, leads]) => {
      const c = resolveToteRentalCity(slug);
      return { slug, leads, city: c ? `${c.city}, ${c.stateCode}` : slug };
    })
    .sort((a, b) => b.leads - a.leads);
}

/** Waiting leads for one city (recruiting page). */
export async function waitingDemandFor(citySlug: string): Promise<number> {
  const { count } = await db().from("tote_demand_leads").select("id", { count: "exact", head: true }).eq("status", "waiting").eq("city_slug", citySlug);
  return count ?? 0;
}
