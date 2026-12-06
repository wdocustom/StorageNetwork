import { describe, expect, it } from "vitest";
import { bookingPush, detailsPush, messagePush, pickupPush, reviewPush } from "./tote-push";

describe("tote push messages", () => {
  it("says who, what and what was paid", () => {
    expect(bookingPush({ name: "Jane Doe", packageName: "Studio", totes: 15, days: 14, paidCents: 18900 })).toEqual({
      title: "Tote booking: Jane Doe",
      body: "Studio, 15 totes · 2 wk · $189 paid",
    });
    expect(bookingPush({ name: "Jane Doe", packageName: "Studio", totes: 15, days: 10, paidCents: null }).body).toBe("Studio, 15 totes · 10 days · Move details to come");
  });

  it("gives the drop-off day, window and street", () => {
    expect(detailsPush({ name: "Jane Doe", updated: false, date: "2026-12-10", window: "8–11 AM", address: "3858 Arbor St, 68105" })).toEqual({
      title: "Tote drop-off set: Jane Doe",
      body: "Drop-off Thu, Dec 10, 8–11 AM · 3858 Arbor St · Confirm it",
    });
    expect(detailsPush({ name: "Jane Doe", updated: true, date: "2026-12-10", address: null }).title).toBe("Tote move changed: Jane Doe");
  });

  it("gives the pickup street and due date", () => {
    expect(pickupPush({ name: "Jane Doe", totes: 25, date: "2026-12-24", window: "12–3 PM", address: "1200 Farnam St, 68102" }).body).toBe(
      "25 totes · 1200 Farnam St · Due Thu, Dec 24, 12–3 PM",
    );
  });

  it("shows the stars and clips long text to one line", () => {
    const r = reviewPush({ name: "Jane", rating: 4, body: "x ".repeat(100) });
    expect(r.title).toBe("Tote review ★★★★☆: Jane");
    expect(r.body.length).toBeLessThanOrEqual(120);
    expect(messagePush({ name: "Bo", body: "Do you\ndeliver  Sundays?" }).body).toBe("Do you deliver Sundays?");
  });
});
