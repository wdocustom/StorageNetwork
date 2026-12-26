"use server";

import { isSelf } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";

const supabase = getServiceClient();

// ── Types ────────────────────────────────────────────────────────────────

export interface BlackoutDate {
  id: string;
  start_date: string;
  end_date: string;
  reason: string | null;
}

// ── Get blackout dates for an installer ──────────────────────────────────

export async function getBlackoutDates(installerId: string): Promise<{
  success: boolean;
  dates: BlackoutDate[];
  error?: string;
}> {
  try {
    const { data, error } = await supabase
      .from("installer_blackout_dates")
      .select("id, start_date, end_date, reason")
      .eq("installer_id", installerId)
      .order("start_date", { ascending: true });

    if (error) return { success: false, dates: [], error: error.message };
    return { success: true, dates: (data ?? []) as BlackoutDate[] };
  } catch {
    return { success: false, dates: [], error: "Failed to load blackout dates" };
  }
}

// ── Add a blackout date range ────────────────────────────────────────────

export async function addBlackoutDate(
  installerId: string,
  startDate: string,
  endDate: string,
  reason?: string
): Promise<{ success: boolean; error?: string }> {
  if (!(await isSelf(installerId))) return { success: false, error: "Please sign in again." };
  try {
    const { error } = await supabase
      .from("installer_blackout_dates")
      .insert({
        installer_id: installerId,
        start_date: startDate,
        end_date: endDate,
        reason: reason || null,
      });

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch {
    return { success: false, error: "Failed to add blackout date" };
  }
}

// ── Remove a blackout date ───────────────────────────────────────────────

export async function removeBlackoutDate(
  installerId: string,
  id: string
): Promise<{ success: boolean; error?: string }> {
  if (!(await isSelf(installerId))) return { success: false, error: "Please sign in again." };
  try {
    const { error } = await supabase
      .from("installer_blackout_dates")
      .delete()
      .eq("id", id)
      .eq("installer_id", installerId);

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch {
    return { success: false, error: "Failed to remove blackout date" };
  }
}

// ── Check if a date is blacked out for an installer (used by booking) ────

export async function isDateBlackedOut(
  installerId: string,
  date: string
): Promise<boolean> {
  try {
    const { data } = await supabase
      .from("installer_blackout_dates")
      .select("id")
      .eq("installer_id", installerId)
      .lte("start_date", date)
      .gte("end_date", date)
      .limit(1);

    return (data?.length ?? 0) > 0;
  } catch {
    return false;
  }
}
