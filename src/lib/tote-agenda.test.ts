import { describe, expect, it } from "vitest";
import { agenda, agendaGroup, bookingsTile, nextStop, tripsOn, windowStart, type AgendaBooking } from "./tote-agenda";

const T = "2026-12-24";
const mk = (o: Partial<AgendaBooking>): AgendaBooking => ({
  id: "x",
  status: "confirmed",
  delivery_date: "2026-12-24",
  pickup_date: "2026-12-31",
  delivery_window: null,
  pickup_window: null,
  delivery_address: "1 Main St",
  delivery_zip: "68102",
  pickup_address: null,
  pickup_zip: null,
  pickup_requested_at: null,
  created_at: "2026-12-01T00:00:00Z",
  ...o,
});

describe("agendaGroup", () => {
  it("goes by the next trip", () => {
    expect(agendaGroup(mk({}), T)).toBe("today");
    expect(agendaGroup(mk({ delivery_date: "2026-12-20" }), T)).toBe("overdue");
    expect(agendaGroup(mk({ delivery_date: "2026-12-25" }), T)).toBe("tomorrow");
    expect(agendaGroup(mk({ delivery_date: "2026-12-30" }), T)).toBe("week");
    expect(agendaGroup(mk({ status: "delivered" }), T)).toBe("later");
  });
  it("puts what needs an answer in its own group", () => {
    expect(agendaGroup(mk({ status: "requested" }), T)).toBe("new");
    expect(agendaGroup(mk({ status: "requested", needs_approval_at: "x" }), T)).toBe("ok");
    expect(agendaGroup(mk({ status: "requested", needs_approval_at: "x", approved_at: "y" }), T)).toBe("new");
    expect(agendaGroup(mk({ status: "requested", delivery_address: null }), T)).toBe("waiting");
    expect(agendaGroup(mk({ delivery_date: null }), T)).toBe("waiting");
  });
  it("brings a packed customer to today, and leaves finished ones out", () => {
    const packed = mk({ status: "delivered", pickup_requested_at: "x" });
    expect(agendaGroup(packed, T)).toBe("today");
    expect(agendaGroup({ ...packed, pickup_date: "2026-12-20" }, T)).toBe("overdue");
    expect(agendaGroup(mk({ status: "returned" }), T)).toBeNull();
    expect(agendaGroup(mk({ status: "cancelled" }), T)).toBeNull();
  });
});

describe("agenda", () => {
  it("lists each booking once, soonest first, groups in order", () => {
    const list = [mk({ id: "pm", delivery_window: "5–7pm" }), mk({ id: "am", delivery_window: "8–10am" }), mk({ id: "late", delivery_date: "2026-12-19" }), mk({ id: "new", status: "requested" })];
    expect(agenda(list, T).map((g) => [g.id, g.items.map((b) => b.id)])).toEqual([
      ["new", ["new"]],
      ["overdue", ["late"]],
      ["today", ["am", "pm"]],
    ]);
  });
});

describe("tripsOn", () => {
  it("counts drop-offs and pickups on the day, not requests", () => {
    const list = [mk({ id: "a" }), mk({ id: "b", status: "delivered", pickup_date: T }), mk({ id: "c", status: "requested" }), mk({ id: "d", status: "returned", pickup_date: T })];
    expect(tripsOn(list, T).map((x) => [x.b.id, x.stop.kind])).toEqual([
      ["a", "dropoff"],
      ["b", "pickup"],
    ]);
  });
});

it("picks up from the other address when there is one", () => {
  expect(nextStop(mk({ status: "delivered", pickup_address: "2 Oak Ave", pickup_zip: "68104" }))).toMatchObject({ kind: "pickup", address: "2 Oak Ave", zip: "68104" });
  expect(nextStop(mk({ status: "delivered" }))).toMatchObject({ address: "1 Main St", zip: "68102" });
});

it("reads when a time window starts", () => {
  expect(windowStart("8–10am")).toBe(480);
  expect(windowStart("5–7pm")).toBe(17 * 60);
  expect(windowStart("11–1pm")).toBe(11 * 60);
  expect(windowStart("11am – 1pm")).toBe(11 * 60);
  expect(windowStart("12–2pm")).toBe(12 * 60);
  expect(windowStart("Afternoon")).toBe(720);
  expect(windowStart(null)).toBe(1440);
});

describe("bookingsTile", () => {
  const tile = (l: AgendaBooking[]) => bookingsTile(l, T, (d) => d).map((x) => `${x.n ?? ""} ${x.text}`.trim());
  it("says what's waiting, most pressing first, three at most", () => {
    expect(tile([mk({}), mk({ status: "requested" }), mk({ status: "requested" }), mk({ delivery_date: "2026-12-20" }), mk({ status: "requested", needs_approval_at: "x" })])).toEqual(["1 needs your OK", "1 overdue", "2 new requests"]);
  });
  it("names the next trip when nothing is waiting", () => {
    expect(tile([mk({ delivery_date: "2027-01-09" }), mk({ status: "delivered", pickup_date: "2026-12-27" })])).toEqual(["Next pickup 2026-12-27"]);
    expect(tile([])).toEqual(["Nothing coming up"]);
  });
});
