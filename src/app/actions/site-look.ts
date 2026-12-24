"use server";

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { makeBusinessLook } from "@/lib/server/site-look";
import { readLook, type StoredLook } from "@/lib/site-look";

// The owner's side of their site's look (src/lib/site-look.ts).

type Result = { ok: true; look: StoredLook } | { ok: false; error: string };

async function mine(): Promise<{ id: string; look: unknown } | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data } = await getServiceClient().from("tote_businesses").select("id, look").eq("owner_id", user.id).maybeSingle();
  return data as { id: string; look: unknown } | null;
}

/** Make their first look, or another one */
export async function makeMySiteLook(again: boolean): Promise<Result> {
  const b = await mine();
  if (!b) return { ok: false, error: "Sign in to your rental business account." };
  return makeBusinessLook(b.id, again);
}

/** Their own headline, or the plain site instead */
export async function saveMySiteLook(input: { headline?: string; off?: boolean }): Promise<Result> {
  const b = await mine();
  const look = readLook(b?.look);
  if (!b || !look) return { ok: false, error: "Make a design first." };
  const next: StoredLook = { ...look };
  if (input.headline !== undefined) {
    const h = String(input.headline).replace(/\s+/g, " ").trim();
    if (h.length < 3 || h.length > 60) return { ok: false, error: "Keep the headline between 3 and 60 characters." };
    next.headline = h;
  }
  if (input.off !== undefined) next.off = input.off === true;
  const { error } = await getServiceClient().from("tote_businesses").update({ look: next }).eq("id", b.id);
  return error ? { ok: false, error: "Couldn't save that." } : { ok: true, look: next };
}
