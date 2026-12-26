"use server";

// ═══════════════════════════════════════════════════════════════════════════
// Schedule: when an installer can be booked. Every change is to the signed-in
// installer's own calendar.
// ═══════════════════════════════════════════════════════════════════════════

import { getAuthenticatedUser } from "@/lib/auth";
import { invalidateInstallerCache } from "@/app/actions/profile";
import { addDays } from "@/lib/install-slots";
import { MAX_NOTICE_DAYS, WEEK, type TimeOff } from "@/lib/schedule";
import { getServiceClient } from "@/lib/supabase-server";

type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

const SIGN_IN = { success: false, error: "Please sign in again." } as const;
const FAILED = { success: false, error: "That didn't save. Please try again." } as const;
const isDate = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`));
/** Yesterday in UTC, so nobody's own today counts as past */
const earliest = () => addDays(new Date().toISOString().slice(0, 10), -1);

export interface ScheduleSettings {
  /** "Mon", "Tue"… */
  workingDays?: string[];
  noticeDays?: number;
  customersPick?: boolean;
  takingJobs?: boolean;
}

export async function saveScheduleSettings(input: ScheduleSettings): Promise<Result> {
  const user = await getAuthenticatedUser();
  if (!user) return SIGN_IN;

  const patch: Record<string, unknown> = {};
  if (input.workingDays !== undefined) {
    const days = Array.isArray(input.workingDays) ? WEEK.filter((d) => input.workingDays!.includes(d)) : [];
    if (days.length === 0) return { success: false, error: "Keep at least one work day. To stop for a while, add time off." };
    patch.working_days = days;
  }
  if (input.noticeDays !== undefined) {
    if (!Number.isInteger(input.noticeDays) || input.noticeDays < 1 || input.noticeDays > MAX_NOTICE_DAYS) {
      return { success: false, error: `Pick between 1 and ${MAX_NOTICE_DAYS} days.` };
    }
    patch.lead_time_days = input.noticeDays;
  }
  if (typeof input.customersPick === "boolean") patch.scheduling_enabled = input.customersPick;
  if (typeof input.takingJobs === "boolean") patch.accepting_new_leads = input.takingJobs;
  if (Object.keys(patch).length === 0) return { success: true };

  const { error } = await getServiceClient().from("profiles").update(patch).eq("id", user.id);
  if (error) {
    console.error("[Schedule] settings:", error.message);
    return FAILED;
  }
  await invalidateInstallerCache(user.id);
  return { success: true };
}

/** Set one day apart from the usual week, or null to go back to it. */
export async function setDay(date: string, open: { morning: boolean; afternoon: boolean } | null): Promise<Result> {
  const user = await getAuthenticatedUser();
  if (!user) return SIGN_IN;
  if (!isDate(date) || date < earliest()) return { success: false, error: "That day has passed." };

  const table = getServiceClient().from("installer_schedule_overrides");
  const { error } = open
    ? await table.upsert(
        { installer_id: user.id, date, morning_available: open.morning === true, afternoon_available: open.afternoon === true },
        { onConflict: "installer_id,date" }
      )
    : await table.delete().eq("installer_id", user.id).eq("date", date);
  if (error) {
    console.error("[Schedule] day:", error.message);
    return FAILED;
  }
  return { success: true };
}

export async function addTimeOff(start: string, end: string, note?: string): Promise<Result<{ timeOff: TimeOff }>> {
  const user = await getAuthenticatedUser();
  if (!user) return SIGN_IN;
  if (!isDate(start) || !isDate(end)) return { success: false, error: "Pick the first and last day you're off." };
  if (end < start) return { success: false, error: "The last day is before the first day." };
  if (end < earliest()) return { success: false, error: "Those days have passed." };

  const { data, error } = await getServiceClient()
    .from("installer_blackout_dates")
    .insert({ installer_id: user.id, start_date: start, end_date: end, reason: note?.trim().slice(0, 100) || null })
    .select("id, start_date, end_date, reason")
    .single();
  if (error || !data) {
    console.error("[Schedule] time off:", error?.message);
    return FAILED;
  }
  return { success: true, timeOff: data as TimeOff };
}

export async function removeTimeOff(id: string): Promise<Result> {
  const user = await getAuthenticatedUser();
  if (!user) return SIGN_IN;
  const { error } = await getServiceClient().from("installer_blackout_dates").delete().eq("id", id).eq("installer_id", user.id);
  if (error) {
    console.error("[Schedule] remove time off:", error.message);
    return FAILED;
  }
  return { success: true };
}
