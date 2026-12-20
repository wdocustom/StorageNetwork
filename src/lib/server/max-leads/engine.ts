import "server-only";
import zipcodes from "zipcodes";
import { getServiceClient } from "@/lib/supabase-server";
import { isDemoSlug, storefrontUrl } from "@/lib/tote-business";
import { sendTransactionalEmail } from "@/lib/emails/core";
import { escapeHtml } from "@/lib/emails/giftTemplates";
import { pushToToteOwner } from "@/lib/server/push";
import {
  AGENT_COOLDOWN_DAYS,
  DAILY_CAP,
  agentDrafts,
  canonicalPostUrl,
  cityKey,
  matchPost,
  pickAgentLeads,
  postReply,
  scorePost,
  type AgentLead,
  type MaxLeadKind,
  type RawPost,
  type ServiceArea,
} from "@/lib/max-leads";
import { listingsProvider, type ListingsProvider } from "./listings";
import { fetchRedditPosts, redditEnabled } from "./reddit";

// ═══════════════════════════════════════════════════════════════════════════
// MAX Marketing lead engine. Runs hourly (/api/cron/max-leads); each
// business is scanned for listing agents once a day and for moving posts
// every few hours. Only live businesses with MAX Marketing on, only inside
// the ZIPs they deliver to. Idempotent: leads are unique per business and
// source (listing id, post URL), so a rerun adds nothing new.
//
// dryRun: fetch, match and draft, but write nothing and send nothing; the
// summary lists what would have happened.
// ═══════════════════════════════════════════════════════════════════════════

const db = () => getServiceClient();
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const LISTINGS_EVERY = 20 * HOUR;
const POSTS_EVERY = 3 * HOUR;
const MAIN = "https://storage-network.app";
const GIFTS_URL = `${MAIN}/realtors/join`;

export interface MaxBusiness {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  state: string | null;
  home_zip: string | null;
  service_zips: string[];
  service_radius_miles: number | null;
  contact_email: string | null;
  contact_phone: string | null;
  realtor_gifts_opt_in: boolean;
  max_leads_auto_send: boolean;
  max_listings_scanned_at: string | null;
  max_posts_scanned_at: string | null;
}

const BIZ_COLUMNS =
  "id, name, slug, city, state, home_zip, service_zips, service_radius_miles, contact_email, contact_phone, realtor_gifts_opt_in, max_leads_auto_send, max_listings_scanned_at, max_posts_scanned_at";

/** Live, real businesses with MAX Marketing on and somewhere to deliver */
export async function maxBusinesses(onlyId?: string): Promise<MaxBusiness[]> {
  let q = db().from("tote_businesses").select(BIZ_COLUMNS).eq("status", "live").in("max_marketing_status", ["active", "trialing"]);
  if (onlyId) q = q.eq("id", onlyId);
  const { data, error } = await q.limit(500);
  if (error) throw new Error(error.message);
  return ((data ?? []) as MaxBusiness[]).filter((b) => !isDemoSlug(b.slug) && (b.service_zips ?? []).length > 0);
}

const isZip = (z: string) => !!zipcodes.lookup(z);

/** A business's ZIPs and the cities they're in */
export function serviceArea(b: Pick<MaxBusiness, "id" | "service_zips" | "home_zip">): ServiceArea {
  const cities = new Map<string, number>();
  for (const z of b.service_zips ?? []) {
    const info = zipcodes.lookup(z);
    if (info) cities.set(cityKey(info.city, info.state), (cities.get(cityKey(info.city, info.state)) ?? 0) + 1);
  }
  const home = b.home_zip ? zipcodes.lookup(b.home_zip) : null;
  return { businessId: b.id, zips: new Set(b.service_zips ?? []), cities, homeCity: home ? cityKey(home.city, home.state) : null };
}

/** Its biggest cities (most covered ZIPs), home city first: where to look for posts */
function topCities(b: MaxBusiness, n = 3): { city: string; state: string }[] {
  const count = new Map<string, { city: string; state: string; n: number }>();
  for (const z of b.service_zips ?? []) {
    const info = zipcodes.lookup(z);
    if (!info) continue;
    const k = cityKey(info.city, info.state);
    const c = count.get(k) ?? { city: info.city, state: info.state, n: 0 };
    c.n++;
    count.set(k, c);
  }
  const home = b.home_zip ? zipcodes.lookup(b.home_zip) : null;
  const homeKey = home ? cityKey(home.city, home.state) : null;
  return [...count.entries()]
    .sort(([ka, a], [kb, bb]) => Number(kb === homeKey) - Number(ka === homeKey) || bb.n - a.n)
    .slice(0, n)
    .map(([, c]) => ({ city: c.city, state: c.state }));
}

const startOfDay = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();

async function createdToday(businessId: string, kind: MaxLeadKind, now: Date): Promise<number> {
  const { count } = await db().from("max_leads").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("kind", kind).gte("created_at", startOfDay(now));
  return count ?? 0;
}

async function suppressed(emails: string[]): Promise<Set<string>> {
  if (!emails.length) return new Set();
  const { data } = await db().from("email_suppressions").select("email").in("email", emails);
  return new Set((data ?? []).map((r) => r.email as string));
}

const log = (event: string, data: Record<string, unknown>) => console.log(JSON.stringify({ tag: "max-leads", event, ...data }));

// ── Listing agents ───────────────────────────────────────────────────────

export interface ListingRunResult {
  businessId: string;
  fetched: number;
  created: number;
  sent: number;
  skipped: Record<string, number>;
  wouldCreate?: { agent: string; brokerage: string | null; listing: string }[];
}

export async function runListingAgents(b: MaxBusiness, provider: ListingsProvider, opts: { dryRun: boolean; now: Date }): Promise<ListingRunResult> {
  const { now, dryRun } = opts;
  const home = zipcodes.lookup(b.home_zip ?? b.service_zips[0]);
  if (!home) return { businessId: b.id, fetched: 0, created: 0, sent: 0, skipped: { noHomeZip: 1 } };
  const since = b.max_listings_scanned_at ? Math.min(7, Math.max(1, (now.getTime() - new Date(b.max_listings_scanned_at).getTime()) / DAY)) : 7;
  const listings = await provider.fetchNewListings({ lat: home.latitude, lng: home.longitude, radiusMiles: b.service_radius_miles ?? 25, days: since });

  const cooldownFrom = new Date(now.getTime() - AGENT_COOLDOWN_DAYS * DAY).toISOString();
  const { data: recent } = await db().from("max_leads").select("agent_key").eq("business_id", b.id).eq("kind", "listing_agent").gte("created_at", cooldownFrom).not("agent_key", "is", null);
  const recentKeys = new Set((recent ?? []).map((r) => r.agent_key as string));
  const room = DAILY_CAP.listing_agent - (await createdToday(b.id, "listing_agent", now));
  const pick = pickAgentLeads(listings, new Set(b.service_zips), recentKeys, room);
  const optedOut = await suppressed(pick.leads.map((a) => a.email).filter((e): e is string => !!e));
  const leads = pick.leads.filter((a) => !a.email || !optedOut.has(a.email));
  const skipped: Record<string, number> = { ...pick.skipped, optedOut: pick.leads.length - leads.length };

  if (dryRun) {
    return {
      businessId: b.id,
      fetched: listings.length,
      created: 0,
      sent: 0,
      skipped,
      wouldCreate: leads.map((a) => ({ agent: a.name, brokerage: a.brokerage, listing: a.listings[0].address })),
    };
  }

  let created = 0;
  let sent = 0;
  for (const a of leads) {
    const lead = await saveAgentLead(b, a, provider.name);
    if (!lead) continue;
    created++;
    if (b.max_leads_auto_send && lead.agent_email) {
      const r = await sendAgentEmail(b, lead);
      if (r.ok) sent++;
    }
  }
  if (created) {
    await pushToToteOwner(b.id, "lead", {
      title: `Tote leads: ${created} new listing agent${created === 1 ? "" : "s"}`,
      body: sent ? `Emailed ${sent}. See them in Sales.` : "Drafts are ready in Sales.",
      url: "/rentals/dashboard",
      tag: `max-listing-${b.id}`,
    });
  }
  return { businessId: b.id, fetched: listings.length, created, sent, skipped };
}

const street = (address: string) => address.split(",")[0].trim() || address;

type AgentLeadRow = { id: string; token: string; agent_email: string | null; agent_name: string | null; draft_subject: string | null; draft_email: string | null; contact_id: string | null };

async function saveAgentLead(b: MaxBusiness, a: AgentLead, source: string): Promise<AgentLeadRow | null> {
  const newest = a.listings[0];
  const city = newest.city ?? b.city;
  const drafts = agentDrafts({
    agentName: a.name,
    street: street(newest.address),
    city,
    listingCount: a.listings.length,
    businessName: b.name,
    phone: b.contact_phone,
    storefrontUrl: storefrontUrl(b.slug),
    giftsOn: b.realtor_gifts_opt_in,
    giftsUrl: GIFTS_URL,
  });
  const contactId = await upsertAgentContact(b.id, a, newest);
  const { data, error } = await db()
    .from("max_leads")
    .upsert(
      {
        business_id: b.id,
        kind: "listing_agent",
        source,
        source_key: `${source}:${newest.id}`,
        agent_key: a.key,
        agent_name: a.name,
        agent_email: a.email,
        agent_phone: a.phone,
        agent_url: a.url,
        brokerage: a.brokerage,
        listing_address: newest.address,
        listed_on: newest.listedOn,
        matched_zip: newest.zip,
        matched_city: city,
        contact_id: contactId,
        draft_subject: drafts.subject,
        draft_email: drafts.email,
        draft_social: drafts.social,
      },
      { onConflict: "business_id,kind,source_key", ignoreDuplicates: true }
    )
    .select("id, token, agent_email, agent_name, draft_subject, draft_email, contact_id")
    .maybeSingle();
  if (error) {
    log("save_error", { businessId: b.id, error: error.message });
    return null;
  }
  return (data as AgentLeadRow | null) ?? null;
}

/** The agent in the business's Sales contacts: added, or the new listing noted on an existing one */
async function upsertAgentContact(businessId: string, a: AgentLead, newest: AgentLead["listings"][number]): Promise<string | null> {
  const note = `Just listed ${newest.address}${newest.listedOn ? ` (${newest.listedOn})` : ""}. Found by MAX Marketing.`;
  let q = db().from("tote_business_contacts").select("id, notes").eq("business_id", businessId);
  q = a.email ? q.eq("email", a.email) : q.ilike("name", a.name).eq("kind", "realtor");
  const { data: found } = await q.limit(1).maybeSingle();
  if (found) {
    const notes = (found.notes as string | null) ?? "";
    if (!notes.includes(newest.address)) {
      await db().from("tote_business_contacts").update({ notes: `${notes}\n${note}`.trim().slice(0, 2000), updated_at: new Date().toISOString() }).eq("id", found.id);
    }
    return found.id as string;
  }
  const { count } = await db().from("tote_business_contacts").select("id", { count: "exact", head: true }).eq("business_id", businessId);
  if ((count ?? 0) >= 1000) return null;
  const { data } = await db()
    .from("tote_business_contacts")
    .insert({ business_id: businessId, name: a.name.slice(0, 80), company: a.brokerage?.slice(0, 80) ?? null, kind: "realtor", stage: "lead", email: a.email, phone: a.phone?.slice(0, 30) ?? null, notes: note, source: "just_listed_agent" })
    .select("id")
    .single();
  return (data?.id as string) ?? null;
}

// ── Sending the agent email ──────────────────────────────────────────────

const linkify = (html: string) => html.replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:#1d4ed8;">${u}</a>`);

/** The owner's draft, sent to the agent: from the business, replies to the business */
export async function sendAgentEmail(
  b: Pick<MaxBusiness, "id" | "name" | "city" | "state" | "contact_email">,
  lead: AgentLeadRow,
  edited?: { subject: string; body: string }
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!lead.agent_email) return { ok: false, error: "There's no email for this agent." };
  const subject = (edited?.subject ?? lead.draft_subject ?? "").trim().slice(0, 150);
  const body = (edited?.body ?? lead.draft_email ?? "").trim().slice(0, 5000);
  if (!subject || !body) return { ok: false, error: "Write a subject and a message first." };
  const unsubscribe = `${MAIN}/api/max-leads/unsubscribe?t=${lead.token}`;
  const where = [b.city, b.state].filter(Boolean).join(", ");
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:24px;font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.6;color:#111827;background:#ffffff;">
<div style="max-width:560px;">
${body.split(/\n{2,}/).map((p) => `<p style="margin:0 0 16px;">${linkify(escapeHtml(p).replace(/\n/g, "<br>"))}</p>`).join("\n")}
<p style="margin:32px 0 0;font-size:12px;color:#6b7280;">${escapeHtml(b.name)}${where ? `, ${escapeHtml(where)}` : ""}. You're getting this because you listed a home in our area. <a href="${unsubscribe}" style="color:#6b7280;">Don't email me again</a></p>
</div></body></html>`;
  const r = await sendTransactionalEmail({
    to: lead.agent_email,
    subject,
    html,
    senderName: b.name,
    replyTo: b.contact_email ?? undefined,
    headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  });
  if (!r.success) return { ok: false, error: "The email didn't go through. Try again in a bit." };
  if (r.messageId === "skipped-suppressed") return { ok: false, error: "This agent asked not to get emails, so it wasn't sent." };
  const now = new Date().toISOString();
  await db().from("max_leads").update({ status: "contacted", sent_at: now, status_at: now }).eq("id", lead.id);
  if (lead.contact_id) await db().from("tote_business_contacts").update({ stage: "contacted", updated_at: now }).eq("id", lead.contact_id).eq("stage", "lead");
  log("agent_email_sent", { businessId: b.id, leadId: lead.id });
  return { ok: true };
}

// ── Moving posts ─────────────────────────────────────────────────────────

export interface PostOutcome {
  url: string;
  result: "routed" | "would_route" | "duplicate" | "outside_area" | "not_a_lead" | "over_cap" | "bad_input";
  businessId?: string;
  reason?: string;
  score?: number;
}

/**
 * Score, match and store posts: each goes to at most one business, only if
 * it's a real, recent ask inside an area someone with MAX covers.
 */
export async function routePosts(posts: RawPost[], businesses: MaxBusiness[], opts: { dryRun: boolean; now: Date }): Promise<PostOutcome[]> {
  const areas = businesses.map(serviceArea);
  const byId = new Map(businesses.map((b) => [b.id, b]));
  const room = new Map<string, number>();
  const out: PostOutcome[] = [];
  const seen = new Set<string>();

  for (const p of posts) {
    const url = canonicalPostUrl(p.url ?? "");
    if (!url) {
      out.push({ url: String(p.url ?? ""), result: "bad_input" });
      continue;
    }
    if (seen.has(url)) {
      out.push({ url, result: "duplicate" });
      continue;
    }
    seen.add(url);
    const s = scorePost(p, opts.now);
    if (!s.qualified) {
      out.push({ url, result: "not_a_lead", reason: s.reason, score: s.score });
      continue;
    }
    const m = matchPost(p, areas, isZip);
    if (!m) {
      out.push({ url, result: "outside_area", score: s.score });
      continue;
    }
    const b = byId.get(m.businessId)!;
    if (!room.has(b.id)) room.set(b.id, DAILY_CAP.moving_post - (await createdToday(b.id, "moving_post", opts.now)));
    if ((room.get(b.id) ?? 0) <= 0) {
      out.push({ url, result: "over_cap", businessId: b.id });
      continue;
    }
    const zipInfo = m.zip ? zipcodes.lookup(m.zip) : null;
    const city = zipInfo?.city ?? p.city ?? b.city;
    if (opts.dryRun) {
      const { count } = await db().from("max_leads").select("id", { count: "exact", head: true }).eq("kind", "moving_post").eq("source_key", url);
      out.push({ url, result: count ? "duplicate" : "would_route", businessId: b.id, score: s.score });
      continue;
    }
    const { data, error } = await db()
      .from("max_leads")
      .upsert(
        {
          business_id: b.id,
          kind: "moving_post",
          source: p.source.slice(0, 20),
          source_key: url,
          source_url: url,
          title: p.title?.slice(0, 300) ?? null,
          snippet: (p.body ?? p.title ?? "").replace(/\s+/g, " ").trim().slice(0, 600) || null,
          author: p.author?.slice(0, 80) ?? null,
          posted_at: p.postedAt,
          score: s.score,
          matched_zip: m.zip,
          matched_city: city ?? null,
          draft_reply: postReply({ businessName: b.name, city: city ?? null, bookUrl: storefrontUrl(b.slug), intents: s.intents }),
        },
        { onConflict: "business_id,kind,source_key", ignoreDuplicates: true }
      )
      .select("id")
      .maybeSingle();
    // Already routed (to this business, or another: one business per post)
    if (error?.code === "23505" || (!error && !data)) {
      out.push({ url, result: "duplicate", businessId: b.id });
      continue;
    }
    if (error) {
      log("post_save_error", { url, error: error.message });
      out.push({ url, result: "bad_input", reason: "save_failed" });
      continue;
    }
    room.set(b.id, (room.get(b.id) ?? 0) - 1);
    out.push({ url, result: "routed", businessId: b.id, score: s.score });
  }

  if (!opts.dryRun) {
    const perBiz = new Map<string, number>();
    for (const o of out) if (o.result === "routed" && o.businessId) perBiz.set(o.businessId, (perBiz.get(o.businessId) ?? 0) + 1);
    for (const [id, n] of perBiz) {
      await pushToToteOwner(id, "lead", {
        title: `Tote leads: ${n} ${n === 1 ? "person" : "people"} asking about moving`,
        body: "A reply is drafted for each. See them in Sales.",
        url: "/rentals/dashboard",
        tag: `max-posts-${id}`,
      });
    }
  }
  return out;
}

// ── The hourly run ───────────────────────────────────────────────────────

export interface RunSummary {
  dryRun: boolean;
  businesses: number;
  listings: ListingRunResult[] | "no_provider";
  posts: { collected: number; outcomes: Record<string, number>; routed: PostOutcome[] } | "off";
  errors: string[];
}

export async function runMaxLeads(opts: { dryRun?: boolean; now?: Date; businessId?: string; force?: boolean } = {}): Promise<RunSummary> {
  const now = opts.now ?? new Date();
  const dryRun = !!opts.dryRun;
  const errors: string[] = [];
  const businesses = await maxBusinesses(opts.businessId);
  const due = (at: string | null, every: number) => opts.force || !at || now.getTime() - new Date(at).getTime() >= every;

  // Listing agents: once a day per business
  const provider = listingsProvider();
  const listings: ListingRunResult[] = [];
  if (provider) {
    for (const b of businesses.filter((x) => due(x.max_listings_scanned_at, LISTINGS_EVERY))) {
      try {
        const r = await runListingAgents(b, provider, { dryRun, now });
        listings.push(r);
        log("listings", { ...r, dryRun });
        if (!dryRun) await db().from("tote_businesses").update({ max_listings_scanned_at: now.toISOString() }).eq("id", b.id);
      } catch (err) {
        errors.push(`listings ${b.slug}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } else if (businesses.length) {
    log("listings_skipped", { reason: "no provider configured (MAX_LISTINGS_PROVIDER, RENTCAST_API_KEY)" });
  }

  // Moving posts: every few hours per business; routed against everyone's areas
  let posts: RunSummary["posts"] = "off";
  if (redditEnabled()) {
    const collected: RawPost[] = [];
    for (const b of businesses.filter((x) => due(x.max_posts_scanned_at, POSTS_EVERY))) {
      try {
        collected.push(...(await fetchRedditPosts(topCities(b))));
        if (!dryRun) await db().from("tote_businesses").update({ max_posts_scanned_at: now.toISOString() }).eq("id", b.id);
      } catch (err) {
        errors.push(`reddit ${b.slug}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    const outcomes = collected.length ? await routePosts(collected, businesses, { dryRun, now }) : [];
    const counts: Record<string, number> = {};
    for (const o of outcomes) counts[o.result] = (counts[o.result] ?? 0) + 1;
    posts = { collected: collected.length, outcomes: counts, routed: outcomes.filter((o) => o.result === "routed" || o.result === "would_route") };
    log("posts", { collected: collected.length, ...counts, dryRun });
  }

  return { dryRun, businesses: businesses.length, listings: provider ? listings : "no_provider", posts, errors };
}
