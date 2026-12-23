"use server";

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { linkLeadPack, listLeadPacks, type LeadPackSummary } from "@/lib/server/lead-packs";
import { researchLeadPack, type ResearchResult } from "@/lib/server/lead-research";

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

export async function adminMakeLeadPack(input: { name: string; website: string; area: string; color?: string }): Promise<ResearchResult | { ok: false; error: string }> {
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
