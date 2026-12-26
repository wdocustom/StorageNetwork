import "server-only";

// Reads the installer's visits, QR scans and quotes for Today's tile and the
// Analytics page. The caller verifies userId.

import { getServiceClient } from "@/lib/supabase-server";
import {
  dayKey,
  fromDashboard,
  isRobot,
  jobTowns,
  onPhone,
  PERIODS,
  shiftDay,
  summarizeQuotes,
  summarizeVisits,
  waitingQuotes,
  type PeriodDays,
  type QuoteRow,
  type QuoteSummary,
  type Visit,
  type VisitSummary,
} from "@/lib/visits";

const DAY = 86_400_000;
const PAGE = 1000;
const MAX_PAGES = 20;

/** Every row, not just the first 1,000 a single read returns. */
async function readAll<T>(read: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await read(page * PAGE, (page + 1) * PAGE - 1);
    if (error) throw new Error(error.message);
    const got = (data ?? []) as T[];
    rows.push(...got);
    if (got.length < PAGE) break;
  }
  return rows;
}

/** The profile page as visitors reach it; links pasted from some apps carry an invisible word joiner. */
const profilePaths = (slug: string) => [`/p/${slug}`, `/p/${slug}%E2%81%A0`];

async function loadVisits(userId: string, slug: string | null, days: number): Promise<Visit[]> {
  const db = getServiceClient();
  const since = new Date(Date.now() - days * DAY).toISOString();
  type Profile = { created_at: string; referrer: string | null; utm_source: string | null; city: string | null; region: string | null; device_type: string | null };
  type Designer = { created_at: string; referrer: string | null; user_agent: string | null };
  const [profile, designer] = await Promise.all([
    slug
      ? readAll<Profile>((a, b) =>
          db
            .from("platform_page_views")
            .select("created_at, referrer, utm_source, city, region, device_type")
            .in("page_path", profilePaths(slug))
            .gte("created_at", since)
            .not("is_bot", "is", true)
            .order("created_at", { ascending: false })
            .range(a, b),
        )
      : [],
    readAll<Designer>((a, b) =>
      db.from("page_views").select("created_at, referrer, user_agent").eq("installer_id", userId).gte("created_at", since).order("created_at", { ascending: false }).range(a, b),
    ),
  ]);
  return [
    ...profile.map((v): Visit => ({
      at: v.created_at,
      referrer: v.referrer,
      page: "profile",
      utm: v.utm_source,
      city: v.city && (v.region ? `${v.city}, ${v.region}` : v.city),
      phone: v.device_type === "mobile",
    })),
    ...designer.filter((v) => !isRobot(v.user_agent)).map((v): Visit => ({ at: v.created_at, referrer: v.referrer, page: "designer", phone: onPhone(v.user_agent) })),
  ].filter((v) => !fromDashboard(v.referrer));
}

/** Today's tile: the last 30 days against the 30 before. */
export async function loadVisitCount(userId: string, slug: string | null): Promise<{ visits: number; before: number }> {
  const { visits, before } = summarizeVisits(await loadVisits(userId, slug, 61), 30, dayKey(new Date()));
  return { visits, before };
}

export interface AnalyticsData {
  today: string;
  periods: Record<PeriodDays, { visits: VisitSummary; quotes: QuoteSummary; scans: number }>;
  waiting: { count: number; amount: number };
  towns: { name: string; jobs: number }[];
}

export async function loadAnalytics(userId: string, slug: string | null): Promise<AnalyticsData> {
  const db = getServiceClient();
  const today = dayKey(new Date());
  const [visits, quotes, scans] = await Promise.all([
    loadVisits(userId, slug, 181),
    readAll<QuoteRow>((a, b) =>
      db
        .from("leads")
        .select("status, source, deposit_paid, viewed_at, last_step_reached, estimated_price, created_at, address_city, delivery_address_city, city")
        .eq("installer_id", userId)
        .gte("created_at", new Date(Date.now() - 366 * DAY).toISOString())
        .order("created_at", { ascending: false })
        .range(a, b),
    ),
    readAll<{ created_at: string }>((a, b) =>
      db.from("qr_scans").select("created_at").eq("installer_id", userId).gte("created_at", new Date(Date.now() - 91 * DAY).toISOString()).order("created_at", { ascending: false }).range(a, b),
    ),
  ]);
  const one = (days: PeriodDays) => ({
    visits: summarizeVisits(visits, days, today),
    quotes: summarizeQuotes(quotes, days, today),
    scans: scans.filter((s) => dayKey(s.created_at) >= shiftDay(today, 1 - days)).length,
  });
  return {
    today,
    periods: Object.fromEntries(PERIODS.map((d) => [d, one(d)])) as AnalyticsData["periods"],
    waiting: waitingQuotes(quotes),
    towns: jobTowns(quotes),
  };
}
