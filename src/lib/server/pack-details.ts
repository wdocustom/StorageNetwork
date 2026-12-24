import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { hostOf, isDirectory, parseModelJson, themeColor } from "@/lib/lead-research";
import { gemini, geminiImage, getPage } from "@/lib/server/gemini";
import { claimServiceZips, clampRadius, zipsInRadius } from "@/lib/server/tote-zip-claims";
import {
  detailsPrompt,
  EMPTY_DETAILS,
  fillPatch,
  logoCandidates,
  mergeDetails,
  pagesToRead,
  pageText,
  readDetails,
  scriptsToRead,
  scriptText,
  startingZip,
  storedDetails,
  type PackDetails,
} from "@/lib/pack-details";
import { readPrefilled, type Prefilled } from "@/lib/pack-prefilled";

// Pack details (src/lib/pack-details.ts): read when a pack is built, kept on
// the pack, and used to fill in a business when it signs up.

const db = () => getServiceClient();
const PAGES = 6;
/** Raise when the reader gets better: packs read by an older one are read again */
export const READER = 3;
/** Across all readers, so a better one still gets its turn */
export const MAX_TRIES = 6;
const BUCKET = "tote-business-branding";
const IMAGE_EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

const logoPrompt = (name: string) => `This picture is from the website of a tote rental business called "${name}". Reply with JSON only: {"isLogo":true,"readsOnWhite":true,"color":""}
- isLogo: true only if it is this business's own logo: it shows the name, part of the name or its initials. False for a photo, a banner, another company's badge, or a plain icon or abstract shape with no words (website builders put their own there).
- readsOnWhite: true if it would be clearly visible on a white background (false for a white or very pale logo).
- color: the logo's main brand color as a hex code ("#E8649A"), "" if it is only black, white or gray.`;

/** Their logo, copied to our storage, and its main color */
async function findLogo(name: string, html: string, base: string, folder: string): Promise<{ url: string | null; color: string | null }> {
  let color: string | null = null;
  for (const src of logoCandidates(html, base)) {
    try {
      const r = await fetch(src, { signal: AbortSignal.timeout(8000) });
      const type = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      if (!r.ok || !IMAGE_EXT[type]) continue;
      const bytes = Buffer.from(await r.arrayBuffer());
      if (bytes.length < 500 || bytes.length > 2 * 1024 * 1024) continue;
      const seen = parseModelJson<{ isLogo?: boolean; readsOnWhite?: boolean; color?: string }>(await geminiImage(logoPrompt(name), type, bytes.toString("base64")), "object");
      if (!seen?.isLogo) continue;
      // The same rule as a site's theme color: nothing near white or black
      color = themeColor(`<meta name="theme-color" content="${/^#[0-9a-f]{6}$/i.test(seen.color ?? "") ? seen.color : ""}">`);
      if (!seen.readsOnWhite) return { url: null, color };
      const path = `packs/${folder}/logo-${Date.now()}.${IMAGE_EXT[type]}`;
      const { error } = await db().storage.from(BUCKET).upload(path, bytes, { contentType: type });
      if (error) {
        console.error("[pack-details] logo copy failed:", error.message);
        return { url: null, color };
      }
      return { url: db().storage.from(BUCKET).getPublicUrl(path).data.publicUrl, color };
    } catch {
      /* try the next one */
    }
  }
  return { url: null, color };
}

/** What their website says. null when it couldn't be read (try again later). */
export async function gatherDetails(b: { name: string; website: string | null; area: string; notes?: string | null }, folder: string): Promise<PackDetails | null> {
  const host = hostOf(b.website);
  const notes = b.notes ?? null;
  if (!host || isDirectory(host)) {
    const reply = notes ? parseModelJson((await gemini(detailsPrompt(b.name, b.area, "", notes), null)).text, "object") : null;
    return { ...EMPTY_DETAILS, booking: readDetails(reply, { text: "", html: "", notes }).booking };
  }
  const home = await getPage(b.website!);
  if (!home?.html) return null;
  const more = (await Promise.all(pagesToRead(home.html, home.url, PAGES).map((u) => getPage(u)))).filter((p) => p?.html && hostOf(p.url) === hostOf(home.url));
  // Prices and questions first, so a long site doesn't push them out
  const texts = [pageText(home.html).slice(0, 12_000), ...more.map((p) => pageText(p!.html).slice(0, 12_000))];
  const htmls = [home.html, ...more.map((p) => p!.html)];
  // Next to nothing on the page: it's built in the browser, and its words are in its scripts
  if (texts.join("").length < 800) {
    const scripts = (await Promise.all(scriptsToRead(home.html, home.url, 4).map((u) => getPage(u, 3_000_000)))).filter((p) => p?.html);
    texts.push(...scripts.map((p) => scriptText(p!.html)));
    htmls.push(...scripts.map((p) => p!.html));
  }
  const text = texts.join("\n\n").trim();
  const html = htmls.join("\n");
  const [reply, logo] = await Promise.all([
    text.length > 200 || notes ? gemini(detailsPrompt(b.name, b.area, text, notes), null) : null,
    findLogo(b.name, home.html, home.url, folder),
  ]);
  const parsed = reply ? parseModelJson(reply.text, "object") : {};
  if (!parsed) return null;
  return { ...readDetails(parsed, { text, html, notes }), readChars: text.length, logoUrl: logo.url, color: themeColor(home.html) ?? logo.color };
}

interface PackRow {
  id: string;
  token: string;
  business_name: string;
  website: string | null;
  area: string | null;
  details: unknown;
  details_at: string | null;
  details_tries: number;
  pack: { business?: { website?: string | null; area?: string | null } };
}
const PACK_COLUMNS = "id, token, business_name, website, area, details, details_at, details_tries, pack";

async function gatherForPack(row: PackRow): Promise<PackDetails | null> {
  // Grokbot's sightings are kept with the prospect, and fill what the site doesn't say
  const { data: prospect } = await db().from("tote_prospects").select("details, instagram, note").eq("pack_token", row.token).limit(1).maybeSingle();
  const reported = mergeDetails(
    // Read before: start over, so what we now leave out doesn't come back
    row.details_at ? null : storedDetails(row.details),
    mergeDetails((prospect?.details as Partial<PackDetails>) ?? null, prospect?.instagram ? { instagram: `https://www.instagram.com/${prospect.instagram}` } : null),
  );
  const website = row.website ?? row.pack.business?.website ?? null;
  let site: PackDetails | null = null;
  try {
    site = await gatherDetails({ name: row.business_name, website, area: row.area ?? row.pack.business?.area ?? "", notes: (prospect?.note as string | null) ?? null }, row.token);
  } catch (err) {
    console.error("[pack-details]", err instanceof Error ? err.message : err);
  }
  const details = mergeDetails(site, reported);
  await db()
    .from("tote_lead_packs")
    .update({ details: { ...details, ...(site ? { v: READER, readChars: site.readChars ?? 0 } : {}) }, details_tries: row.details_tries + 1, ...(site ? { details_at: new Date().toISOString() } : {}) })
    .eq("id", row.id);
  return details;
}

/** Look up a pack's business now, if that hasn't been done */
export async function ensurePackDetails(token: string): Promise<PackDetails | null> {
  const { data } = await db().from("tote_lead_packs").select(PACK_COLUMNS).eq("token", token).maybeSingle();
  if (!data) return null;
  const row = data as unknown as PackRow;
  return row.details_at || row.details_tries >= MAX_TRIES ? storedDetails(row.details) : gatherForPack(row);
}

/** Packs made before we kept details, or whose site didn't answer (the hourly pack job) */
export async function backfillPackDetails(limit: number): Promise<number> {
  const { data } = await db()
    .from("tote_lead_packs")
    .select(PACK_COLUMNS)
    .or(`details_at.is.null,details->>v.is.null,details->>v.neq.${READER}`)
    .is("business_id", null)
    .lt("details_tries", MAX_TRIES)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(limit);
  const rows = (data ?? []) as unknown as PackRow[];
  for (let i = 0; i < rows.length; i += 2) await Promise.all(rows.slice(i, i + 2).map((r) => gatherForPack(r).catch(() => null)));
  return rows.length;
}

/**
 * Fill a business's blank settings. Never replaces something the owner has
 * set: each column is written only if it's still what we read. Returns what
 * was filled in.
 */
export async function fillBusiness(
  businessId: string,
  d: PackDetails,
  opts: { fresh?: boolean; website?: string | null; also?: string[]; samplePrices?: boolean; /** The delivery area: a ZIP to use as is, or false to leave it alone */ area?: string | false } = {},
): Promise<string[]> {
  const { data } = await db().from("tote_businesses").select("*").eq("id", businessId).maybeSingle();
  if (!data) return [];
  const b = data as Record<string, unknown>;
  const patch = fillPatch(b, d, opts.fresh === true, opts.website ?? null);
  const filled: string[] = [...(opts.also ?? [])];
  if (Object.keys(patch).length) {
    // Saved by the owner in the meantime (updated_at moved): leave it to them
    const { data: ok, error } = await db()
      .from("tote_businesses")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", businessId)
      .eq("updated_at", b.updated_at as string)
      .select("id");
    if (error) console.error("[pack-details] fill failed:", error.message);
    else if (ok?.length) filled.push(...Object.keys(patch));
  }
  if (!b.home_zip && opts.area !== false) {
    const zip = opts.area || startingZip(d, b.city as string | null, b.state as string | null);
    if (zip) {
      const radius = clampRadius(d.radiusMiles ?? 25);
      try {
        const { data: ok } = await db().from("tote_businesses").update({ home_zip: zip, service_radius_miles: radius }).eq("id", businessId).is("home_zip", null).select("id");
        if (ok?.length) {
          await claimServiceZips(businessId, b.slug as string, zipsInRadius(zip, radius));
          filled.push("home_zip");
        }
      } catch (e) {
        console.error("[pack-details] service area failed:", e);
      }
    }
  }
  if (filled.length || opts.samplePrices) {
    const before = readPrefilled(b.prefilled);
    const next: Prefilled = { fields: [...new Set([...(before?.fields ?? []), ...filled])], samplePrices: opts.samplePrices ?? before?.samplePrices ?? false, seen: false };
    await db().from("tote_businesses").update({ prefilled: next }).eq("id", businessId);
  }
  return filled;
}
