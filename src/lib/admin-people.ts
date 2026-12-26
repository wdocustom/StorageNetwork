// Everyone with an account, as the admin area sees them. Rules only
// (admin-people.test.ts); loading is in src/lib/server/admin-people.ts.

export type Role = "installer" | "rental" | "realtor" | "affiliate" | "promoter" | "partner";

export const ROLE_LABEL: Record<Role, string> = {
  installer: "Installer",
  rental: "Tote rentals",
  realtor: "Realtor",
  affiliate: "Affiliate",
  promoter: "Promoter",
  partner: "Partner",
};

export interface Person {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  business_name: string | null;
  slug: string | null;
  phone: string | null;
  city: string | null;
  state: string | null;
  is_pro: boolean;
  is_admin: boolean;
  trial_ends_at: string | null;
  trial_expired: boolean;
  has_subscription: boolean;
  pro_comped: boolean;
  pro_comped_at: string | null;
  is_suspended: boolean;
  suspension_reason: string | null;
  payouts: boolean;
  jobs: number;
  job_score: number;
  marketing_credits: number;
  created_at: string;
  last_login_at: string | null;
  booking_link: string;
  designer: boolean;
  emailed_at: string | null;
  emails: number;
  brokerage: string | null;
  license: string | null;
  roles: Role[];
  rental: { id: string; name: string; live: boolean } | null;
}

export const personName = (p: Pick<Person, "first_name" | "last_name" | "business_name" | "email">): string =>
  [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || p.business_name || p.email || "No name";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" });

/** The Pro plan in two or three words */
export function planLabel(p: Pick<Person, "is_pro" | "has_subscription" | "pro_comped" | "trial_ends_at" | "trial_expired">): { text: string; tone: "good" | "warn" | "quiet" } {
  if (p.has_subscription) return { text: "Paying for Pro", tone: "good" };
  if (p.pro_comped) return { text: "Free Pro", tone: "good" };
  if (p.trial_expired) return { text: "Trial ended", tone: "warn" };
  if (p.trial_ends_at) return { text: `Trial until ${day(p.trial_ends_at)}`, tone: "good" };
  return p.is_pro ? { text: "Pro, no subscription", tone: "warn" } : { text: "Free plan", tone: "quiet" };
}

const QUIET_DAYS = 30;
export const quiet = (p: Pick<Person, "last_login_at">, now = Date.now()) => !p.last_login_at || now - Date.parse(p.last_login_at) > QUIET_DAYS * 86_400_000;

export const STATUS_FILTERS = {
  any: "Any status",
  paying: "Paying for Pro",
  free: "On the free plan",
  trial: "On a trial",
  ended: "Trial ended",
  quiet: `Not seen in ${QUIET_DAYS} days`,
  payouts: "No payouts set up",
  unemailed: "Never emailed",
  locked: "Locked",
} as const;
export type StatusFilter = keyof typeof STATUS_FILTERS;

function matches(p: Person, f: StatusFilter, now: number): boolean {
  switch (f) {
    case "paying":
      return p.has_subscription;
    case "free":
      return !p.is_pro;
    case "trial":
      return !p.has_subscription && !p.pro_comped && !!p.trial_ends_at && !p.trial_expired;
    case "ended":
      return p.trial_expired && !p.pro_comped;
    case "quiet":
      return quiet(p, now);
    case "payouts":
      return !p.payouts;
    case "unemailed":
      return !p.emailed_at;
    case "locked":
      return p.is_suspended;
    default:
      return true;
  }
}

export function findPeople(people: Person[], q: string, role: Role | "all", status: StatusFilter, now = Date.now()): Person[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return people.filter((p) => {
    if (role !== "all" && !p.roles.includes(role)) return false;
    if (!matches(p, status, now)) return false;
    const text = [p.first_name, p.last_name, p.business_name, p.rental?.name, p.email, p.slug, p.city, p.state, p.phone, p.brokerage].filter(Boolean).join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
