import "server-only";

// Everything the Schedule page shows. The caller verifies userId.

import type { ScheduleData, TimeOff } from "@/lib/schedule";
import { getServiceClient } from "@/lib/supabase-server";
import { toInstallDateKey } from "@/utils/installDate";

export async function loadSchedule(userId: string, today: string): Promise<ScheduleData | null> {
  const db = getServiceClient();
  const [profile, off, days, jobs] = await Promise.all([
    db.from("profiles").select("working_days, lead_time_days, scheduling_enabled, accepting_new_leads").eq("id", userId).single(),
    db.from("installer_blackout_dates").select("id, start_date, end_date, reason").eq("installer_id", userId).gte("end_date", today).order("start_date"),
    db.from("installer_schedule_overrides").select("date, morning_available, afternoon_available").eq("installer_id", userId).gte("date", today).order("date"),
    // Booked jobs only: a sent quote isn't on the calendar until it's paid for
    db
      .from("leads")
      .select("id, customer_name, scheduled_at, time_preference, delivery_address_city")
      .eq("installer_id", userId)
      .gte("scheduled_at", today)
      .or("deposit_paid.eq.true,status.eq.payment_pending")
      .not("status", "in", '("cancelled","archived","pending_payment","expired")')
      .order("scheduled_at"),
  ]);
  // A wrong calendar is worse than none, so one failed read fails the page
  for (const r of [profile, off, days, jobs]) {
    if (r.error) {
      console.error("[Schedule]", r.error.message);
      return null;
    }
  }

  const p = profile.data;
  return {
    workingDays: (p?.working_days as string[] | null)?.length ? (p!.working_days as string[]) : ["Mon", "Tue", "Wed", "Thu", "Fri"],
    noticeDays: (p?.lead_time_days as number | null) ?? 5,
    customersPick: p?.scheduling_enabled !== false,
    takingJobs: p?.accepting_new_leads !== false,
    timeOff: (off.data ?? []) as TimeOff[],
    days: Object.fromEntries((days.data ?? []).map((d) => [d.date, { morning: !!d.morning_available, afternoon: !!d.afternoon_available }])),
    jobs: (jobs.data ?? []).map((j) => ({
      id: j.id,
      name: j.customer_name || "Customer",
      date: toInstallDateKey(j.scheduled_at) ?? "",
      time: j.time_preference === "morning" || j.time_preference === "afternoon" ? j.time_preference : null,
      city: j.delivery_address_city ?? null,
    })),
  };
}
