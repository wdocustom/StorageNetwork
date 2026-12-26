import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { isDemoSlug } from "@/lib/tote-business";
import { hostOf } from "@/lib/lead-research";
import { mergeDetails, missingFromProfile, type PackDetails } from "@/lib/pack-details";
import { researchLeadPack } from "@/lib/server/lead-research";
import {
  areaZips,
  checkInDm,
  igHandle,
  introDm,
  packDm,
  prospectKey,
  readProspect,
  type ProspectEvent,
  type ProspectStatus,
} from "@/lib/tote-prospects";

// Prospects: tote rental businesses Grokbot will DM about a free lead pack
// (see src/lib/tote-prospects.ts). Packs are built ahead by the hourly cron.

const db = () => getServiceClient();
const APP = "https://storage-network.app";
const MAX_ATTEMPTS = 3;

interface Biz {
  name: string;
  slug: string;
  status: string | null;
  max_marketing_status: string | null;
  website_url: string | null;
  external_url: string | null;
  instagram_url: string | null;
  service_zips: string[] | null;
}

const squeeze = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

async function ourBusinesses(): Promise<Biz[]> {
  const { data } = await db()
    .from("tote_businesses")
    .select("name, slug, status, max_marketing_status, website_url, external_url, instagram_url, service_zips")
    .limit(2000);
  return ((data ?? []) as Biz[]).filter((b) => !isDemoSlug(b.slug));
}

type Who = { name: string; website: string | null; instagram: string | null; area: string; zip: string | null };
type Skip = { why: "member" | "place" | "served"; text: string };

/** Why we won't make a pack for them, or null */
const skipReason = (p: Who, ours: Biz[]): string | null => skipWhy(p, ours)?.text ?? null;
export const whyNoPack = async (p: Who): Promise<Skip | null> => skipWhy(p, await ourBusinesses());

function skipWhy(p: Who, ours: Biz[]): Skip | null {
  const host = hostOf(p.website);
  const name = squeeze(p.name.split("|")[0]);
  const same = ours.find(
    (b) =>
      (host && (hostOf(b.website_url) === host || hostOf(b.external_url) === host)) ||
      (p.instagram && igHandle(b.instagram_url) === p.instagram) ||
      (name.length >= 6 && squeeze(b.name) === name),
  );
  if (same) return { why: "member", text: `Already on Storage Network (${same.slug}).` };
  const zips = areaZips(p.area, p.zip);
  if (!zips.length) return { why: "place", text: "Couldn't place the area. Send a city and state (\"Gilberts, IL\") or a ZIP." };
  const serving = ours.filter((b) => b.status === "live" || b.max_marketing_status === "active" || b.max_marketing_status === "trialing");
  const zipSet = new Set(zips);
  const overlap = serving.find((b) => (b.service_zips ?? []).some((z) => zipSet.has(z)));
  if (overlap) return { why: "served", text: `${overlap.name} already serves this area on Storage Network.` };
  return null;
}

async function addDetails(id: string, had: unknown, packToken: string | null, more: Partial<PackDetails>): Promise<void> {
  await db().from("tote_prospects").update({ details: mergeDetails(had as Partial<PackDetails> | null, more), updated_at: new Date().toISOString() }).eq("id", id);
  if (!packToken) return;
  const { data } = await db().from("tote_lead_packs").select("details").eq("token", packToken).maybeSingle();
  if (data) await db().from("tote_lead_packs").update({ details: { ...(data.details as object | null), ...mergeDetails(data.details as Partial<PackDetails> | null, more) } }).eq("token", packToken);
}

export interface AddResult {
  index: number;
  id?: string;
  status: ProspectStatus | "rejected" | "duplicate";
  reason?: string;
}

/** Grokbot's prospects: queued for a pack, or skipped with the reason */
export async function addProspects(raw: unknown[], source = "grokbot"): Promise<AddResult[]> {
  const ours = await ourBusinesses();
  const out: AddResult[] = [];
  for (const [index, item] of raw.slice(0, 100).entries()) {
    const { prospect: p, error } = readProspect(item);
    if (!p) {
      out.push({ index, status: "rejected", reason: error ?? "Couldn't read it." });
      continue;
    }
    const key = prospectKey(p);
    const { data: existing } = await db().from("tote_prospects").select("id, status, details, pack_token").eq("key", key).maybeSingle();
    if (existing) {
      // Reported again with more about them: keep what's new, on their pack too
      if (Object.keys(p.details).length) await addDetails(existing.id as string, existing.details, existing.pack_token as string | null, p.details);
      out.push({ index, id: existing.id as string, status: "duplicate", reason: `Already listed (${existing.status}).` });
      continue;
    }
    const reason = skipReason(p, ours);
    const { data, error: insertError } = await db()
      .from("tote_prospects")
      .insert({
        key,
        name: p.name,
        area: p.area,
        zip: p.zip,
        website: p.website,
        instagram: p.instagram,
        facebook: p.facebook,
        profile_url: p.profileUrl,
        platform: p.platform,
        note: p.note,
        details: p.details,
        source,
        status: reason ? "skipped" : "queued",
        skip_reason: reason,
      })
      .select("id")
      .single();
    if (insertError || !data) {
      out.push({ index, status: "rejected", reason: "Couldn't save it. Try again." });
      continue;
    }
    out.push({ index, id: data.id as string, status: reason ? "skipped" : "queued", ...(reason ? { reason } : {}) });
  }
  return out;
}

interface Row {
  id: string;
  created_at: string;
  name: string;
  area: string;
  zip: string | null;
  website: string | null;
  instagram: string | null;
  facebook: string | null;
  profile_url: string | null;
  platform: string | null;
  note: string | null;
  details: Partial<PackDetails> | null;
  source: string;
  status: ProspectStatus;
  skip_reason: string | null;
  pack_token: string | null;
  pack_leads: number | null;
  attempts: number;
  last_error: string | null;
  intro_sent_at: string | null;
  said_yes_at: string | null;
  link_sent_at: string | null;
  checked_in_at: string | null;
  declined_at: string | null;
  claimed_by: string | null;
  claimed_until: string | null;
}

/** Builds packs for queued prospects (and failed ones, up to 3 tries). Run hourly. */
export async function buildQueuedPacks(limit = 4): Promise<{ built: number; skipped: number; failed: number; busy: number }> {
  const { data } = await db()
    .from("tote_prospects")
    .select("*")
    // "building" for an hour: that run was cut off partway
    .or(`status.in.(queued,failed),and(status.eq.building,updated_at.lt.${new Date(Date.now() - 50 * 60_000).toISOString()})`)
    .lt("attempts", MAX_ATTEMPTS)
    .is("declined_at", null)
    .order("created_at", { ascending: true })
    .limit(limit);
  const rows = (data ?? []) as Row[];
  const ours = rows.length ? await ourBusinesses() : [];
  const tally = { built: 0, skipped: 0, failed: 0, busy: 0 };
  // Together, to finish within the run: each pack is about six quick model calls and a website check per lead
  await Promise.all(rows.map(async (p) => tally[await buildOne(p, ours)]++));
  return tally;
}

/** Builds one prospect's pack now (admin "Build now", or the cron) */
export async function buildProspectPack(id: string): Promise<{ ok: boolean; error?: string }> {
  const { data } = await db().from("tote_prospects").select("*").eq("id", id).maybeSingle();
  if (!data) return { ok: false, error: "Not found." };
  const r = await buildOne(data as Row, await ourBusinesses(), true);
  return r === "built" ? { ok: true } : { ok: false, error: r === "skipped" ? "Skipped: see the reason." : "The search didn't finish. Try again later." };
}

/** Builds the pack someone is waiting for on /rentals. "thin": not enough leads around there. */
export async function buildAsked(id: string): Promise<"built" | "thin" | "later"> {
  const { data } = await db().from("tote_prospects").select("*").eq("id", id).maybeSingle();
  const p = data as (Row & { updated_at: string }) | null;
  // Another run has it: that one's email goes out when it's done
  if (!p || (p.status === "building" && Date.parse(p.updated_at) > Date.now() - 50 * 60_000)) return "later";
  const r = await buildOne(p, await ourBusinesses());
  return r === "built" ? "built" : r === "skipped" ? "thin" : "later";
}

/** "busy": another run is on it */
async function buildOne(p: Row, ours: Biz[], force = false): Promise<"built" | "skipped" | "failed" | "busy"> {
  const now = new Date().toISOString();
  // Check again: they (or a business in their area) may have joined since
  const reason = force ? null : skipReason(p, ours);
  if (reason) {
    await db().from("tote_prospects").update({ status: "skipped", skip_reason: reason, updated_at: now }).eq("id", p.id);
    return "skipped";
  }
  const { data: mine } = await db().from("tote_prospects").update({ status: "building", attempts: p.attempts + 1, updated_at: now }).eq("id", p.id).eq("attempts", p.attempts).select("id");
  if (!mine?.length) return "busy";
  try {
    const r = await researchLeadPack({ name: p.name, website: p.website ?? "", area: p.area || p.zip || "", details: mergeDetails(p.details, p.instagram ? { instagram: `https://www.instagram.com/${p.instagram}` } : null) });
    if (!r.ok) {
      const thin = /Only \d+ leads/.test(r.error);
      await db()
        .from("tote_prospects")
        .update({ status: thin ? "skipped" : "failed", ...(thin ? { skip_reason: r.error } : {}), last_error: r.error, updated_at: new Date().toISOString() })
        .eq("id", p.id);
      return thin ? "skipped" : "failed";
    }
    await db()
      .from("tote_prospects")
      .update({ status: "ready", pack_token: r.token, pack_leads: r.stats.checked, built_at: new Date().toISOString(), last_error: null, skip_reason: null, updated_at: new Date().toISOString() })
      .eq("id", p.id);
    return "built";
  } catch (err) {
    await db()
      .from("tote_prospects")
      .update({ status: "failed", last_error: (err instanceof Error ? err.message : String(err)).slice(0, 300), updated_at: new Date().toISOString() })
      .eq("id", p.id);
    return "failed";
  }
}

const EVENT_COLUMN: Record<ProspectEvent, keyof Row> = {
  intro_sent: "intro_sent_at",
  said_yes: "said_yes_at",
  link_sent: "link_sent_at",
  checked_in: "checked_in_at",
  declined: "declined_at",
};

export async function markProspect(id: string, event: ProspectEvent): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
  const now = new Date().toISOString();
  const { data } = await db()
    .from("tote_prospects")
    // Reporting what happened lets go of the claim
    .update({ [EVENT_COLUMN[event]]: now, updated_at: now, claimed_by: null, claimed_until: null })
    .eq("id", id)
    .select("id");
  return !!data?.length;
}

export interface ProspectView {
  id: string;
  createdAt: string;
  name: string;
  area: string;
  website: string | null;
  instagram: string | null;
  profileUrl: string | null;
  platform: string | null;
  source: string;
  status: ProspectStatus;
  reason: string | null;
  pack: { url: string; leads: number | null; views: number; clicks: number; signedUp: string | null } | null;
  sent: { intro: string | null; saidYes: string | null; link: string | null; checkIn: string | null; declined: string | null };
  /** They asked for it themselves on /rentals, newest first. Admin only: the outreach API leaves it out. */
  asked: { email: string; at: string; sent: boolean } | null;
  /** Another Grokbot session is handling it until then */
  claimed: { by: string; until: string } | null;
  /** What Grokbot sends next, in order. null when there's nothing to send yet. */
  next: { step: "intro" | "link" | "check_in"; dm: string } | null;
  dms: { intro: string; link: string | null; checkIn: string };
  /** What we don't know yet that their profile may show */
  missing: string[];
}

const DAY = 86_400_000;

export async function listProspects(opts: { since?: string | null; limit?: number; status?: ProspectStatus | null } = {}): Promise<ProspectView[]> {
  let q = db()
    .from("tote_prospects")
    .select("*, tote_lead_packs(views, clicks, details, tote_businesses(slug)), tote_pack_requests(email, created_at, status)")
    .order("created_at", { ascending: false })
    .limit(Math.min(Math.max(opts.limit ?? 100, 1), 300));
  if (opts.since) q = q.gte("created_at", opts.since);
  if (opts.status) q = q.eq("status", opts.status);
  const { data } = await q;
  const now = Date.now();
  return ((data ?? []) as (Row & { tote_pack_requests?: { email: string; created_at: string; status: string }[]; tote_lead_packs: { views: number; clicks: number; details: Partial<PackDetails> | null; tote_businesses: { slug: string } | null } | null })[]).map((r) => {
    const url = r.pack_token ? `${APP}/rentals/for/${r.pack_token}` : null;
    const pack = url ? { url, leads: r.pack_leads, views: r.tote_lead_packs?.views ?? 0, clicks: r.tote_lead_packs?.clicks ?? 0, signedUp: r.tote_lead_packs?.tote_businesses?.slug ?? null } : null;
    const link = url ? packDm(r, url, r.pack_leads ?? 0) : null;
    const ask = [...(r.tote_pack_requests ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    let next: ProspectView["next"] = null;
    // They came to us and have their link by email: no DMs on top
    if (!ask && !r.declined_at && r.status !== "skipped" && !pack?.signedUp) {
      // Offer it only once it's built, so the link is ready the moment they say yes
      if (!r.intro_sent_at) next = r.status === "ready" ? { step: "intro", dm: introDm(r) } : null;
      else if (r.said_yes_at && !r.link_sent_at && link) next = { step: "link", dm: link };
      // One check-in, 3+ days after the link, only if they opened it
      else if (r.link_sent_at && !r.checked_in_at && pack && pack.views > 0 && now - Date.parse(r.link_sent_at) > 3 * DAY) next = { step: "check_in", dm: checkInDm(r) };
    }
    return {
      id: r.id,
      createdAt: r.created_at,
      name: r.name,
      area: r.area,
      website: r.website,
      instagram: r.instagram,
      profileUrl: r.profile_url,
      platform: r.platform,
      source: r.source,
      status: r.status,
      reason: r.skip_reason ?? (r.status === "failed" ? r.last_error : null),
      pack,
      sent: { intro: r.intro_sent_at, saidYes: r.said_yes_at, link: r.link_sent_at, checkIn: r.checked_in_at, declined: r.declined_at },
      asked: ask ? { email: ask.email, at: ask.created_at, sent: ask.status === "sent" } : null,
      claimed: r.claimed_by && r.claimed_until && Date.parse(r.claimed_until) > now ? { by: r.claimed_by, until: r.claimed_until } : null,
      next,
      dms: { intro: introDm(r), link, checkIn: checkInDm(r) },
      missing: r.status === "skipped" || pack?.signedUp ? [] : missingFromProfile(mergeDetails(r.tote_lead_packs?.details, r.details)),
    };
  });
}

const CLAIM_HOURS = 2;

/**
 * Two Grokbot sessions share one social account. The session asking holds
 * each business it gets back for 2 hours (or until it reports what
 * happened), and doesn't get ones another session holds.
 */
export async function claimNext(session: string, prospects: ProspectView[]): Promise<ProspectView[]> {
  const mine = prospects.filter((p) => p.next && (!p.claimed || p.claimed.by === session));
  if (!mine.length) return [];
  const until = new Date(Date.now() + CLAIM_HOURS * 3_600_000).toISOString();
  const now = new Date().toISOString();
  // Only claim rows nobody else holds right now (another session may have just taken one)
  const { data } = await db()
    .from("tote_prospects")
    .update({ claimed_by: session, claimed_until: until })
    .in("id", mine.map((p) => p.id))
    .or(`claimed_until.is.null,claimed_until.lt.${now},claimed_by.eq.${session}`)
    .select("id");
  const got = new Set((data ?? []).map((r) => r.id as string));
  return mine.filter((p) => got.has(p.id)).map((p) => ({ ...p, claimed: { by: session, until } }));
}
