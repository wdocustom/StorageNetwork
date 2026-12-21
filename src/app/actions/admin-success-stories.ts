"use server";

import { revalidateTag } from "next/cache";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { isDemoSlug } from "@/lib/tote-business";
import { submitToIndexNow } from "@/lib/server/indexnow";
import { IMAGE_STAGES, socialLink, storySlug, type ImageStage, type SocialNumbers, type StoryImage, type StoryRow } from "@/lib/success-stories";

// Admin editor for success stories (/dashboard/admin/success-stories).

const db = () => getServiceClient();
const BUCKET = "success-stories";
const BASE = "https://storage-network.app";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function requireAdmin(): Promise<void> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Not authenticated");
  const { data } = await db().from("profiles").select("is_admin").eq("id", user.id).single();
  if (!data?.is_admin) throw new Error("Admin access required");
}

export async function isSuccessStoriesAdmin(): Promise<boolean> {
  try {
    await requireAdmin();
    return true;
  } catch {
    return false;
  }
}

export interface AdminStoryBusiness {
  id: string;
  name: string;
  slug: string;
  status: string;
  city: string | null;
  state: string | null;
  createdAt: string;
  story: StoryRow | null;
  social: Array<{ date: string } & SocialNumbers>;
}

const STORY_COLS = "id, business_id, slug, status, headline, summary, body, before_note, quote, quote_by, social_url, images, published_at, updated_at";

export async function adminStoryBusinesses(): Promise<AdminStoryBusiness[]> {
  await requireAdmin();
  const [biz, stories, manual] = await Promise.all([
    db().from("tote_businesses").select("id, name, slug, status, city, state, created_at").order("created_at", { ascending: false }).limit(500),
    db().from("success_stories").select(STORY_COLS).limit(500),
    db().from("tote_business_snapshots").select("business_id, period_start, metrics").eq("kind", "manual").order("period_start").limit(5000),
  ]);
  const byBiz = new Map(((stories.data ?? []) as StoryRow[]).map((s) => [s.business_id, s]));
  return (biz.data ?? [])
    .filter((b) => !isDemoSlug(b.slug as string))
    .map((b) => ({
      id: b.id as string,
      name: b.name as string,
      slug: b.slug as string,
      status: b.status as string,
      city: (b.city as string | null) ?? null,
      state: (b.state as string | null) ?? null,
      createdAt: b.created_at as string,
      story: byBiz.get(b.id as string) ?? null,
      social: (manual.data ?? [])
        .filter((m) => m.business_id === b.id)
        .map((m) => ({ date: m.period_start as string, ...((m.metrics ?? {}) as SocialNumbers) })),
    }));
}

export interface StoryFields {
  slug: string;
  headline: string;
  summary: string;
  body: string;
  before_note: string;
  quote: string;
  quote_by: string;
  social_url: string;
}

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.trim().slice(0, n) : "");

function refresh() {
  try {
    revalidateTag("success-stories");
  } catch {
    /* outside a request: the 30-minute cache catches up */
  }
}

/** Create or update a business's story (stays draft until published) */
export async function saveStory(businessId: string, fields: StoryFields): Promise<Result<{ story: StoryRow }>> {
  await requireAdmin();
  const slug = storySlug(fields.slug || "");
  if (!slug) return { ok: false, error: "Add a page address (letters, numbers and dashes)." };
  const social = clip(fields.social_url, 300);
  if (social && !socialLink(social)) return { ok: false, error: "The social link must be an Instagram, Facebook or TikTok address." };
  const { data: clash } = await db().from("success_stories").select("business_id").eq("slug", slug).maybeSingle();
  if (clash && clash.business_id !== businessId) return { ok: false, error: "Another story already uses that page address." };

  const row = {
    business_id: businessId,
    slug,
    headline: clip(fields.headline, 140),
    summary: clip(fields.summary, 400),
    body: clip(fields.body, 8000),
    before_note: clip(fields.before_note, 3000),
    quote: clip(fields.quote, 600),
    quote_by: clip(fields.quote_by, 120),
    social_url: social || null,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await db().from("success_stories").upsert(row, { onConflict: "business_id" }).select(STORY_COLS).single();
  if (error || !data) return { ok: false, error: error?.message ?? "Save failed" };
  refresh();
  return { ok: true, story: data as StoryRow };
}

export async function setStoryPublished(storyId: string, published: boolean): Promise<Result<{ story: StoryRow }>> {
  await requireAdmin();
  const { data: cur } = await db().from("success_stories").select("headline, published_at").eq("id", storyId).maybeSingle();
  if (!cur) return { ok: false, error: "Story not found" };
  if (published && !cur.headline) return { ok: false, error: "Add a headline before publishing." };
  const now = new Date().toISOString();
  const { data, error } = await db()
    .from("success_stories")
    .update({ status: published ? "published" : "draft", published_at: published ? cur.published_at ?? now : cur.published_at, updated_at: now })
    .eq("id", storyId)
    .select(STORY_COLS)
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? "Update failed" };
  refresh();
  if (published) await submitToIndexNow([`${BASE}/success-stories`, `${BASE}/success-stories/${(data as StoryRow).slug}`]);
  return { ok: true, story: data as StoryRow };
}

async function ensureBucket() {
  const { data } = await db().storage.getBucket(BUCKET);
  if (!data) await db().storage.createBucket(BUCKET, { public: true, fileSizeLimit: 10 * 1024 * 1024 });
}

/** Add a screenshot (Instagram, Facebook...) to the story */
export async function uploadStoryImage(storyId: string, imageBase64: string, contentType: string, stage: ImageStage, caption: string): Promise<Result<{ images: StoryImage[] }>> {
  await requireAdmin();
  if (!IMAGE_STAGES.includes(stage)) return { ok: false, error: "Pick before, along the way or now." };
  if (!/^image\/(png|jpeg|webp)$/.test(contentType)) return { ok: false, error: "Use a PNG, JPEG or WebP image." };
  const { data: story } = await db().from("success_stories").select("id, images").eq("id", storyId).maybeSingle();
  if (!story) return { ok: false, error: "Save the story first." };
  const buffer = Buffer.from(imageBase64, "base64");
  if (!buffer.length || buffer.length > 10 * 1024 * 1024) return { ok: false, error: "Images up to 10 MB." };
  await ensureBucket();
  const ext = contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg";
  const path = `${storyId}/${Date.now()}.${ext}`;
  const { error: upErr } = await db().storage.from(BUCKET).upload(path, buffer, { contentType, upsert: false });
  if (upErr) return { ok: false, error: upErr.message };
  const url = db().storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const images = [...((story.images as StoryImage[] | null) ?? []), { url, caption: clip(caption, 200), stage }];
  const { error } = await db().from("success_stories").update({ images, updated_at: new Date().toISOString() }).eq("id", storyId);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true, images };
}

/** Edit captions and stages, reorder or remove pictures */
export async function setStoryImages(storyId: string, images: StoryImage[]): Promise<Result<{ images: StoryImage[] }>> {
  await requireAdmin();
  const { data: story } = await db().from("success_stories").select("images").eq("id", storyId).maybeSingle();
  if (!story) return { ok: false, error: "Story not found" };
  // Only pictures already on the story (no outside URLs)
  const known = new Set(((story.images as StoryImage[] | null) ?? []).map((i) => i.url));
  const clean = images
    .filter((i) => known.has(i.url) && IMAGE_STAGES.includes(i.stage))
    .map((i) => ({ url: i.url, caption: clip(i.caption, 200), stage: i.stage }));
  const { error } = await db().from("success_stories").update({ images: clean, updated_at: new Date().toISOString() }).eq("id", storyId);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true, images: clean };
}

/** Record social numbers by hand (followers, posts...) for a date */
export async function saveSocialNumbers(businessId: string, date: string, n: SocialNumbers): Promise<Result> {
  await requireAdmin();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "Pick a date." };
  const int = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined);
  const metrics: SocialNumbers = { followers: int(n.followers), following: int(n.following), posts: int(n.posts), note: clip(n.note, 300) || undefined };
  if (metrics.followers === undefined && metrics.posts === undefined && metrics.following === undefined) return { ok: false, error: "Add at least one number." };
  const { error } = await db()
    .from("tote_business_snapshots")
    .upsert({ business_id: businessId, kind: "manual", period_start: date, period_end: date, metrics }, { onConflict: "business_id,kind,period_start" });
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}

export async function deleteSocialNumbers(businessId: string, date: string): Promise<Result> {
  await requireAdmin();
  const { error } = await db().from("tote_business_snapshots").delete().eq("business_id", businessId).eq("kind", "manual").eq("period_start", date);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}
