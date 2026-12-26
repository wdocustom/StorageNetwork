import { expect, it } from "vitest";
import { findPeople, personName, planLabel, type Person } from "./admin-people";

const NOW = Date.parse("2027-01-15T12:00:00Z");
const person = (o: Partial<Person>): Person => ({
  id: "x", email: "a@example.com", first_name: "Riley", last_name: "Park", business_name: "Park Garage Racks", slug: null, phone: null, city: "Omaha", state: "NE",
  is_pro: false, is_admin: false, trial_ends_at: null, trial_expired: false, has_subscription: false, pro_comped: false, pro_comped_at: null, is_suspended: false, suspension_reason: null,
  payouts: true, jobs: 0, job_score: 0, marketing_credits: 0, created_at: "2027-01-01T00:00:00Z", last_login_at: "2027-01-14T00:00:00Z", booking_link: "", designer: false, emailed_at: null, emails: 0,
  brokerage: null, license: null, roles: ["installer"], rental: null, ...o,
});

it("finds people by any part of who they are", () => {
  const list = [person({ id: "1" }), person({ id: "2", business_name: null, first_name: "Dana", city: "Tulsa", state: "OK", roles: ["rental"], rental: { id: "r", name: "Tulsa Totes", live: true } })];
  const ids = (...a: Parameters<typeof findPeople>) => findPeople(...a).map((p) => p.id);
  expect(ids(list, "riley omaha", "all", "any", NOW)).toEqual(["1"]);
  expect(ids(list, "tulsa totes", "all", "any", NOW)).toEqual(["2"]);
  expect(ids(list, "", "rental", "any", NOW)).toEqual(["2"]);
  expect(ids(list, "riley", "rental", "any", NOW)).toEqual([]);
});

it("filters by plan and activity", () => {
  const list = [
    person({ id: "paying", is_pro: true, has_subscription: true }),
    person({ id: "trial", is_pro: true, trial_ends_at: "2027-02-01T00:00:00Z" }),
    person({ id: "ended", is_pro: true, trial_ends_at: "2027-01-02T00:00:00Z", trial_expired: true }),
    person({ id: "gone", last_login_at: "2026-10-01T00:00:00Z" }),
  ];
  const ids = (f: Parameters<typeof findPeople>[3]) => findPeople(list, "", "all", f, NOW).map((p) => p.id);
  expect(ids("paying")).toEqual(["paying"]);
  expect(ids("trial")).toEqual(["trial"]);
  expect(ids("ended")).toEqual(["ended"]);
  expect(ids("free")).toEqual(["gone"]);
  expect(ids("quiet")).toEqual(["gone"]);
});

it("names the plan, paying first", () => {
  expect(planLabel(person({ is_pro: true, has_subscription: true, trial_ends_at: "2027-01-02T00:00:00Z" })).text).toBe("Paying for Pro");
  expect(planLabel(person({ is_pro: true })).text).toBe("Pro, no subscription");
  expect(planLabel(person({})).text).toBe("Free plan");
});

it("always has something to call someone", () => {
  expect(personName(person({}))).toBe("Riley Park");
  expect(personName(person({ first_name: null, last_name: null }))).toBe("Park Garage Racks");
  expect(personName(person({ first_name: null, last_name: null, business_name: null, email: null }))).toBe("No name");
});
