// What's waiting on the admin, most urgent first. Rules only
// (admin-needs.test.ts); loading is in src/lib/server/admin-overview.ts.

export interface Need {
  key: string;
  title: string;
  detail: string;
  href: string;
}

export interface NeedInput {
  /** Newest first */
  affiliateApps: { id: string; name: string; at: string }[];
  promoterApps: { id: string; name: string; at: string }[];
  failedPayouts: { cents: number }[];
  questions: { id: string; at: string }[];
  heldReviews: number;
  disputes: { installerId: string | null; name: string | null; cents: number; due: string | null }[];
  paymentLocked: { id: string; name: string }[];
  rentals: { id: string; name: string; status: string; createdAt: string; pastDue: boolean; demo: boolean }[];
  calls: { name: string; contact: string; date: string; time: string }[];
  failedPacks: number;
}

const DAY = 86_400_000;
/** Setup help is timely for a while. After that they've gone quiet, and the list shouldn't nag. */
const STUCK_AFTER = 3 * DAY;
const STUCK_UNTIL = 60 * DAY;

export const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const shortDay = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: iso.length === 10 ? "UTC" : "America/Chicago" });
const clock = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m || 0).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"} Central`;
};
const names = (list: { name: string }[]) => (list.length <= 3 ? list.map((x) => x.name).join(", ") : `${list.slice(0, 2).map((x) => x.name).join(", ")} and ${list.length - 2} more`);

export const isStuck = (r: Pick<NeedInput["rentals"][number], "status" | "createdAt" | "demo">, now = Date.now()) => {
  const age = now - Date.parse(r.createdAt);
  return !r.demo && r.status !== "live" && age > STUCK_AFTER && age < STUCK_UNTIL;
};

export function whatNeedsYou(i: NeedInput, now = Date.now()): Need[] {
  const out: Need[] = [];
  const rentalHref = (list: { id: string }[]) => (list.length === 1 ? `/dashboard/admin/tote-businesses/${list[0].id}` : "/dashboard/admin/tote-businesses");

  for (const d of i.disputes)
    out.push({
      key: `dispute-${out.length}`,
      title: `Answer a ${money(d.cents)} payment dispute`,
      detail: [d.name, d.due ? `due ${shortDay(d.due)}` : null].filter(Boolean).join(", ") || "Open in Stripe",
      href: d.installerId ? `/dashboard/admin/people/${d.installerId}` : "https://dashboard.stripe.com/disputes",
    });
  if (i.failedPayouts.length)
    out.push({
      key: "payouts",
      title: i.failedPayouts.length === 1 ? "A payout didn't go through" : `${i.failedPayouts.length} payouts didn't go through`,
      detail: `${money(i.failedPayouts.reduce((s, p) => s + p.cents, 0))} still owed`,
      href: "/dashboard/admin/money",
    });
  for (const q of i.questions) out.push({ key: `q-${q.id}`, title: "A plan buyer needs an answer", detail: `Waiting since ${shortDay(q.at)}`, href: `/dashboard/admin/plan-help?thread=${q.id}` });
  for (const c of i.calls)
    out.push({ key: `call-${c.date}-${c.time}`, title: `Call with ${c.name}`, detail: `${shortDay(c.date)}, ${clock(c.time)}`, href: c.contact });
  for (const a of i.affiliateApps) out.push({ key: `aff-${a.id}`, title: `${a.name} wants to be an affiliate`, detail: `Applied ${shortDay(a.at)}`, href: `/dashboard/admin/affiliates/${a.id}` });
  for (const a of i.promoterApps) out.push({ key: `pro-${a.id}`, title: `${a.name} wants to be a promoter`, detail: `Applied ${shortDay(a.at)}`, href: `/dashboard/admin/promoters/${a.id}` });
  for (const p of i.paymentLocked) out.push({ key: `lock-${p.id}`, title: `${p.name} is locked out`, detail: "Their subscription payment failed", href: `/dashboard/admin/people/${p.id}` });

  const late = i.rentals.filter((r) => r.pastDue && !r.demo);
  if (late.length) out.push({ key: "late", title: late.length === 1 ? `${late[0].name} missed a payment` : `${late.length} rental businesses missed a payment`, detail: late.length === 1 ? "Stripe is retrying their card" : names(late), href: rentalHref(late) });
  if (i.heldReviews) out.push({ key: "reviews", title: i.heldReviews === 1 ? "A low review is waiting for you" : `${i.heldReviews} low reviews are waiting for you`, detail: "Help the buyer, then publish or hide it", href: "/dashboard/admin/plan-reviews" });
  const stuck = i.rentals.filter((r) => isStuck(r, now));
  if (stuck.length)
    out.push({
      key: "stuck",
      title: stuck.length === 1 ? `${stuck[0].name} hasn't gone live` : `${stuck.length} rental businesses haven't gone live`,
      detail: stuck.length === 1 ? `Signed up ${shortDay(stuck[0].createdAt)}` : names(stuck),
      href: rentalHref(stuck),
    });
  if (i.failedPacks) out.push({ key: "packs", title: i.failedPacks === 1 ? "A lead pack didn't build" : `${i.failedPacks} lead packs didn't build`, detail: "Open it to try again", href: "/dashboard/admin/lead-packs?step=closed" });
  return out;
}
