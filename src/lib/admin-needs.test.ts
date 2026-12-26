import { expect, it } from "vitest";
import { isStuck, money, whatNeedsYou, type NeedInput } from "./admin-needs";

const NOW = Date.parse("2027-01-15T12:00:00Z");
const none: NeedInput = { affiliateApps: [], promoterApps: [], failedPayouts: [], questions: [], heldReviews: 0, disputes: [], paymentLocked: [], rentals: [], calls: [], failedPacks: 0 };
const rental = (o: Partial<NeedInput["rentals"][number]>) => ({ id: "r1", name: "Omaha Totes", status: "setup", createdAt: "2027-01-05T12:00:00Z", pastDue: false, demo: false, ...o });

it("is empty when nothing is waiting", () => {
  expect(whatNeedsYou(none, NOW)).toEqual([]);
  expect(whatNeedsYou({ ...none, rentals: [rental({ status: "live" }), rental({ demo: true })] }, NOW)).toEqual([]);
});

it("puts money and waiting customers ahead of the rest", () => {
  const list = whatNeedsYou({ ...none, failedPacks: 1, heldReviews: 1, affiliateApps: [{ id: "a", name: "Dana", at: "2027-01-10T12:00:00Z" }], failedPayouts: [{ cents: 1850 }, { cents: 400 }], questions: [{ id: "q", at: "2027-01-14T12:00:00Z" }] }, NOW);
  expect(list.map((n) => n.key)).toEqual(["payouts", "q-q", "aff-a", "reviews", "packs"]);
  expect(list[0].detail).toBe("$22.50 still owed");
});

it("counts a business as stuck from day 3 to day 60", () => {
  expect(isStuck(rental({ createdAt: "2027-01-14T12:00:00Z" }), NOW)).toBe(false);
  expect(isStuck(rental({}), NOW)).toBe(true);
  expect(isStuck(rental({ createdAt: "2026-10-01T12:00:00Z" }), NOW)).toBe(false);
});

it("links one stuck business to its own page, several to the list", () => {
  const href = (rentals: NeedInput["rentals"]) => whatNeedsYou({ ...none, rentals }, NOW)[0].href;
  expect(href([rental({})])).toBe("/dashboard/admin/tote-businesses/r1");
  expect(href([rental({}), rental({ id: "r2" })])).toBe("/dashboard/admin/tote-businesses");
});

it("shows cents only when there are some", () => {
  expect([money(1200), money(1250), money(123400)]).toEqual(["$12", "$12.50", "$1,234"]);
});
