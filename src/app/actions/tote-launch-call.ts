"use server";

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { getAppUrl } from "@/lib/url-helper";
import { DEMO_TIME_SLOTS, OWNER_EMAIL } from "@/lib/demo-constants";
import { sendLaunchCallConfirmation, sendLaunchCallOwnerNotice, type LaunchCallEmailData } from "@/lib/emails/toteLaunchCallTemplates";

// ═══════════════════════════════════════════════════════════════════════════
// Launch call: a tote rental business books a 15-minute Google Meet with the
// platform owner. It shares the demo-call calendar (demo_bookings, migration
// 191) so the two kinds of call never land on the same slot. Slots are
// weekday Central Time, from tomorrow on.
// ═══════════════════════════════════════════════════════════════════════════

const db = () => getServiceClient();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type LaunchCall = { date: string; time: string };
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function myBusiness() {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data: biz } = await db().from("tote_businesses").select("id, name, city, state, contact_phone").eq("owner_id", user.id).maybeSingle();
  if (!biz) return null;
  return { user, biz };
}

/** Today's date in Central Time, YYYY-MM-DD. */
function todayCT(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
}

/** The business's next booked launch call, if any. */
export async function getMyLaunchCall(): Promise<LaunchCall | null> {
  const me = await myBusiness();
  if (!me) return null;
  const { data } = await db()
    .from("demo_bookings")
    .select("date, time")
    .eq("business_id", me.biz.id)
    .eq("topic", "tote_launch")
    .eq("status", "confirmed")
    .gte("date", todayCT())
    .order("date")
    .limit(1)
    .maybeSingle();
  return data ? { date: data.date as string, time: (data.time as string).slice(0, 5) } : null;
}

/** Open slots on a weekday (Central Time), shared with installer demo calls. */
export async function getLaunchCallSlots(date: string): Promise<string[]> {
  if (!DATE_RE.test(date) || date <= todayCT()) return [];
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (dow === 0 || dow === 6) return [];
  const { data } = await db().from("demo_bookings").select("time").eq("date", date).eq("status", "confirmed");
  const taken = new Set((data ?? []).map((b) => (b.time as string).slice(0, 5)));
  return DEMO_TIME_SLOTS.filter((t) => !taken.has(t));
}

function calendarLink(o: { date: string; time: string; title: string; details: string; guest: string }): string {
  const [h, m] = o.time.split(":").map(Number);
  const end = h * 60 + m + 15;
  const stamp = (mins: number) => `${o.date.replace(/-/g, "")}T${String(Math.floor(mins / 60)).padStart(2, "0")}${String(mins % 60).padStart(2, "0")}00`;
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: o.title,
    dates: `${stamp(h * 60 + m)}/${stamp(end)}`,
    ctz: "America/Chicago",
    details: o.details,
    location: "Google Meet",
    add: o.guest,
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}

export async function bookLaunchCall(input: { date: string; time: string; notes?: string }): Promise<Result<{ call: LaunchCall }>> {
  const me = await myBusiness();
  if (!me) return { ok: false, error: "Sign in to your rental business account." };
  if (await getMyLaunchCall()) return { ok: false, error: "You already have a launch call booked. Reply to its email to move it." };
  const slots = await getLaunchCallSlots(input.date);
  if (!slots.includes(input.time)) return { ok: false, error: "That time was just taken. Pick another." };

  const { data: profile } = await db().from("profiles").select("email, first_name, last_name, phone").eq("id", me.user.id).maybeSingle();
  const email = ((profile?.email as string | null) ?? me.user.email ?? "").trim().toLowerCase();
  if (!email) return { ok: false, error: "Add an email to your account first." };
  const name =
    [profile?.first_name, profile?.last_name].filter(Boolean).join(" ").trim() || (me.biz.name as string);
  const phone = ((me.biz.contact_phone as string | null) ?? (profile?.phone as string | null) ?? null) || null;
  const notes = input.notes?.trim().slice(0, 1000) || null;

  const { error } = await db().from("demo_bookings").insert({
    name,
    email,
    phone,
    date: input.date,
    time: input.time,
    timezone: "America/Chicago",
    status: "confirmed",
    topic: "tote_launch",
    business_id: me.biz.id,
    notes,
  });
  if (error) {
    console.error("[LaunchCall] insert failed:", error.message);
    return { ok: false, error: "Couldn't book that. Please try again." };
  }

  const businessName = me.biz.name as string;
  const title = `Tote rental launch call: ${businessName}`;
  const details = `15-minute Google Meet to get ${businessName} launched on Storage Network.${notes ? `\n\nThey want help with: ${notes}` : ""}`;
  const base: Omit<LaunchCallEmailData, "calendarLink"> = {
    name,
    email,
    phone,
    businessName,
    businessCity: [me.biz.city, me.biz.state].filter(Boolean).join(", ") || null,
    date: input.date,
    time: input.time,
    notes,
    adminUrl: `${getAppUrl()}/dashboard/admin/tote-businesses#${me.biz.id}`,
  };
  await Promise.allSettled([
    sendLaunchCallConfirmation({ ...base, calendarLink: calendarLink({ date: input.date, time: input.time, title, details, guest: OWNER_EMAIL }) }),
    sendLaunchCallOwnerNotice({ ...base, calendarLink: calendarLink({ date: input.date, time: input.time, title, details, guest: email }) }),
  ]).then((r) => r.forEach((x) => x.status === "rejected" && console.error("[LaunchCall] email failed:", x.reason)));

  return { ok: true, call: { date: input.date, time: input.time } };
}
