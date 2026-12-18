"use server";

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { engineSettings, regenerateGuide, runGuideEngine, type EngineSettings, type RunSummary } from "@/lib/server/moving-guides";
import { waitingDemand } from "@/lib/server/moving-guide-leads";
import { planGuides, planMarkets } from "@/lib/moving-guides";
import { coveredCities } from "@/lib/server/tote-rental-cities";

// Admin controls for the moving-guide engine (/dashboard/admin/moving-guides).

async function requireAdmin(): Promise<void> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Not authenticated");
  const { data } = await getServiceClient().from("profiles").select("is_admin").eq("id", user.id).single();
  if (!data?.is_admin) throw new Error("Admin access required");
}

export async function isMovingGuidesAdmin(): Promise<boolean> {
  try {
    await requireAdmin();
    return true;
  } catch {
    return false;
  }
}

export interface AdminGuideRow {
  id: string;
  market: string;
  slug: string;
  topic: string;
  status: string;
  title: string;
  leads: number;
  score: number | null;
  issues: string[];
  publishedAt: string | null;
  updatedAt: string;
}

export interface MovingGuidesOverview {
  settings: EngineSettings;
  guides: AdminGuideRow[];
  markets: { slug: string; city: string; nearby: number; weight: number }[];
  planned: number;
  leads: { routed: number; waiting: number; notified: number; last30: number };
  demand: { city: string; slug: string; leads: number }[];
}

export async function movingGuidesOverview(): Promise<MovingGuidesOverview> {
  await requireAdmin();
  const db = getServiceClient();
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const [settings, guides, cities, leads, demand] = await Promise.all([
    engineSettings(),
    db.from("seo_guides").select("id, market_slug, slug, topic, status, title, leads, quality, published_at, updated_at").order("updated_at", { ascending: false }).limit(1000),
    coveredCities(),
    db.from("tote_demand_leads").select("status, created_at").limit(20000),
    waitingDemand(),
  ]);
  const markets = planMarkets(cities);
  const leadRows = (leads.data ?? []) as { status: string; created_at: string }[];
  return {
    settings,
    guides: ((guides.data ?? []) as { id: string; market_slug: string; slug: string; topic: string; status: string; title: string; leads: number; quality: { score?: number; issues?: string[] } | null; published_at: string | null; updated_at: string }[]).map((g) => ({
      id: g.id,
      market: g.market_slug,
      slug: g.slug,
      topic: g.topic,
      status: g.status,
      title: g.title,
      leads: g.leads,
      score: g.quality?.score ?? null,
      issues: g.quality?.issues ?? [],
      publishedAt: g.published_at,
      updatedAt: g.updated_at,
    })),
    markets: markets.map((m) => ({ slug: m.slug, city: `${m.city}, ${m.stateCode}`, nearby: m.nearby.length, weight: m.weight })),
    planned: planGuides(markets, new Date()).length,
    leads: {
      routed: leadRows.filter((l) => l.status === "routed").length,
      waiting: leadRows.filter((l) => l.status === "waiting").length,
      notified: leadRows.filter((l) => l.status === "notified").length,
      last30: leadRows.filter((l) => l.created_at >= since).length,
    },
    demand: demand.slice(0, 30),
  };
}

export async function saveMovingGuideSettings(input: { enabled: boolean; dailyCap: number; refreshDays: number }): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const cap = Math.round(input.dailyCap);
  const refresh = Math.round(input.refreshDays);
  if (!(cap >= 0 && cap <= 24)) return { ok: false, error: "Daily cap is 0–24." };
  if (!(refresh >= 14 && refresh <= 365)) return { ok: false, error: "Refresh age is 14–365 days." };
  const { error } = await getServiceClient().from("seo_engine_settings").update({ enabled: !!input.enabled, daily_cap: cap, refresh_days: refresh, updated_at: new Date().toISOString() }).eq("id", 1);
  return error ? { ok: false, error: error.message } : { ok: true };
}

/** Run the engine now, even when it's switched off (the daily cap still applies). */
export async function runMovingGuidesNow(): Promise<RunSummary> {
  await requireAdmin();
  return runGuideEngine({ force: true });
}

export async function regenerateMovingGuide(id: string): Promise<{ ok: boolean; issues?: string[]; error?: string }> {
  await requireAdmin();
  return regenerateGuide(id);
}

/** Take a guide down (it stays rejected; the engine won't retry it). */
export async function unpublishMovingGuide(id: string): Promise<{ ok: boolean }> {
  await requireAdmin();
  const { error } = await getServiceClient().from("seo_guides").update({ status: "rejected", attempts: 99, quality: { score: 0, issues: ["taken down by an admin"] }, updated_at: new Date().toISOString() }).eq("id", id);
  return { ok: !error };
}
