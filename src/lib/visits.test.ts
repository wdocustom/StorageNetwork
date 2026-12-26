import { describe, expect, it } from "vitest";
import { DIRECT, fromDashboard, jobTowns, summarizeQuotes, summarizeVisits, visitSource, waitingQuotes, type QuoteRow, type Visit } from "./visits";

const TODAY = "2026-12-20";
const v = (day: string, o: Partial<Visit> = {}): Visit => ({ at: `${day}T18:00:00Z`, referrer: null, page: "profile", phone: true, ...o });
const q = (o: Partial<QuoteRow> = {}): QuoteRow => ({
  status: "pending_payment", source: "installer_manual", deposit_paid: false, viewed_at: null, last_step_reached: null,
  estimated_price: 500, created_at: "2026-12-10T18:00:00Z", address_city: null, delivery_address_city: null, city: null, ...o,
});

describe("visitSource", () => {
  it("names the site, whatever its subdomain", () => {
    expect(visitSource("https://lm.facebook.com/")).toBe("Facebook");
    expect(visitSource("android-app://com.google.android.googlequicksearchbox/")).toBe("Google");
    expect(visitSource("https://www.google.co.uk/")).toBe("Google");
    expect(visitSource("https://linktr.ee/x")).toBe("Linktree");
    expect(visitSource("https://www.parkracks.example/")).toBe("parkracks.example");
    expect(visitSource("https://notfacebook.com/")).toBe("notfacebook.com");
  });
  it("falls back to the campaign tag, then direct", () => {
    expect(visitSource(null, "ig")).toBe("Instagram");
    expect(visitSource(null, "facebook")).toBe("Facebook");
    expect(visitSource(null, "yard-sign")).toBe("yard-sign");
    expect(visitSource("")).toBe(DIRECT);
  });
  it("doesn't count moving from the page to the designer as a source", () => {
    expect(visitSource("https://www.storage-network.app/p/park")).toBeNull();
    expect(visitSource("https://storage-network.app/design?installer=park")).toBeNull();
    expect(visitSource("https://storage-network.app/")).toBe("Storage Network");
  });
  it("spots the installer coming from their dashboard", () => {
    expect(fromDashboard("https://storage-network.app/dashboard/more")).toBe(true);
    expect(fromDashboard("https://storage-network.app/p/park")).toBe(false);
    expect(fromDashboard(null)).toBe(false);
  });
});

describe("summarizeVisits", () => {
  const all = [v("2026-12-20"), v("2026-12-14", { page: "designer", phone: false }), v("2026-12-13"), v("2026-12-07"), v("2026-12-06")];
  it("counts whole days, today included, against the days before", () => {
    const s = summarizeVisits(all, 7, TODAY);
    expect([s.visits, s.before, s.profile, s.designer, s.phones]).toEqual([2, 2, 1, 1, 1]);
    expect(s.bars).toHaveLength(7);
    expect(s.bars[0]).toEqual({ from: "2026-12-14", to: "2026-12-14", visits: 1 });
    expect(s.bars[6].visits).toBe(1);
  });
  it("puts 90 days into weeks that add up to the total", () => {
    const s = summarizeVisits([...all, v("2026-09-22"), v("2026-09-21")], 90, TODAY);
    expect(s.bars).toHaveLength(13);
    expect(s.bars[12]).toMatchObject({ from: "2026-12-14", to: TODAY });
    expect(s.bars[0].from).toBe("2026-09-22");
    expect(s.bars.reduce((n, b) => n + b.visits, 0)).toBe(s.visits);
    expect(s.before).toBe(1);
  });
  it("uses the US day, not the UTC one", () => {
    expect(summarizeVisits([{ ...v(TODAY), at: "2026-12-21T03:00:00Z" }], 7, TODAY).bars[6].visits).toBe(1);
  });
});

describe("quotes", () => {
  it("counts opened and booked inside quotes", () => {
    const s = summarizeQuotes(
      [q(), q({ viewed_at: "x" }), q({ deposit_paid: true, status: "paid" }), q({ source: "partner_link" }), q({ status: "waitlisted" }), q({ created_at: "2026-10-01T18:00:00Z" })],
      30,
      TODAY,
    );
    expect(s).toEqual({ quotes: 4, opened: 3, booked: 1, online: 1 });
  });
  it("adds up only opened quotes that can still be booked", () => {
    expect(waitingQuotes([q(), q({ viewed_at: "x", estimated_price: 900 }), q({ viewed_at: "x", status: "expired" }), q({ viewed_at: "x", deposit_paid: true })])).toEqual({ count: 1, amount: 900 });
  });
  it("groups towns however they were typed", () => {
    expect(jobTowns([q({ deposit_paid: true, city: "omaha " }), q({ deposit_paid: true, address_city: "Omaha" }), q({ city: "Lincoln" }), q({ deposit_paid: true, city: "council bluffs" })])).toEqual([
      { name: "Omaha", jobs: 2 },
      { name: "Council Bluffs", jobs: 1 },
    ]);
  });
});
