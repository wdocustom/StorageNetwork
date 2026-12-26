"use server";

import { getServiceClient } from "@/lib/supabase-server";

const supabase = getServiceClient();

/**
 * The dates an installer is off, for the calendar customers book on. Public,
 * so it leaves out the note the installer wrote. They edit their time off in
 * Schedule (actions/schedule.ts).
 */
export async function getBlackoutDates(installerId: string): Promise<{
  success: boolean;
  dates: { start_date: string; end_date: string }[];
  error?: string;
}> {
  try {
    const { data, error } = await supabase
      .from("installer_blackout_dates")
      .select("start_date, end_date")
      .eq("installer_id", installerId)
      .order("start_date", { ascending: true });

    if (error) return { success: false, dates: [], error: error.message };
    return { success: true, dates: data ?? [] };
  } catch {
    return { success: false, dates: [], error: "Failed to load blackout dates" };
  }
}
