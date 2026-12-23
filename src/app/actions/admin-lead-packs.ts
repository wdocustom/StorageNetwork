"use server";

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { linkLeadPack, listLeadPacks, type LeadPackSummary } from "@/lib/server/lead-packs";
import { buildProspectPack, listProspects, type ProspectView } from "@/lib/server/tote-prospects";
import { readSnapshots, researchLeadPack, type ResearchResult, type SnapshotImage } from "@/lib/server/lead-research";
import type { SnapshotFacts } from "@/lib/lead-research";

// Admin: free lead packs (/dashboard/admin/lead-packs). Make a business's
// first pack with Gemini, see who opened theirs, and tie a pack to the
// business once they sign up (Grokbot carries on from there).

async function requireAdmin(): Promise<void> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Not authenticated");
  const { data } = await getServiceClient().from("profiles").select("is_admin").eq("id", user.id).single();
  if (!data?.is_admin) throw new Error("Admin access required");
}

export async function isLeadPacksAdmin(): Promise<boolean> {
  try {
    await requireAdmin();
    return true;
  } catch {
    return false;
  }
}

export async function adminListLeadPacks(): Promise<LeadPackSummary[]> {
  await requireAdmin();
  return listLeadPacks({ limit: 100 });
}

export async function adminMakeLeadPack(input: { name: string; website: string; area: string; color?: string; known?: Pick<SnapshotFacts, "packages" | "highlights"> }): Promise<ResearchResult | { ok: false; error: string }> {
  await requireAdmin();
  try {
    return await researchLeadPack(input);
  } catch (err) {
    console.error("[lead-research]", err instanceof Error ? err.message : err);
    return { ok: false, error: "The search didn't finish. Try again in a minute." };
  }
}

export async function adminLinkLeadPack(token: string, slug: string): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  return linkLeadPack(token, slug.trim() || null);
}

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

/**
 * Reads 1 to 4 screenshots of a business (their Instagram, Facebook, Google
 * listing or website). With a name and area it goes straight on to make the
 * pack; otherwise it returns what it read so the form can be finished by hand.
 */
export async function adminLeadPackFromSnapshot(
  images: SnapshotImage[],
): Promise<{ facts: SnapshotFacts | null; result: ResearchResult | { ok: false; error: string } }> {
  await requireAdmin();
  const clean = (Array.isArray(images) ? images : [])
    .filter((i) => i && IMAGE_TYPES.has(i.mime) && typeof i.data === "string" && i.data.length > 100 && i.data.length < 4_000_000)
    .slice(0, 4);
  if (clean.length === 0) return { facts: null, result: { ok: false, error: "Add a screenshot (PNG, JPG or WebP)." } };

  let facts: SnapshotFacts | null;
  try {
    facts = await readSnapshots(clean);
  } catch (err) {
    console.error("[lead-snapshot]", err instanceof Error ? err.message : err);
    return { facts: null, result: { ok: false, error: "Couldn't read that screenshot. Try again in a minute." } };
  }
  if (!facts) return { facts: null, result: { ok: false, error: "Couldn't find a business name in that screenshot. Try one that shows their profile or page header." } };
  if (!facts.area)
    return { facts, result: { ok: false, error: `Read ${facts.name}, but the screenshot doesn't show where they are. Add the area below and make the pack.` } };

  try {
    const result = await researchLeadPack({ name: facts.name, website: facts.website ?? "", area: facts.area, color: facts.color, known: facts });
    return { facts, result };
  } catch (err) {
    console.error("[lead-research]", err instanceof Error ? err.message : err);
    return { facts, result: { ok: false, error: "The search didn't finish. Check the details below and try again." } };
  }
}

// ── Platform outreach: prospects Grokbot reported ────────────────────────

export async function adminListProspects(): Promise<ProspectView[]> {
  await requireAdmin();
  return listProspects({ limit: 150 });
}

export async function adminBuildProspectPack(id: string): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  return buildProspectPack(id);
}
