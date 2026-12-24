import "server-only";
import zipcodes from "@/lib/zipcodes";
import { getServiceClient } from "@/lib/supabase-server";
import { isDemoSlug, storefrontUrl } from "@/lib/tote-business";
import { sendTransactionalEmail } from "@/lib/emails/core";
import { escapeHtml } from "@/lib/emails/giftTemplates";
import { pushToToteOwner } from "@/lib/server/push";
import { audienceDraft, type Approach, type Audience } from "@/lib/max-audiences";
import { liveAudienceMap } from "@/lib/server/max-playbook";
import { AGENT_COOLDOWN_DAYS, agentDrafts, agentFromFind, agentKey, AUTO_SEND_DAILY, canonicalPostUrl, checkAudienceFind, cityKey, DAILY_CAP, isStale, matchFind, operatorMention, postReply, sameAgent, scorePost, type Agent, type MaxLeadKind, type RawFind, type ServiceArea } from "@/lib/max-leads";

// ═══════════════════════════════════════════════════════════════════════════
// MAX Marketing lead engine. Our outside finder reads public social posts
// (realtors' "Just listed" posts, people asking for moving help) and sends
// them to POST /api/max-leads/ingest; it learns where to look from
// GET /api/max-leads/areas. Here each find is checked, matched to the one
// business that delivers there (live, MAX Marketing on), stored with
// drafted outreach, and the owner is notified.
//
// Idempotent: a post URL is stored once per business (and a moving post
// for one business only); an agent comes up once per business per 30 days.
// dryRun: check and match, but write nothing and send nothing.
// ═══════════════════════════════════════════════════════════════════════════

const db = () => getServiceClient();
const DAY = 24 * 60 * 60 * 1000;
const MAIN = "https://storage-network.app";
/** The closing gift page for agents, naming the business that delivers (with its prices) */
export const realtorGiftsLink = (slug: string) => `${MAIN}/realtors?from=${encodeURIComponent(slug)}`;

export interface MaxBusiness {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  state: string | null;
  home_zip: string | null;
  service_zips: string[];
  contact_email: string | null;
  contact_phone: string | null;
  realtor_gifts_opt_in: boolean;
  max_leads_auto_send: boolean;
  /** An outside business we run MAX Marketing for: no booking site here, no realtor emails */
  max_only?: boolean;
  /** Their own website, used in drafts in place of a storefront link */
  external_url?: string | null;
  /** Their social profiles: comments tag the handle */
  instagram_url?: string | null;
  facebook_url?: string | null;
  /** Their own domain on their storefront, once connected */
  custom_domain?: string | null;
  /** live / draft: a booking site that isn't live yet sends people to their own website */
  status?: string | null;
}

const BIZ_COLUMNS =
  "id, name, slug, city, state, home_zip, service_zips, contact_email, contact_phone, realtor_gifts_opt_in, max_leads_auto_send, max_only, external_url, instagram_url, facebook_url, status, custom_domain";

/** How comments on this source name the business */
const mentionFor = (b: MaxBusiness, source: string) => operatorMention({ name: b.name, instagramUrl: b.instagram_url, facebookUrl: b.facebook_url }, source);

/** Where drafts send people: their storefront here, or their own site for outside clients */
/** Outside clients, and businesses whose booking site isn't live yet: their own website. Otherwise their storefront. */
export const bookingLink = (b: Pick<MaxBusiness, "slug" | "max_only" | "external_url" | "status" | "custom_domain">) =>
  (b.max_only || (b.status != null && b.status !== "live")) && b.external_url ? b.external_url : storefrontUrl(b.slug, b.custom_domain);

/** Live businesses (and outside clients) with MAX Marketing on and somewhere to deliver */
export async function maxBusinesses(): Promise<MaxBusiness[]> {
  const { data, error } = await db()
    .from("tote_businesses")
    .select(BIZ_COLUMNS)
    // Live, outside clients, or setting up their booking site with their own website to send people to
    .or("status.eq.live,max_only.eq.true,external_url.not.is.null")
    .in("max_marketing_status", ["active", "trialing"])
    .limit(500);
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

// ── Where to look (GET /api/max-leads/areas) ─────────────────────────────

export interface Market {
  city: string;
  state: string;
  /** Covered ZIPs in this city */
  zips: string[];
}

/** Every city and ZIP some business with MAX Marketing delivers to. No business details. */
export function marketsFor(businesses: MaxBusiness[]): Market[] {
  const byCity = new Map<string, Market>();
  for (const b of businesses) {
    for (const z of b.service_zips ?? []) {
      const info = zipcodes.lookup(z);
      if (!info) continue;
      const k = cityKey(info.city, info.state);
      const m = byCity.get(k) ?? { city: info.city, state: info.state, zips: [] };
      if (!m.zips.includes(z)) m.zips.push(z);
      byCity.set(k, m);
    }
  }
  return [...byCity.values()].map((m) => ({ ...m, zips: m.zips.sort() })).sort((a, b) => b.zips.length - a.zips.length || a.city.localeCompare(b.city));
}

// ── Checking and storing finds (POST /api/max-leads/ingest) ──────────────

export interface FindOutcome {
  url: string;
  kind: MaxLeadKind | null;
  result: "added" | "would_add" | "duplicate" | "outside_area" | "not_a_lead" | "agent_cooldown" | "opted_out" | "over_cap" | "bad_input";
  reason?: string;
  /** Added: the lead's id, to send back with /replied and /handoff */
  leadId?: string;
}

const log = (event: string, data: Record<string, unknown>) => console.log(JSON.stringify({ tag: "max-leads", event, ...data }));
const startOfDay = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();

type AgentLeadRow = { id: string; token: string; agent_email: string | null; agent_name: string | null; draft_subject: string | null; draft_email: string | null; contact_id: string | null };

/** Per-business state for one batch: room left today, agents seen lately */
interface BizState {
  room: Record<MaxLeadKind, number>;
  autoRoom: number;
  agents: Agent[];
  added: Record<MaxLeadKind, number>;
  sent: number;
}

async function loadState(b: MaxBusiness, now: Date): Promise<BizState> {
  const today = startOfDay(now);
  const count = async (kind: MaxLeadKind) =>
    (await db().from("max_leads").select("id", { count: "exact", head: true }).eq("business_id", b.id).eq("kind", kind).gte("created_at", today)).count ?? 0;
  const [listingToday, postsToday, audienceToday, sentToday, recent] = await Promise.all([
    count("listing_agent"),
    count("moving_post"),
    count("audience"),
    db().from("max_leads").select("id", { count: "exact", head: true }).eq("business_id", b.id).gte("sent_at", today),
    db()
      .from("max_leads")
      .select("agent_name, agent_email, agent_url, brokerage, agent_phone")
      .eq("business_id", b.id)
      .eq("kind", "listing_agent")
      .gte("created_at", new Date(now.getTime() - AGENT_COOLDOWN_DAYS * DAY).toISOString()),
  ]);
  return {
    room: { listing_agent: DAILY_CAP.listing_agent - listingToday, moving_post: DAILY_CAP.moving_post - postsToday, audience: DAILY_CAP.audience - audienceToday },
    autoRoom: AUTO_SEND_DAILY - (sentToday.count ?? 0),
    agents: ((recent.data ?? []) as { agent_name: string | null; agent_email: string | null; agent_url: string | null; brokerage: string | null; agent_phone: string | null }[]).map((r) => ({
      name: r.agent_name ?? "",
      email: r.agent_email,
      url: r.agent_url,
      brokerage: r.brokerage,
      phone: r.agent_phone,
    })),
    added: { listing_agent: 0, moving_post: 0, audience: 0 },
    sent: 0,
  };
}

async function isSuppressed(email: string): Promise<boolean> {
  const { data } = await db().from("email_suppressions").select("email").eq("email", email).maybeSingle();
  return !!data;
}

/**
 * Check, match and store a batch of finds. Each comes back with what
 * happened to it, so the finder can see why something wasn't added.
 */
export async function ingestFinds(finds: RawFind[], businesses: MaxBusiness[], opts: { dryRun: boolean; now: Date }): Promise<FindOutcome[]> {
  const { dryRun, now } = opts;
  const areas = businesses.map(serviceArea);
  const byId = new Map(businesses.map((b) => [b.id, b]));
  const states = new Map<string, BizState>();
  const state = async (b: MaxBusiness) => {
    if (!states.has(b.id)) states.set(b.id, await loadState(b, now));
    return states.get(b.id)!;
  };
  const seen = new Set<string>();
  const out: FindOutcome[] = [];
  // The live playbook, so audiences Grokbot added are known here too
  const audiences = await liveAudienceMap();
  const catalog = new Map([...audiences.values()].map((a) => [a.key, { group: a.group, approach: a.approach }]));

  for (const f of finds) {
    const url = canonicalPostUrl(f.url ?? "");
    const kind = f.kind;
    if (!url) {
      out.push({ url: String(f.url ?? ""), kind, result: "bad_input", reason: "url" });
      continue;
    }
    if (seen.has(url)) {
      out.push({ url, kind, result: "duplicate" });
      continue;
    }
    seen.add(url);
    // Someone who may not know they need totes yet: its own checks (partners aren't dated posts)
    let approach: Approach | null = null;
    if (kind === "audience") {
      const c = checkAudienceFind(f, catalog, now);
      if (!c.ok) {
        out.push({ url, kind, result: c.reason === "audience" || c.reason === "orgName" ? "bad_input" : "not_a_lead", reason: c.reason });
        continue;
      }
      approach = c.approach as Approach;
    } else if (isStale(f.postedAt, now)) {
      out.push({ url, kind, result: "not_a_lead", reason: "older than 7 days" });
      continue;
    }

    // Is it a lead at all?
    let agent: Agent | null = null;
    let intents: string[] = [];
    let score: number | null = null;
    if (kind === "audience") {
      // checked above
    } else if (kind === "listing_agent") {
      agent = agentFromFind(f);
      if (!agent) {
        out.push({ url, kind, result: "bad_input", reason: "agentName" });
        continue;
      }
    } else {
      const s = scorePost(f, now);
      if (!s.qualified) {
        out.push({ url, kind, result: "not_a_lead", reason: s.reason });
        continue;
      }
      intents = s.intents;
      score = s.score;
    }

    // Whose area?
    const m = matchFind(f, areas, isZip);
    if (!m) {
      out.push({ url, kind, result: "outside_area" });
      continue;
    }
    const b = byId.get(m.businessId)!;
    const st = await state(b);
    if (agent) {
      const known = agent;
      if (st.agents.some((a) => sameAgent(a, known))) {
        out.push({ url, kind, result: "agent_cooldown" });
        continue;
      }
      if (agent.email && (await isSuppressed(agent.email))) {
        out.push({ url, kind, result: "opted_out" });
        continue;
      }
    }
    if (st.room[kind] <= 0) {
      out.push({ url, kind, result: "over_cap" });
      continue;
    }
    const city = (m.zip ? zipcodes.lookup(m.zip)?.city : null) ?? f.city ?? b.city ?? null;

    if (dryRun) {
      const { count } = await db().from("max_leads").select("id", { count: "exact", head: true }).eq("kind", kind).eq("source_key", url);
      out.push({ url, kind, result: count ? "duplicate" : "would_add" });
      if (!count) {
        st.room[kind]--;
        if (agent) st.agents.push(agent);
      }
      continue;
    }

    const saved = agent
      ? await saveAgentLead(b, agent, f, url, m.zip, city)
      : kind === "audience"
        ? await saveAudienceLead(b, audiences.get(f.audience!)!, f, url, m.zip, city, approach!)
        : await savePostLead(b, f, url, m.zip, city, intents, score);
    if (saved === "duplicate") {
      out.push({ url, kind, result: "duplicate" });
      continue;
    }
    if (!saved) {
      out.push({ url, kind, result: "bad_input", reason: "save_failed" });
      continue;
    }
    st.room[kind]--;
    st.added[kind]++;
    if (agent) {
      st.agents.push(agent);
      // Outside clients: never email realtors for them
      if (!b.max_only && b.max_leads_auto_send && saved.agent_email && st.autoRoom > 0) {
        const r = await sendAgentEmail(b, saved);
        if (r.ok) {
          st.autoRoom--;
          st.sent++;
        }
      }
    }
    out.push({ url, kind, result: "added", leadId: saved.id });
  }

  if (!dryRun) {
    for (const [id, st] of states) {
      // Outside clients get the daily email instead
      if (byId.get(id)?.max_only) continue;
      const parts = [
        st.added.listing_agent ? `${st.added.listing_agent} listing agent${st.added.listing_agent === 1 ? "" : "s"}` : null,
        st.added.moving_post ? `${st.added.moving_post} ${st.added.moving_post === 1 ? "person" : "people"} asking about moving` : null,
        st.added.audience ? `${st.added.audience} more to reach out to` : null,
      ].filter(Boolean);
      if (!parts.length) continue;
      await pushToToteOwner(id, "lead", {
        title: `Tote leads: ${parts.join(", ")}`,
        body: st.sent ? `Emailed ${st.sent} agent${st.sent === 1 ? "" : "s"}. The rest are drafted for you.` : "Notes are drafted for each. See them on your dashboard.",
        url: "/rentals/dashboard",
        tag: `max-leads-${id}`,
      });
    }
  }
  const counts: Record<string, number> = {};
  for (const o of out) counts[o.result] = (counts[o.result] ?? 0) + 1;
  log("ingest", { received: finds.length, dryRun, ...counts });
  return out;
}

const street = (address: string | null | undefined) => {
  const s = (address ?? "").split(",")[0].trim();
  return /\d/.test(s) ? s.slice(0, 80) : null;
};

const dupe = (error: { code?: string } | null) => error?.code === "23505";

async function saveAgentLead(b: MaxBusiness, a: Agent, f: RawFind, url: string, zip: string | null, city: string | null): Promise<AgentLeadRow | "duplicate" | null> {
  const drafts = agentDrafts({
    agentName: a.name,
    mention: mentionFor(b, f.source),
    street: street(f.address),
    city,
    businessName: b.name,
    phone: b.contact_phone,
    storefrontUrl: bookingLink(b),
    giftsOn: !b.max_only && b.realtor_gifts_opt_in,
    giftsUrl: realtorGiftsLink(b.slug),
  });
  const { data, error } = await db()
    .from("max_leads")
    .upsert(
      {
        business_id: b.id,
        kind: "listing_agent",
        source: f.source,
        source_key: url,
        source_url: url,
        agent_key: agentKey(a),
        agent_name: a.name,
        agent_phone: a.phone,
        agent_url: a.url,
        brokerage: a.brokerage,
        listing_address: f.address?.slice(0, 200) ?? null,
        listed_on: f.postedAt.slice(0, 10),
        posted_at: f.postedAt,
        matched_zip: zip,
        matched_city: city,
        // Outside clients only comment on the listing post; no email to the agent
        agent_email: b.max_only ? null : a.email,
        draft_subject: b.max_only ? null : drafts.subject,
        draft_email: b.max_only ? null : drafts.email,
        draft_social: drafts.social,
      },
      { onConflict: "business_id,kind,source_key", ignoreDuplicates: true }
    )
    .select("id, token, agent_email, agent_name, draft_subject, draft_email, contact_id")
    .maybeSingle();
  if (dupe(error) || (!error && !data)) return "duplicate";
  if (error || !data) {
    log("save_error", { businessId: b.id, error: error?.message });
    return null;
  }
  if (b.max_only) return data as AgentLeadRow;
  const contactId = await upsertAgentContact(b.id, a, f);
  if (contactId) await db().from("max_leads").update({ contact_id: contactId }).eq("id", data.id);
  return { ...(data as AgentLeadRow), contact_id: contactId };
}

type Saved = { id: string; agent_email: null };

async function savePostLead(b: MaxBusiness, f: RawFind, url: string, zip: string | null, city: string | null, intents: string[], score: number | null): Promise<Saved | "duplicate" | null> {
  const { data, error } = await db()
    .from("max_leads")
    .upsert(
      {
        business_id: b.id,
        kind: "moving_post",
        source: f.source,
        source_key: url,
        source_url: url,
        title: f.title?.slice(0, 300) ?? null,
        snippet: (f.body ?? f.title ?? "").replace(/\s+/g, " ").trim().slice(0, 600) || null,
        author: f.author?.slice(0, 80) ?? null,
        posted_at: f.postedAt,
        score,
        matched_zip: zip,
        matched_city: city,
        draft_reply: postReply({ businessName: b.name, city, intents, mention: mentionFor(b, f.source) }),
      },
      { onConflict: "business_id,kind,source_key", ignoreDuplicates: true }
    )
    .select("id")
    .maybeSingle();
  // Already added (to this business, or another: one business per post)
  if (dupe(error) || (!error && !data)) return "duplicate";
  if (error || !data) {
    log("save_error", { businessId: b.id, error: error?.message });
    return null;
  }
  return { id: data.id as string, agent_email: null };
}

/** Someone who may not know they need totes yet, with a draft in the right voice for how to reach them */
async function saveAudienceLead(b: MaxBusiness, a: Audience, f: RawFind, url: string, zip: string | null, city: string | null, approach: Approach): Promise<Saved | "duplicate" | null> {
  // The whole name: the draft greets a person by first name, a business by its name
  const name = (f.orgName ?? f.author ?? "").trim() || undefined;
  const org = !!f.orgName?.trim();
  const { data, error } = await db()
    .from("max_leads")
    .upsert(
      {
        business_id: b.id,
        kind: "audience",
        source: f.source,
        source_key: url,
        source_url: url,
        audience: a.key,
        approach,
        org_name: f.orgName?.slice(0, 120) ?? null,
        title: f.title?.slice(0, 300) ?? null,
        snippet: (f.body ?? f.title ?? "").replace(/\s+/g, " ").trim().slice(0, 600) || null,
        author: f.author?.slice(0, 80) ?? null,
        agent_phone: f.phone?.slice(0, 30) ?? null,
        agent_url: f.profileUrl?.slice(0, 500) ?? null,
        posted_at: f.postedAt,
        matched_zip: zip,
        matched_city: city,
        draft_reply: audienceDraft(a, { businessName: b.name, city: city ?? b.city ?? "your area", mention: mentionFor(b, f.source), name: a.group === "partner" || approach === "dm" ? name : undefined, org }, approach),
      },
      { onConflict: "business_id,kind,source_key", ignoreDuplicates: true }
    )
    .select("id")
    .maybeSingle();
  if (dupe(error) || (!error && !data)) return "duplicate";
  if (error || !data) {
    log("save_error", { businessId: b.id, error: error?.message });
    return null;
  }
  return { id: data.id as string, agent_email: null };
}

/** The agent in the business's Sales contacts: added, or the new listing noted on an existing one */
async function upsertAgentContact(businessId: string, a: Agent, f: RawFind): Promise<string | null> {
  const what = f.address ? `Just listed ${f.address}` : "Posted a new listing";
  const note = `${what} (${f.postedAt.slice(0, 10)}). Found by MAX with Marketing.`;
  let q = db().from("tote_business_contacts").select("id, notes").eq("business_id", businessId);
  q = a.email ? q.eq("email", a.email) : q.ilike("name", a.name).eq("kind", "realtor");
  const { data: found } = await q.limit(1).maybeSingle();
  if (found) {
    const notes = (found.notes as string | null) ?? "";
    if (!notes.includes(what)) {
      await db().from("tote_business_contacts").update({ notes: `${notes}\n${note}`.trim().slice(0, 2000), updated_at: new Date().toISOString() }).eq("id", found.id);
    }
    return found.id as string;
  }
  const { count } = await db().from("tote_business_contacts").select("id", { count: "exact", head: true }).eq("business_id", businessId);
  if ((count ?? 0) >= 1000) return null;
  const { data } = await db()
    .from("tote_business_contacts")
    .insert({ business_id: businessId, name: a.name, company: a.brokerage, kind: "realtor", stage: "lead", email: a.email, phone: a.phone, notes: note, source: "just_listed_agent" })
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
<p style="margin:32px 0 0;font-size:12px;color:#6b7280;">${escapeHtml(b.name)}${where ? `, ${escapeHtml(where)}` : ""}. You're getting this because you posted a listing in our area. <a href="${unsubscribe}" style="color:#6b7280;">Don't email me again</a></p>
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
