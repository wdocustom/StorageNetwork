"use server";

// The tote rental owner's schedule (closed weekdays, blocked dates) and
// Sales contacts. Owner-only: every query is scoped to the signed-in
// owner's business.

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { checkBlockedRange, normalizeWeekdays, type BlockedRange } from "@/lib/tote-schedule";
import { normalizeContact, type ContactInput, type SalesContact } from "@/lib/tote-sales";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const db = () => getServiceClient();
const SIGN_IN = "Sign in to your rental business account.";

async function myBusinessId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data } = await db().from("tote_businesses").select("id").eq("owner_id", user.id).maybeSingle();
  return (data?.id as string) ?? null;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

// ── Schedule ─────────────────────────────────────────────────────────────

export interface MySchedule {
  closedWeekdays: number[];
  blocks: (BlockedRange & { id: string })[];
}

export async function getMySchedule(): Promise<MySchedule> {
  const id = await myBusinessId();
  if (!id) return { closedWeekdays: [], blocks: [] };
  const [{ data: biz }, { data: blocks }] = await Promise.all([
    db().from("tote_businesses").select("closed_weekdays").eq("id", id).maybeSingle(),
    db()
      .from("tote_business_blocked_dates")
      .select("id, start_date, end_date, note")
      .eq("business_id", id)
      .gte("end_date", todayIso())
      .order("start_date")
      .limit(200),
  ]);
  return { closedWeekdays: normalizeWeekdays(biz?.closed_weekdays), blocks: (blocks ?? []) as MySchedule["blocks"] };
}

export async function saveMyClosedWeekdays(days: number[]): Promise<Result<{ closedWeekdays: number[] }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: SIGN_IN };
  const closed = normalizeWeekdays(days);
  if (closed.length === 7) return { ok: false, error: "Keep at least one day open." };
  const { error } = await db().from("tote_businesses").update({ closed_weekdays: closed, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't save your days. Please try again." };
  return { ok: true, closedWeekdays: closed };
}

export async function addMyBlockedDates(input: { start: string; end: string; note?: string }): Promise<Result<{ block: BlockedRange & { id: string } }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: SIGN_IN };
  const checked = checkBlockedRange(input.start, input.end, todayIso());
  if (!checked.ok) return checked;
  const note = (input.note ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || null;
  const { count } = await db().from("tote_business_blocked_dates").select("id", { count: "exact", head: true }).eq("business_id", id).gte("end_date", todayIso());
  if ((count ?? 0) >= 200) return { ok: false, error: "That's a lot of blocked dates. Remove a few first." };
  const { data, error } = await db()
    .from("tote_business_blocked_dates")
    .insert({ business_id: id, start_date: input.start, end_date: input.end, note })
    .select("id, start_date, end_date, note")
    .single();
  if (error || !data) return { ok: false, error: "Couldn't block those dates. Please try again." };
  return { ok: true, block: data as BlockedRange & { id: string } };
}

export async function deleteMyBlockedDates(blockId: string): Promise<Result> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: SIGN_IN };
  const { error } = await db().from("tote_business_blocked_dates").delete().eq("id", blockId).eq("business_id", id);
  if (error) return { ok: false, error: "Couldn't remove that. Please try again." };
  return { ok: true };
}

// ── Sales contacts ───────────────────────────────────────────────────────

const CONTACT_COLUMNS = "id, name, company, kind, stage, email, phone, discount_code, next_follow_up, notes, updated_at";

export async function listMyContacts(): Promise<SalesContact[]> {
  const id = await myBusinessId();
  if (!id) return [];
  const { data } = await db().from("tote_business_contacts").select(CONTACT_COLUMNS).eq("business_id", id).order("updated_at", { ascending: false }).limit(1000);
  return (data ?? []) as SalesContact[];
}

/** Add a contact, or edit one (by id). */
export async function saveMyContact(input: ContactInput): Promise<Result<{ contact: SalesContact }>> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: SIGN_IN };
  const checked = normalizeContact(input);
  if (!checked.ok) return checked;
  const row = { ...checked.row, updated_at: new Date().toISOString() };
  if (input.id) {
    const { data, error } = await db().from("tote_business_contacts").update(row).eq("id", input.id).eq("business_id", id).select(CONTACT_COLUMNS).maybeSingle();
    if (error || !data) return { ok: false, error: "Couldn't save. Please try again." };
    return { ok: true, contact: data as SalesContact };
  }
  const { count } = await db().from("tote_business_contacts").select("id", { count: "exact", head: true }).eq("business_id", id);
  if ((count ?? 0) >= 1000) return { ok: false, error: "You've reached 1,000 contacts. Remove a few first." };
  const { data, error } = await db().from("tote_business_contacts").insert({ ...row, business_id: id }).select(CONTACT_COLUMNS).single();
  if (error || !data) return { ok: false, error: "Couldn't save. Please try again." };
  return { ok: true, contact: data as SalesContact };
}

export async function deleteMyContact(contactId: string): Promise<Result> {
  const id = await myBusinessId();
  if (!id) return { ok: false, error: SIGN_IN };
  const { error } = await db().from("tote_business_contacts").delete().eq("id", contactId).eq("business_id", id);
  if (error) return { ok: false, error: "Couldn't remove that. Please try again." };
  return { ok: true };
}
