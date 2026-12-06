import { describe, expect, it } from "vitest";
import { bookingIcs, googleCalendarUrl, mapsUrl, moveEvents, outlookCalendarUrl, type CalendarBooking } from "./tote-booking-links";

const b: CalendarBooking = {
  businessName: "WDO Custom",
  packageName: "Studio",
  toteCount: 15,
  delivery_date: "2026-12-10",
  pickup_date: "2026-12-17",
  delivery_window: "8–11 AM",
  pickup_window: null,
  delivery_address: "3858 Arbor St, 68105",
  pickup_address: "3850 Arbor St, 68105",
  pageUrl: "https://wdo-custom.storage-network.app/booking/abc",
  token: "abc",
};

describe("mapsUrl", () => {
  it("searches the street and ZIP", () => {
    expect(mapsUrl("3858 Arbor St", "68105")).toBe("https://www.google.com/maps/search/?api=1&query=3858%20Arbor%20St%2C%2068105");
  });
});

describe("calendar", () => {
  it("has no events until the move details are in", () => {
    expect(moveEvents({ ...b, delivery_date: null, pickup_date: null })).toEqual([]);
  });

  it("makes an all-day Google Calendar event with the window and place", () => {
    const [drop, pick] = moveEvents(b);
    const u = new URL(googleCalendarUrl(b, drop));
    expect(u.searchParams.get("dates")).toBe("20261210/20261211");
    expect(u.searchParams.get("text")).toBe("Tote drop-off: 15 totes (WDO Custom), 8–11 AM");
    expect(u.searchParams.get("location")).toBe("3858 Arbor St, 68105");
    expect(new URL(googleCalendarUrl(b, pick)).searchParams.get("location")).toBe("3850 Arbor St, 68105");
  });

  it("writes both events to one valid .ics", () => {
    const ics = bookingIcs(b, new Date("2026-12-06T00:00:00Z"));
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261217");
    expect(ics).toContain("LOCATION:3858 Arbor St\\, 68105");
    expect(ics.split("\r\n").every((l) => Buffer.byteLength(l, "utf8") <= 75)).toBe(true);
  });

  it("can write just one event", () => {
    const ics = bookingIcs(b, new Date("2026-12-06T00:00:00Z"), "pickup");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain("UID:pickup-abc@storage-network.app");
  });

  it("makes an all-day Outlook event", () => {
    const u = new URL(outlookCalendarUrl(b, moveEvents(b)[0]));
    expect(u.searchParams.get("startdt")).toBe("2026-12-10");
    expect(u.searchParams.get("enddt")).toBe("2026-12-11");
    expect(u.searchParams.get("allday")).toBe("true");
    expect(u.searchParams.get("location")).toBe("3858 Arbor St, 68105");
  });
});
