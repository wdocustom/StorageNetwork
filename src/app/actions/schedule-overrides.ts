"use server";

import { getServiceClient } from "@/lib/supabase-server";

const supabase = getServiceClient();

// Public: the calendar customers book on. Installers change these days in
// Schedule (actions/schedule.ts).

// Get overrides formatted for the customer-facing NativeScheduler
// Returns dates where specific blocks are unavailable
export async function getBlockAvailability(
  installerId: string,
  startDate: string,
  endDate: string
): Promise<{
  success: boolean;
  blocks: Record<string, { morning: boolean; afternoon: boolean }>;
  error?: string;
}> {
  try {
    const { data, error } = await supabase
      .from("installer_schedule_overrides")
      .select("date, morning_available, afternoon_available")
      .eq("installer_id", installerId)
      .gte("date", startDate)
      .lte("date", endDate);

    if (error) return { success: false, blocks: {}, error: error.message };

    const blocks: Record<string, { morning: boolean; afternoon: boolean }> = {};
    for (const row of data ?? []) {
      blocks[row.date] = {
        morning: row.morning_available,
        afternoon: row.afternoon_available,
      };
    }

    return { success: true, blocks };
  } catch {
    return { success: false, blocks: {}, error: "Failed to load block availability" };
  }
}
