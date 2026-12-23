"use server";

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { recentChanges, undoChange, type ChangeSummary } from "@/lib/server/max-playbook";

// Admin: what Grokbot changed in the MAX playbook, with undo (/dashboard/admin/playbook)

async function requireAdmin(): Promise<void> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Not authenticated");
  const { data } = await getServiceClient().from("profiles").select("is_admin").eq("id", user.id).single();
  if (!data?.is_admin) throw new Error("Admin access required");
}

export async function isPlaybookAdmin(): Promise<boolean> {
  try {
    await requireAdmin();
    return true;
  } catch {
    return false;
  }
}

export async function adminPlaybookChanges(): Promise<ChangeSummary[]> {
  await requireAdmin();
  return recentChanges(100);
}

export async function adminUndoPlaybookChange(id: string): Promise<{ ok: boolean }> {
  await requireAdmin();
  return { ok: await undoChange(id) };
}
