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
import { SITE_FACTS_PROMPT, packArea, packEmail } from "@/lib/pack-request";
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

/** Is this pack still good to send: up for another week, not taken, no plan already agreed? */
async function packState(token: string | null): Promise<"good" | "none" | "member" | "talking"> {
  if (!token) return "none";
  const { data } = await db().from("tote_lead_packs").select("pack, expires_at, business_id").eq("token", token).maybeSingle();
  if (!data) return "none";
  if (data.business_id) return "member";
  if ((data.pack as { plan?: string | null } | null)?.plan) return "talking";
  return Date.parse(data.expires_at as string) > Date.now() + 7 * DAY ? "good" : "none";
}

const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;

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
  const requests = () => db().from("tote_pack_requests").select("id", { count: "exact", head: true }).gte("created_at", since);
  const [today, theirs] = await Promise.all([count(requests()), count(requests().eq("email", email))]);
  if (theirs >= 5) return { state: "error", error: "You've asked for a few lead packs today. Check your inbox and spam folder, or try again tomorrow." };
  if (today >= MAX_PER_DAY) return { state: "error", error: "We've made all the lead packs we can today. Try again tomorrow." };

  const shown = snapshotFacts(ask.shown);
  const who = { name, area: place.area, zip: place.zip, website: ask.website, instagram: igHandle(ask.instagram) };
  const reason = await whyNoPack(who);
  const p = await prospectFor(who, reason?.text ?? null, shown);
  if (!p) return { state: "error", error: "That didn't save. Try again." };

  const have = await packState(p.pack_token);
  const held: PackOutcome | null =
    reason?.why === "member" || have === "member" ? { state: "member" } : have === "talking" ? { state: "talking" } : reason ? { state: "taken", area: place.area.split(",")[0] } : null;

  const { data: mine } = await db().from("tote_pack_requests").select("id").eq("prospect_id", p.id).eq("email", email).eq("status", "waiting").limit(1).maybeSingle();
  let requestId = mine?.id as string | undefined;
  if (!requestId) {
    const { data, error } = await db()
      .from("tote_pack_requests")
      .insert({ prospect_id: p.id, email, status: held ? "held" : "waiting", reason: held ? (reason?.text ?? held.state) : null })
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
  tellUs(who, email, `Their pack was sent: ${sent.url}`);
  // A sketch of their site, for when they open it. The hourly job makes it if this doesn't finish.
  after(() => sketchPack(sent.token).catch((e) => console.error("[pack-request] sketch:", e)));
  return { state: "sent", leads: sent.leads, withContact: sent.withContact };
}

/** The business's prospect row, made or brought up to date */
async function prospectFor(who: { name: string; area: string; zip: string | null; website: string | null; instagram: string | null }, skip: string | null, shown: SnapshotFacts | null): Promise<Prospect | null> {
  const columns = "id, name, area, status, updated_at, pack_token, attempts";
  const key = prospectKey(who);
  const now = new Date().toISOString();
  const find = async () => (await db().from("tote_prospects").select(columns).eq("key", key).maybeSingle()).data as Prospect | null;
  const had = await find();
  if (had) {
    // Nothing built yet: what they just told us is better than what we had
    if (!skip && (had.status === "skipped" || had.status === "failed" || had.status === "queued")) {
      const patch = { name: who.name, area: who.area, zip: who.zip, status: "queued", attempts: 0, skip_reason: null, last_error: null, updated_at: now };
      const { data } = await db().from("tote_prospects").update(patch).eq("id", had.id).eq("status", had.status).select(columns).maybeSingle();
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
    .select(columns)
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
    .select("id, email, tries, tote_prospects!inner(name, area, status, pack_token)")
    .eq("status", "waiting")
    .eq("tote_prospects.status", "ready")
    .lt("tries", MAX_TRIES)
    .order("created_at", { ascending: true })
    .limit(20);
  if (prospectId) q = q.eq("prospect_id", prospectId);
  const { data } = await q;
  const rows = (data ?? []) as unknown as { id: string; email: string; tries: number; tote_prospects: { name: string; area: string; pack_token: string | null } }[];
  const out = await Promise.all(
    rows.map(async (r): Promise<SentPack | null> => {
      const token = r.tote_prospects.pack_token;
      if (!token) return null;
      const { data: row } = await db().from("tote_lead_packs").select("pack").eq("token", token).maybeSingle();
      const n = row ? normalizeLeadPack(row.pack) : null;
      if (!n?.ok) return null;
      // Ours to send: nobody else's run has it
      const { data: claimed } = await db().from("tote_pack_requests").update({ status: "sending", tries: r.tries + 1 }).eq("id", r.id).eq("status", "waiting").select("id");
      if (!claimed?.length) return null;
      const groups = n.pack.groups;
      const all = groups.flatMap((g) => g.leads);
      const url = leadPackUrl(token);
      const sent = await sendLeadPackEmail(r.email, { requestId: r.id, business: n.pack.business.name, area: n.pack.business.area || r.tote_prospects.area, url, leads: all.length, groups: groups.map((g) => ({ title: g.title, leads: g.leads.length })) }).catch(() => ({ success: false }));
      await db().from("tote_pack_requests").update(sent.success ? { status: "sent", sent_at: new Date().toISOString() } : { status: "waiting" }).eq("id", r.id);
      return sent.success ? { id: r.id, token, url, leads: all.length, withContact: all.filter((l) => l.phone || l.email).length } : null;
    }),
  );
  return out.filter((x) => x !== null);
}
