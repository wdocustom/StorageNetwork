import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { parseModelJson } from "@/lib/lead-research";
import { MAX_TRIES as DETAIL_TRIES, READER } from "@/lib/server/pack-details";
import { geminiDraw, geminiImages } from "@/lib/server/gemini";
import { isDemoSlug, type ToteBusinessPlan } from "@/lib/tote-business";
import {
  ART_CHECK,
  artPrompt,
  DEFAULT_BRAND_COLOR,
  hasOwnLook,
  lookPrompt,
  LOOK_VERSION,
  readArtCheck,
  readIdea,
  readLook,
  type LookBrief,
  type StoredLook,
} from "@/lib/site-look";

// Makes a business's look (src/lib/site-look.ts): an idea from its name, words
// and logo, then a picture of it, checked before anyone sees it.

const db = () => getServiceClient();
const BUCKET = "tote-business-branding";
/** Words and ideas need a stronger model than the lead research one */
const IDEA_MODEL = "gemini-3.5-flash";
const MAX_TRIES = 3;
const RETRY_WITHIN_MS = 15_000;
/** New designs an owner can ask for in a day */
const DAILY = 5;

async function loadLogo(url: string | null): Promise<{ mime: string; data: string } | null> {
  if (!url?.startsWith("https://")) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const mime = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!r.ok || !/^image\/(png|jpeg|webp)$/.test(mime)) return null;
    const bytes = Buffer.from(await r.arrayBuffer());
    return bytes.length > 4 * 1024 * 1024 ? null : { mime, data: bytes.toString("base64") };
  } catch {
    return null;
  }
}

/** A look for this business, or null when no usable idea came back */
export async function makeLook(b: Omit<LookBrief, "hasLogo"> & { logoUrl: string | null }, folder: string): Promise<StoredLook | null> {
  const started = Date.now();
  const logo = await loadLogo(b.logoUrl);
  const brief: LookBrief = { ...b, hasLogo: !!logo };
  const idea = readIdea(parseModelJson(await geminiImages(lookPrompt(brief), logo ? [logo] : [], { model: IDEA_MODEL, temperature: 1 }), "object"));
  if (!idea) return null;
  const color = b.color ?? idea.color ?? "#0E1A2B";
  const look: StoredLook = {
    v: LOOK_VERSION,
    font: idea.font,
    shape: idea.shape,
    ground: idea.ground,
    headline: idea.headline,
    steps: idea.steps,
    pick: idea.pick,
    signoff: idea.signoff,
    art: null,
    artAlt: idea.alt,
    color: b.color ? null : color,
    madeAt: new Date().toISOString(),
  };
  for (let i = 0; i < 2 && !look.art; i++) {
    // No time for another picture: a later run tries again
    if (i && Date.now() - started > RETRY_WITHIN_MS) break;
    try {
      const art = await geminiDraw(artPrompt(idea, color, !!logo), logo);
      if (!art || !/^image\/(png|jpeg)$/.test(art.mime)) continue;
      const ok = readArtCheck(parseModelJson(await geminiImages(ART_CHECK, [art]), "object"), idea.ground);
      if (!ok) continue;
      const path = `looks/${folder}/${Date.now()}.${art.mime === "image/png" ? "png" : "jpg"}`;
      const { error } = await db().storage.from(BUCKET).upload(path, Buffer.from(art.data, "base64"), { contentType: art.mime, cacheControl: "31536000" });
      if (error) throw new Error(error.message);
      look.art = db().storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      look.ground = ok.ground;
    } catch (err) {
      console.error("[site-look] picture failed:", err instanceof Error ? err.message : err);
    }
  }
  return look;
}

const BIZ = "id, slug, name, tagline, city, plan, logo_url, brand_color, max_marketing_status, look, look_tries";
type Row = {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  city: string | null;
  plan: ToteBusinessPlan;
  logo_url: string | null;
  brand_color: string;
  max_marketing_status: string | null;
  look: unknown;
  look_tries: number;
};

/** Make (or, with `again`, replace) a business's look */
export async function makeBusinessLook(id: string, again = false): Promise<{ ok: true; look: StoredLook } | { ok: false; error: string }> {
  const { data } = await db().from("tote_businesses").select(BIZ).eq("id", id).maybeSingle();
  const b = data as unknown as Row | null;
  if (!b || !hasOwnLook(b) || isDemoSlug(b.slug)) return { ok: false, error: "This comes with your own brand." };
  const before = readLook(b.look);
  if (before && !again) return { ok: true, look: before };
  if (!again && b.look_tries >= MAX_TRIES) return { ok: false, error: "We couldn't make a design yet. Ask for one below." };
  const day = new Date(Date.now() - 86_400_000).toISOString();
  const made = (before?.made ?? []).filter((t) => t > day);
  if (made.length >= DAILY) return { ok: false, error: `That's ${DAILY} designs today. Try again tomorrow.` };
  // One at a time: whoever moves the counter first does the work
  const { data: mine } = await db().from("tote_businesses").update({ look_tries: b.look_tries + 1 }).eq("id", id).eq("look_tries", b.look_tries).select("id");
  if (!mine?.length) return { ok: false, error: "A design is already on its way. Give it a minute." };
  try {
    const look = await makeLook(
      { name: b.name, tagline: b.tagline, city: b.city, color: b.brand_color === DEFAULT_BRAND_COLOR ? null : b.brand_color, logoUrl: b.logo_url, avoid: before ? `${before.headline} ${before.artAlt}` : null },
      id,
    );
    // A redo has to be a full one: never swap a picture for none
    if (!look || (before?.art && !look.art)) return { ok: false, error: "That one didn't come out right. Try again." };
    look.made = [...made, look.madeAt];
    const { error } = await db().from("tote_businesses").update({ look }).eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true, look };
  } catch (err) {
    console.error("[site-look]", err instanceof Error ? err.message : err);
    return { ok: false, error: "Couldn't make a design right now. Try again in a minute." };
  }
}

/** The hourly job: sites that should have a look and don't, then lead packs whose website has been read */
export async function backfillLooks(limit: number): Promise<number> {
  const { data: sites } = await db()
    .from("tote_businesses")
    .select("id, slug, plan, max_marketing_status")
    .is("look", null)
    .not("max_only", "is", true)
    .lt("look_tries", MAX_TRIES)
    .or("plan.eq.own_brand,max_marketing_status.in.(active,trialing)")
    .limit(limit);
  const jobs: (() => Promise<unknown>)[] = (sites ?? []).filter((b) => !isDemoSlug(b.slug as string)).map((b) => () => makeBusinessLook(b.id as string));
  if (jobs.length < limit) {
    const { data: packs } = await db()
      .from("tote_lead_packs")
      .select("id, token, business_name, area, details, pack, look_tries")
      .is("look", null)
      .is("business_id", null)
      // Read by the current reader, so the sketch has their colors and logo (or it never will be)
      .not("details_at", "is", null)
      .or(`details->>v.eq.${READER},details_tries.gte.${DETAIL_TRIES}`)
      .lt("look_tries", MAX_TRIES)
      .gt("expires_at", new Date().toISOString())
      // Whoever opened theirs last is the likeliest to open it again
      .order("last_viewed_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(limit - jobs.length);
    jobs.push(...(packs ?? []).map((p) => () => makePackLook(p as unknown as PackRow)));
  }
  // Together: the run has to finish within about 30 seconds (see the prospect-packs job)
  await Promise.all(jobs.map((job) => job().catch((e) => console.error("[site-look]", e))));
  return jobs.length;
}

interface PackRow {
  id: string;
  token: string;
  business_name: string;
  area: string | null;
  look_tries: number;
  details: { tagline?: string | null; city?: string | null; color?: string | null; logoUrl?: string | null } | null;
  pack: { business?: { color?: string | null; area?: string | null } };
}

/** One pack's sketch now, if it doesn't have one */
export async function sketchPack(token: string): Promise<void> {
  const { data } = await db().from("tote_lead_packs").select("id, token, business_name, area, details, pack, look_tries").eq("token", token).is("look", null).lt("look_tries", MAX_TRIES).maybeSingle();
  if (data) await makePackLook(data as unknown as PackRow);
}

async function makePackLook(p: PackRow): Promise<void> {
  const { data: mine } = await db().from("tote_lead_packs").update({ look_tries: p.look_tries + 1 }).eq("id", p.id).eq("look_tries", p.look_tries).select("id");
  if (!mine?.length) return;
  const look = await makeLook(
    {
      name: p.business_name,
      tagline: p.details?.tagline ?? null,
      city: p.details?.city ?? p.area ?? p.pack.business?.area ?? null,
      color: p.pack.business?.color ?? p.details?.color ?? null,
      logoUrl: p.details?.logoUrl ?? null,
    },
    `packs-${p.id}`,
  );
  // A pack is a first impression: without a picture, try again next hour
  if (look?.art) await db().from("tote_lead_packs").update({ look }).eq("id", p.id);
}
