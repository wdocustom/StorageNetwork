import "server-only";
import { unstable_cache } from "next/cache";
import { getServiceClient } from "@/lib/supabase-server";
import { snapshotMetrics } from "@/lib/business-snapshots";
import { rowsFor } from "@/lib/server/business-snapshots";
import { storefrontUrl } from "@/lib/tote-business";
import { outreachCounts, storyView, type SnapshotRow, type StoryRow, type StoryView } from "@/lib/success-stories";

// Loads success stories for /success-stories. Published only, unless an
// admin previews a draft.

const db = () => getServiceClient();

export interface StoryBusiness {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  state: string | null;
  logoUrl: string | null;
  brandColor: string | null;
  bookingUrl: string | null;
  createdAt: string;
}

export interface LoadedStory {
  story: StoryRow;
  business: StoryBusiness;
  view: StoryView;
}

const STORY_COLS = "id, business_id, slug, status, headline, summary, body, before_note, quote, quote_by, social_url, images, published_at, updated_at";

async function businessFor(id: string): Promise<StoryBusiness | null> {
  const { data } = await db().from("tote_businesses").select("id, name, slug, city, state, logo_url, brand_color, status, created_at").eq("id", id).maybeSingle();
  if (!data) return null;
  return {
    id: data.id as string,
    name: data.name as string,
    slug: data.slug as string,
    city: (data.city as string | null) ?? null,
    state: (data.state as string | null) ?? null,
    logoUrl: (data.logo_url as string | null) ?? null,
    brandColor: (data.brand_color as string | null) ?? null,
    bookingUrl: data.status === "live" ? storefrontUrl(data.slug as string) : null,
    createdAt: data.created_at as string,
  };
}

/** The numbers for one business: snapshots, today's totals and outreach counts */
export async function storyNumbers(businessId: string, createdAt: string, now = new Date()): Promise<StoryView> {
  const today = now.toISOString().slice(0, 10);
  const tomorrow = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
  const [rows, snaps, contacts, leads] = await Promise.all([
    rowsFor(businessId),
    db().from("tote_business_snapshots").select("kind, period_start, period_end, metrics").eq("business_id", businessId).order("period_start").limit(500),
    db().from("tote_business_contacts").select("kind, stage").eq("business_id", businessId).eq("is_seed", false).limit(5000),
    db().from("max_leads").select("kind, status").eq("business_id", businessId).limit(5000),
  ]);
  const live = snapshotMetrics(rows, "0000", tomorrow).totals;
  return storyView({
    createdAt,
    snapshots: (snaps.data ?? []) as SnapshotRow[],
    live,
    outreach: outreachCounts((contacts.data ?? []) as { kind: string; stage: string }[], (leads.data ?? []) as { kind: string; status: string }[]),
    today,
  });
}

async function load(row: StoryRow | null): Promise<LoadedStory | null> {
  if (!row) return null;
  const business = await businessFor(row.business_id);
  if (!business) return null;
  const view = await storyNumbers(business.id, business.createdAt);
  return { story: { ...row, images: Array.isArray(row.images) ? row.images : [] }, business, view };
}

export async function storyBySlug(slug: string, opts: { includeDrafts?: boolean } = {}): Promise<LoadedStory | null> {
  let q = db().from("success_stories").select(STORY_COLS).eq("slug", slug);
  if (!opts.includeDrafts) q = q.eq("status", "published");
  const { data } = await q.maybeSingle();
  return load((data as StoryRow | null) ?? null);
}

export async function publishedStories(): Promise<LoadedStory[]> {
  const { data, error } = await db().from("success_stories").select(STORY_COLS).eq("status", "published").order("published_at", { ascending: false }).limit(100);
  if (error) throw new Error(error.message);
  const loaded = await Promise.all(((data ?? []) as StoryRow[]).map(load));
  return loaded.filter((s): s is LoadedStory => !!s);
}

/** Cached for the public pages: numbers refresh every 30 minutes */
export const cachedPublishedStories = unstable_cache(publishedStories, ["success-stories-published"], { revalidate: 1800, tags: ["success-stories"] });
export const cachedStory = unstable_cache((slug: string) => storyBySlug(slug), ["success-story"], { revalidate: 1800, tags: ["success-stories"] });

/** For the sitemap */
export async function publishedStorySlugs(): Promise<Array<{ slug: string; updatedAt: string }>> {
  const { data } = await db().from("success_stories").select("slug, updated_at").eq("status", "published").limit(1000);
  return (data ?? []).map((r) => ({ slug: r.slug as string, updatedAt: r.updated_at as string }));
}
