"use server";

// The Marketing tab's "Get found locally" playbook: which channels the
// installer has marked done, and their Google review link. Stored on their
// own profile (profiles.marketing_playbook, migration 219).

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { isReviewUrl, PLAYBOOK_IDS, readPlaybook, type PlaybookId, type PlaybookProgress } from "@/lib/marketing-playbook";

type Result = { ok: true; progress: PlaybookProgress } | { ok: false; error: string };

async function load(userId: string): Promise<PlaybookProgress> {
  const { data } = await getServiceClient().from("profiles").select("marketing_playbook").eq("id", userId).maybeSingle();
  return readPlaybook(data?.marketing_playbook);
}

async function save(userId: string, progress: PlaybookProgress): Promise<Result> {
  const { error } = await getServiceClient().from("profiles").update({ marketing_playbook: progress }).eq("id", userId);
  return error ? { ok: false, error: "Couldn't save that. Try again." } : { ok: true, progress };
}

/** Mark a playbook channel done or not */
export async function setPlaybookDone(id: PlaybookId, done: boolean): Promise<Result> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Please sign in again." };
  if (!(PLAYBOOK_IDS as readonly string[]).includes(id)) return { ok: false, error: "Unknown step." };
  const cur = await load(user.id);
  const set = new Set(cur.done);
  if (done) set.add(id);
  else set.delete(id);
  return save(user.id, { ...cur, done: PLAYBOOK_IDS.filter((x) => set.has(x)) });
}

/** Save (or clear, with "") the installer's Google review link */
export async function setGoogleReviewUrl(url: string): Promise<Result> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Please sign in again." };
  const v = (url ?? "").trim();
  if (v && !isReviewUrl(v)) return { ok: false, error: "Paste the link from Google's \u201cAsk for reviews\u201d button (it starts with https://g.page or https://www.google.com)." };
  const cur = await load(user.id);
  return save(user.id, { ...cur, googleReviewUrl: v || null });
}
