import "server-only";
import { after } from "next/server";
import { getServiceClient } from "@/lib/supabase-server";
import { isDisposableEmail } from "@/lib/disposable-emails";
import { sendLeadPackEmail } from "@/lib/emails/leadPackTemplate";
import { sendTransactionalEmail } from "@/lib/emails/core";
import { escapeHtml } from "@/utils/escapeHtml";
import { hostOf, parseModelJson, snapshotFacts, themeColor, type SnapshotFacts } from "@/lib/lead-research";
import { normalizeLeadPack } from "@/lib/lead-pack";
import { pagesToRead, pageText, reportedDetails } from "@/lib/pack-details";
import { businessName, type PackOutcome } from "@/lib/pack-entry";
import { MAX_BUSINESSES, MAX_PEOPLE, MAX_SENDS, SITE_FACTS_PROMPT, emailHost, emailKey, nameCore, packArea, packEmail, sameBusiness, samePlace, type Known } from "@/lib/pack-request";
import { igHandle, prospectKey } from "@/lib/tote-prospects";
import { gemini, getPage } from "@/lib/server/gemini";
import { leadPackUrl } from "@/lib/server/lead-packs";
import { sketchPack } from "@/lib/server/site-look";
import { buildAsked, whyNoPack } from "@/lib/server/tote-prospects";

// Lead packs asked for on /rentals (rules: src/lib/pack-request.ts). Each is
// saved before anything is built, so if the visitor leaves partway the hourly
// job (/api/cron/prospect-packs) finishes it and sends the email.

const db = () => getServiceClient();
const DAY = 86_400_000;
/** Built while they wait. Past this in a day, the hourly job builds them. */
const NOW_PER_DAY = 60;
/** Past this in a day, we stop taking them */
const MAX_PER_DAY = 200;
const MAX_TRIES = 3;

/** Their name and area, off their website. Blanks where it doesn't say. */
export async function readSiteFacts(url: string): Promise<SnapshotFacts> {
  const blank: SnapshotFacts = { name: "", website: url, area: "", instagram: null, phone: null, color: null, packages: [], highlights: [] };
  const home = await getPage(url);
  if (!home?.html) return blank;
  const site = hostOf(home.url) ? `https://${new URL(home.url).host}/` : url;
  const more = (await Promise.all(pagesToRead(home.html, home.url, "quick").map((u) => getPage(u)))).filter((p) => p?.html && hostOf(p.url) === hostOf(home.url));
  const title = /<title[^>]*>([^<]{1,200})/i.exec(home.html)?.[1] ?? "";
  const about = [...home.html.matchAll(/<meta[^>]+(?:og:site_name|og:title|description)[^>]*>/gi)].slice(0, 4).map((m) => /content=["']([^"']{1,300})/i.exec(m[0])?.[1] ?? "");
  const text = [title, ...about, pageText(home.html).slice(0, 8000), ...more.map((p) => pageText(p!.html).slice(0, 4000))].join("\n").trim();
  const read = text.length > 20 ? parseModelJson<{ name?: unknown; area?: unknown }>((await gemini(SITE_FACTS_PROMPT(text), null)).text, "object") : null;
  return {
    ...blank,
    website: site,
    name: businessName(read?.name) ?? "",
    area: packArea(read?.area)?.area ?? "",
    color: themeColor(home.html),
  };
}

export interface PackAsk {
  name: string;
  area: string;
  email: string;
  website: string | null;
  instagram: string | null;
  /** What a screenshot showed, passed back by the page: cleaned again here */
  shown?: unknown;
}

const COLUMNS = "id, name, area, status, updated_at, pack_token, attempts";
interface Prospect {
  id: string;
  name: string;
  area: string;
  status: string;
  updated_at: string;
  pack_token: string | null;
  attempts: number;
}

const tellUs = (p: { name: string; area: string }, email: string, what: string) =>
  after(() =>
    sendTransactionalEmail({
      to: "support@storage-network.app",
      replyTo: email,
      subject: `Lead pack asked for: ${p.name}`,
      html: `<p><strong>${escapeHtml(p.name)}</strong> (${escapeHtml(p.area)}) asked for a lead pack on the rentals page.</p><p>${escapeHtml(what)}</p><p>Their email: ${escapeHtml(email)}. Reply to this email to reach them.</p>`,
    }).then(() => undefined, (e) => console.error("[pack-request] notice failed:", e)),
  );

/**
 * "good": send it. "used": it ran out after they had it, so no new one.
 * "none": there isn't one, or it ran out before anyone saw it.
 */
async function packState(p: Prospect | null): Promise<"good" | "used" | "none" | "member" | "talking"> {
  if (!p?.pack_token) return "none";
  const { data } = await db().from("tote_lead_packs").select("pack, expires_at, views, business_id").eq("token", p.pack_token).maybeSingle();
  if (!data) return "none";
  if (data.business_id) return "member";
  if ((data.pack as { plan?: string | null } | null)?.plan) return "talking";
  if (Date.parse(data.expires_at as string) > Date.now() + DAY / 2) return "good";
  if ((data.views as number) > 0) return "used";
  return (await count(db().from("tote_pack_requests").select("id", { count: "exact", head: true }).eq("prospect_id", p.id).gt("sends", 0))) ? "used" : "none";
}

const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;

type Who = Known & { zip: string | null };

/** This business among everyone we've made (or tried to make) a pack for */
async function known(who: Who, email: string): Promise<Prospect | null> {
  // No website given, but their email is at one
  const host = hostOf(who.website) ?? emailHost(email);
  const me: Known = { ...who, website: who.website ?? (host ? `https://${host}/` : null) };
  // The database narrows it down; sameBusiness decides. Only letters, digits, dots and dashes go into the filter.
  const word = who.name.toLowerCase().replace(/['\u2019]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 2 && nameCore(who.name, who.area).includes(w)).sort((a, b) => b.length - a.length)[0];
  const site = host?.replace(/[^a-z0-9.-]/g, "");
  const ig = who.instagram?.replace(/[^a-z0-9._]/gi, "");
  const either = (name: string, handle: boolean) => [site && `website.ilike.%${site}%`, handle && ig && `instagram.ilike."${ig}"`, word && `${name}.ilike.%${word}%`].filter(Boolean).join(",");
  const same = (x: Known) => sameBusiness(who, x) || sameBusiness(me, x);
  const inProspects = either("name", true);
  if (inProspects) {
    const { data } = await db().from("tote_prospects").select(`${COLUMNS}, zip, website, instagram`).or(inProspects).limit(500);
    const hits = ((data ?? []) as unknown as (Prospect & Known)[]).filter(same);
    const hit = hits.find((x) => x.pack_token) ?? hits[0];
    if (hit) return hit;
  }
  // Packs made by hand have no prospect yet: make one, so requests can hang off it
  const inPacks = either("business_name", false);
  if (!inPacks) return null;
  const { data } = await db().from("tote_lead_packs").select("token, business_name, area, website").or(inPacks).order("created_at", { ascending: false }).limit(500);
  const pack = ((data ?? []) as { token: string; business_name: string; area: string | null; website: string | null }[]).find((x) => same({ name: x.business_name, area: x.area ?? "", website: x.website, instagram: null }));
  if (!pack) return null;
  const row = { key: prospectKey({ ...who, website: pack.website ?? who.website }), name: pack.business_name, area: pack.area ?? who.area, zip: who.zip, website: pack.website ?? who.website, instagram: who.instagram, source: "rentals_page", status: "ready", pack_token: pack.token };
  const { data: made } = await db().from("tote_prospects").insert(row).select(COLUMNS).maybeSingle();
  return (made as Prospect | null) ?? null;
}

interface Asked {
  id: string;
  prospect_id: string;
  email_key: string;
  status: string;
  sends: number;
  tote_prospects: (Prospect & { zip: string | null }) | null;
}

/** Save the request, build the pack now if it isn't there, and email the link */
export async function askForPack(ask: PackAsk): Promise<PackOutcome> {
  const name = businessName(ask.name);
  const place = packArea(ask.area);
  const email = packEmail(ask.email);
  if (!name) return { state: "error", error: "Add your business name, without a web address in it." };
  if (!place) return { state: "error", error: "We couldn't find that place. Use a city and state, like Mesa, AZ, or a ZIP code." };
  if (!email) return { state: "error", error: "Check your email address. We send your lead pack there." };
  if (isDisposableEmail(email)) return { state: "error", error: "Use an email you check. We send your lead pack there." };

  const since = new Date(Date.now() - DAY).toISOString();
  const today = await count(db().from("tote_pack_requests").select("id", { count: "exact", head: true }).gte("created_at", since));
  if (today >= MAX_PER_DAY) return { state: "error", error: "We've made all the lead packs we can today. Try again tomorrow." };

  const shown = snapshotFacts(ask.shown);
  const who: Who = { name, area: place.area, zip: place.zip, website: ask.website, instagram: igHandle(ask.instagram) };
  const person = emailKey(email);
  const { data: before } = await db().from("tote_pack_requests").select(`id, prospect_id, email_key, status, sends, tote_prospects(${COLUMNS}, zip)`).eq("email_key", person).limit(200);
  // What this person has had, or has coming
  const asked = ((before ?? []) as unknown as Asked[]).filter((r) => r.tote_prospects);
  const theirs = asked.filter((r) => r.sends > 0 || ((r.status === "waiting" || r.status === "sending") && r.tote_prospects!.status !== "skipped"));

  const reason = await whyNoPack(who);
  // This business under any name we know it by; or this person's pack for the same area, whatever they call it now
  const match = (await known(who, email)) ?? theirs.find((r) => samePlace(who, r.tote_prospects!))?.tote_prospects ?? null;
  const have = await packState(match);
  const mine = match && theirs.find((r) => r.prospect_id === match.id);

  if (reason?.why !== "member" && have !== "member" && have !== "talking") {
    if (have === "used") return { state: "used", who: "business" };
    if (!mine) {
      if (new Set(theirs.map((r) => r.prospect_id)).size >= MAX_BUSINESSES) return { state: "used", who: "person" };
      if (have === "good") {
        const { data } = await db().from("tote_pack_requests").select("email_key").eq("prospect_id", match!.id).gt("sends", 0).limit(200);
        if (new Set((data ?? []).map((r) => r.email_key as string)).size >= MAX_PEOPLE) return { state: "used", who: "business" };
      }
    } else if (mine.sends >= MAX_SENDS) return { state: "used", who: "business" };
  }

  const p = await prospectFor(who, reason?.text ?? null, shown, match);
  if (!p) return { state: "error", error: "That didn't save. Try again." };
  const held: PackOutcome | null =
    reason?.why === "member" || have === "member" ? { state: "member" } : have === "talking" ? { state: "talking" } : reason && have !== "good" ? { state: "taken", area: place.area.split(",")[0] } : null;

  // One row per person and business: asking again reuses it
  const status = held ? "held" : "waiting";
  let requestId = asked.find((r) => r.prospect_id === p.id)?.id;
  if (requestId) await db().from("tote_pack_requests").update({ status, tries: 0, email }).eq("id", requestId).neq("status", "sending");
  else {
    const { data, error } = await db()
      .from("tote_pack_requests")
      .insert({ prospect_id: p.id, email, email_key: person, status, reason: held ? (reason?.text ?? held.state) : null })
      .select("id")
      .single();
    if (error || !data) return { state: "error", error: "That didn't save. Try again." };
    requestId = data.id as string;
  }
  if (held) {
    tellUs(who, email, held.state === "taken" ? `No pack was made: ${reason!.text}` : held.state === "member" ? "They look like a business we already have." : "They already have a pack with an agreed plan, so it wasn't sent.");
    return held;
  }

  if (have !== "good") {
    if (today >= NOW_PER_DAY) return { state: "later" };
    const built = await buildAsked(p.id);
    if (built === "thin") return { state: "error", error: `We couldn't find enough partners around ${place.area} to be useful. Try the nearest bigger city.` };
    if (built !== "built") return { state: "later" };
  }
  const sent = (await sendAskedPacks(p.id)).find((x) => x.id === requestId);
  if (!sent) return { state: "later" };
  tellUs(who, email, `${have === "good" ? "They already had a pack, so the same one was sent" : "Their pack was sent"}: ${sent.url}`);
  // A sketch of their site, for when they open it. The hourly job makes it if this doesn't finish.
  after(() => sketchPack(sent.token).catch((e) => console.error("[pack-request] sketch:", e)));
  return have === "good" ? { state: "again", business: p.name } : { state: "sent", leads: sent.leads, withContact: sent.withContact };
}

/** The business's prospect row, made or brought up to date */
async function prospectFor(who: Who, skip: string | null, shown: SnapshotFacts | null, match: Prospect | null): Promise<Prospect | null> {
  const key = prospectKey(who);
  const now = new Date().toISOString();
  const find = async () => (await db().from("tote_prospects").select(COLUMNS).eq("key", key).maybeSingle()).data as Prospect | null;
  const had = match ?? (await find());
  if (had) {
    // Nothing built yet: what they just told us is better than what we had
    if (!skip && (had.status === "skipped" || had.status === "failed" || had.status === "queued")) {
      const patch = { name: who.name, area: who.area, zip: who.zip, status: "queued", attempts: 0, skip_reason: null, last_error: null, updated_at: now };
      const { data } = await db().from("tote_prospects").update(patch).eq("id", had.id).eq("status", had.status).select(COLUMNS).maybeSingle();
      return (data as Prospect | null) ?? find();
    }
    return had;
  }
  const { data } = await db()
    .from("tote_prospects")
    .insert({
      key,
      name: who.name,
      area: who.area,
      zip: who.zip,
      website: who.website,
      instagram: who.instagram,
      details: reportedDetails({ ...shown, instagram: who.instagram ?? undefined, zip: who.zip ?? undefined }),
      source: "rentals_page",
      status: skip ? "skipped" : "queued",
      skip_reason: skip,
    })
    .select(COLUMNS)
    .maybeSingle();
  // Two at once: the other one saved it
  return (data as Prospect | null) ?? find();
}

export interface SentPack {
  id: string;
  token: string;
  url: string;
  leads: number;
  withContact: number;
}

/** Emails every waiting request whose pack is ready: one business's, or all of them (hourly) */
export async function sendAskedPacks(prospectId?: string): Promise<SentPack[]> {
  let q = db()
    .from("tote_pack_requests")
    .select("id, email, tries, sends, tote_prospects!inner(name, area, status, pack_token)")
    .eq("status", "waiting")
    .eq("tote_prospects.status", "ready")
    .lt("tries", MAX_TRIES)
    .order("created_at", { ascending: true })
    .limit(20);
  if (prospectId) q = q.eq("prospect_id", prospectId);
  const { data } = await q;
  const rows = (data ?? []) as unknown as { id: string; email: string; tries: number; sends: number; tote_prospects: { name: string; area: string; pack_token: string | null } }[];
  const out = await Promise.all(
    rows.map(async (r): Promise<SentPack | null> => {
      const token = r.tote_prospects.pack_token;
      if (!token) return null;
      const { data: row } = await db().from("tote_lead_packs").select("pack, expires_at").eq("token", token).maybeSingle();
      const n = row ? normalizeLeadPack(row.pack) : null;
      if (!n?.ok) return null;
      // Ours to send: nobody else's run has it
      const { data: claimed } = await db().from("tote_pack_requests").update({ status: "sending", tries: r.tries + 1 }).eq("id", r.id).eq("status", "waiting").select("id");
      if (!claimed?.length) return null;
      const groups = n.pack.groups;
      const all = groups.flatMap((g) => g.leads);
      const url = leadPackUrl(token);
      const sent = await sendLeadPackEmail(r.email, { requestId: r.id, business: n.pack.business.name, area: n.pack.business.area || r.tote_prospects.area, url, leads: all.length, expires: (row!.expires_at as string | null) ?? null, groups: groups.map((g) => ({ title: g.title, leads: g.leads.length })) }).catch(() => ({ success: false }));
      await db().from("tote_pack_requests").update(sent.success ? { status: "sent", sends: r.sends + 1, sent_at: new Date().toISOString() } : { status: "waiting" }).eq("id", r.id);
      return sent.success ? { id: r.id, token, url, leads: all.length, withContact: all.filter((l) => l.phone || l.email).length } : null;
    }),
  );
  return out.filter((x) => x !== null);
}
