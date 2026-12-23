import "server-only";
import { randomBytes } from "node:crypto";
import { getServiceClient } from "@/lib/supabase-server";
import { normalizeLeadPack, type LeadPack } from "@/lib/lead-pack";

// Lead packs (src/lib/lead-pack.ts): saved here, shown at /rentals/for/<token>.

const db = () => getServiceClient();
const BASE = "https://storage-network.app";
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

export const leadPackUrl = (token: string) => `${BASE}/rentals/for/${token}`;

/** Save a pack (from Grokbot or an admin). Returns its private page. */
export async function saveLeadPack(raw: unknown): Promise<{ ok: true; url: string; token: string } | { ok: false; error: string }> {
  const n = normalizeLeadPack(raw);
  if (!n.ok) return n;
  const token = randomBytes(12).toString("base64url");
  const { error } = await db().from("tote_lead_packs").insert({ token, business_name: n.pack.business.name, pack: n.pack });
  if (error) return { ok: false, error: "Couldn't save the pack." };
  return { ok: true, url: leadPackUrl(token), token };
}

/** The pack for its page, or null (unknown or expired). Counts the view. */
export async function viewLeadPack(token: string, count: boolean): Promise<LeadPack | null> {
  if (!TOKEN.test(token ?? "")) return null;
  const { data } = await db().from("tote_lead_packs").select("id, pack, expires_at, views, first_viewed_at").eq("token", token).maybeSingle();
  if (!data || new Date(data.expires_at as string).getTime() < Date.now()) return null;
  const n = normalizeLeadPack(data.pack);
  if (!n.ok) return null;
  if (count) {
    const now = new Date().toISOString();
    await db()
      .from("tote_lead_packs")
      .update({ views: ((data.views as number) ?? 0) + 1, last_viewed_at: now, ...(data.first_viewed_at ? {} : { first_viewed_at: now }) })
      .eq("id", data.id as string);
  }
  return n.pack;
}

/** They tapped through to see the platform. */
export async function countLeadPackClick(token: string): Promise<void> {
  if (!TOKEN.test(token ?? "")) return;
  const { data } = await db().from("tote_lead_packs").select("id, clicks").eq("token", token).maybeSingle();
  if (!data) return;
  await db().from("tote_lead_packs").update({ clicks: ((data.clicks as number) ?? 0) + 1, last_clicked_at: new Date().toISOString() }).eq("id", data.id as string);
}
