import { randomUUID } from "crypto";
import { z } from "zod";
import { generateObject } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { GEMINI_MODEL, describeAIError } from "@/lib/ai-provider";
import { getServiceClient } from "@/lib/supabase-server";

// ═══════════════════════════════════════════════════════════════════════════
// Tote condition photos (migration 207). The dispatch scanner keeps the frame
// it read each QR label from: "out" when a tote is loaded onto an order, "in"
// when it's checked back in. Each "in" photo is compared with the tote's last
// "out" photo by AI; a tote that looks damaged is flagged for the owner.
// "damage" photos are the ones attached to a damaged-tote charge.
// ═══════════════════════════════════════════════════════════════════════════

export const PHOTO_BUCKET = "tote-condition";
/** Up to ~3 MB of base64 (the browser sends a downscaled JPEG, ~150 KB) */
const MAX_BASE64 = 4_200_000;

export type PhotoKind = "out" | "in" | "damage";
export interface TotePhoto {
  id: string;
  kind: PhotoKind;
  url: string;
  createdAt: string;
  aiStatus: "ok" | "damage" | "unclear" | null;
  aiNote: string | null;
}

const db = () => getServiceClient();

/** "data:image/jpeg;base64,…" or bare base64 → bytes and type. Null when it isn't an image we take. */
export function decodeImage(input: string): { bytes: Buffer; type: string; ext: string } | null {
  if (typeof input !== "string" || input.length < 100 || input.length > MAX_BASE64) return null;
  const m = input.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  const type = m ? m[1] : "image/jpeg";
  const bytes = Buffer.from(m ? m[2] : input, "base64");
  if (bytes.length < 64) return null;
  // Check the bytes really are the image type (JPEG FFD8, PNG 89504E47, WebP RIFF....WEBP)
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const png = bytes.subarray(0, 4).toString("hex") === "89504e47";
  const webp = bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP";
  const actual = jpeg ? "image/jpeg" : png ? "image/png" : webp ? "image/webp" : null;
  if (!actual) return null;
  return { bytes, type: actual, ext: actual === "image/jpeg" ? "jpg" : actual === "image/png" ? "png" : "webp" };
}

/** Store a photo of a tote. The caller has checked the tote (and booking) belong to the business. */
export async function saveTotePhoto(input: {
  businessId: string;
  toteId: string;
  bookingId: string | null;
  kind: PhotoKind;
  image: string;
}): Promise<{ id: string; path: string } | null> {
  const img = decodeImage(input.image);
  if (!img) return null;
  const path = `${input.businessId}/${input.toteId}/${input.kind}-${Date.now()}-${randomUUID().slice(0, 8)}.${img.ext}`;
  const { error: upErr } = await db().storage.from(PHOTO_BUCKET).upload(path, img.bytes, { contentType: img.type, upsert: false });
  if (upErr) {
    console.error("[TotePhotos] upload failed:", upErr.message);
    return null;
  }
  const { data, error } = await db()
    .from("tote_photos")
    .insert({ business_id: input.businessId, tote_id: input.toteId, booking_id: input.bookingId, kind: input.kind, path })
    .select("id")
    .single();
  if (error || !data) return null;
  return { id: data.id as string, path };
}

/** Signed links to private photos (default one hour; emails get a year). */
export async function signedUrls(paths: string[], seconds = 3600): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!paths.length) return out;
  const { data } = await db().storage.from(PHOTO_BUCKET).createSignedUrls(paths, seconds);
  for (const d of data ?? []) if (d.path && d.signedUrl) out.set(d.path, d.signedUrl);
  return out;
}

type PhotoRow = { id: string; kind: PhotoKind; path: string; created_at: string; ai_status: TotePhoto["aiStatus"]; ai_note: string | null };
const COLS = "id, kind, path, created_at, ai_status, ai_note";

async function withUrls(rows: PhotoRow[], seconds?: number): Promise<TotePhoto[]> {
  const urls = await signedUrls(rows.map((r) => r.path), seconds);
  return rows
    .filter((r) => urls.has(r.path))
    .map((r) => ({ id: r.id, kind: r.kind, url: urls.get(r.path)!, createdAt: r.created_at, aiStatus: r.ai_status, aiNote: r.ai_note }));
}

/** A tote's photos from one booking: when it went out and when it came back, newest first. */
export async function bookingPhotos(toteId: string, bookingId: string | null): Promise<{ out: TotePhoto | null; in: TotePhoto | null }> {
  if (!bookingId) return { out: null, in: null };
  const { data } = await db().from("tote_photos").select(COLS).eq("tote_id", toteId).eq("booking_id", bookingId).in("kind", ["out", "in"]).order("created_at", { ascending: false }).limit(10);
  const rows = (data ?? []) as PhotoRow[];
  const pick = [rows.find((r) => r.kind === "out"), rows.find((r) => r.kind === "in")].filter(Boolean) as PhotoRow[];
  const photos = await withUrls(pick);
  return { out: photos.find((p) => p.kind === "out") ?? null, in: photos.find((p) => p.kind === "in") ?? null };
}

/** Specific photos of a tote, by id (for a damage charge), with links good for `seconds`. */
export async function photosById(businessId: string, toteId: string, ids: string[], seconds?: number): Promise<TotePhoto[]> {
  if (!ids.length) return [];
  const { data } = await db().from("tote_photos").select(COLS).eq("business_id", businessId).eq("tote_id", toteId).in("id", ids);
  return withUrls((data ?? []) as PhotoRow[], seconds);
}

// ── AI: did it come back damaged? ────────────────────────────────────────

const CompareSchema = z.object({
  status: z.enum(["ok", "damage", "unclear"]).describe("ok: no new damage visible · damage: new damage beyond normal wear is visible · unclear: the photo doesn't show enough of the tote to tell"),
  note: z.string().describe("One short sentence an owner can act on, e.g. 'Crack along the lid's right edge, not in the earlier photo.' Empty when ok."),
});

/**
 * Compare a check-in photo with the tote's last photo going out (same
 * booking when there is one) and record the result on the photo. Without an
 * "out" photo, look the check-in photo over on its own.
 */
export async function compareCheckIn(photoId: string): Promise<{ status: "ok" | "damage" | "unclear"; note: string | null } | null> {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) return null;
  const { data: inRow } = await db().from("tote_photos").select("id, tote_id, booking_id, path").eq("id", photoId).eq("kind", "in").maybeSingle();
  if (!inRow) return null;
  let outQ = db().from("tote_photos").select("path").eq("tote_id", inRow.tote_id as string).eq("kind", "out");
  if (inRow.booking_id) outQ = outQ.eq("booking_id", inRow.booking_id as string);
  const { data: outRow } = await outQ.order("created_at", { ascending: false }).limit(1).maybeSingle();

  const load = async (path: string) => {
    const { data } = await db().storage.from(PHOTO_BUCKET).download(path);
    return data ? new Uint8Array(await data.arrayBuffer()) : null;
  };
  const [after, before] = await Promise.all([load(inRow.path as string), outRow ? load(outRow.path as string) : Promise.resolve(null)]);
  if (!after) return null;

  const rules = `Moving totes are hard plastic bins with lids, rented out for moves. Photos are taken while scanning the QR label on the side of the tote, framed to show the whole tote. A dark strip along the bottom edge is a timestamp the scanner adds: ignore it.
Flag "damage" only for damage beyond normal wear that would stop the tote being rented again: cracks, splits, holes, broken or missing handles, a broken lid hinge or lid edge, deep gouges, melted or crushed sections, heavy staining or graffiti. Scuffs, light scratches, dust and dirt are normal wear: "ok".
Lighting and angle differences are not damage. If you can't see enough of the tote to judge, answer "unclear".`;
  try {
    const google = createGoogleGenerativeAI({ apiKey });
    const { object } = await generateObject({
      model: google(GEMINI_MODEL),
      schema: CompareSchema,
      messages: [
        {
          role: "user",
          content: before
            ? [
                { type: "text", text: `${rules}\nPhoto 1: the tote when it went out to the customer.` },
                { type: "image", image: before },
                { type: "text", text: "Photo 2: the same tote when it came back. Is there new damage in photo 2 that isn't in photo 1?" },
                { type: "image", image: after },
              ]
            : [
                { type: "text", text: `${rules}\nThis is the tote when it came back from a customer. Is it damaged?` },
                { type: "image", image: after },
              ],
        },
      ],
    });
    const note = object.status === "ok" ? null : object.note.trim().slice(0, 300) || null;
    await db().from("tote_photos").update({ ai_status: object.status, ai_note: note }).eq("id", photoId);
    return { status: object.status, note };
  } catch (err) {
    console.error("[TotePhotos] compare failed:", describeAIError(err));
    return null;
  }
}
