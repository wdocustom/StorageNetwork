// /success-stories/<slug> — how one tote rental business grew: where it
// started, week by week, now, and the outreach behind it (counts only).
// Drafts are visible to admins with ?preview=1, never indexed.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { cachedStory, storyBySlug, type LoadedStory } from "@/lib/server/success-stories";
import StoryArticle from "../StoryArticle";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ preview?: string }> };

async function isAdmin(): Promise<boolean> {
  const user = await getAuthenticatedUser().catch(() => null);
  if (!user) return false;
  const { data } = await getServiceClient().from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
  return !!data?.is_admin;
}

async function loadStory(slug: string, preview: boolean): Promise<LoadedStory | null> {
  if (preview && (await isAdmin())) return storyBySlug(slug, { includeDrafts: true });
  return cachedStory(slug).catch(() => null);
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const s = await loadStory(slug, (await searchParams).preview === "1");
  if (!s) return { title: "Not found", robots: { index: false } };
  const place = [s.business.city, s.business.state].filter(Boolean).join(", ");
  const title = `${s.story.headline || s.business.name} | Success stories | Storage Network`;
  const description = s.story.summary || `How ${s.business.name}${place ? ` in ${place}` : ""} grew a tote rental business, by the numbers.`;
  const image = s.story.images[0]?.url;
  return {
    title,
    description,
    alternates: { canonical: `/success-stories/${s.story.slug}` },
    robots: s.story.status === "published" ? undefined : { index: false },
    openGraph: { title, description, type: "article", ...(image ? { images: [{ url: image }] } : {}) },
  };
}

export default async function StoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const s = await loadStory(slug, (await searchParams).preview === "1");
  if (!s) notFound();
  return <StoryArticle story={s.story} business={s.business} view={s.view} />;
}
