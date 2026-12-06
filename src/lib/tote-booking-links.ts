// ═══════════════════════════════════════════════════════════════════════════
// Links for a tote rental booking: an address that opens in maps, and the
// drop-off and pickup as calendar events (Google Calendar link, and an .ics
// file for Apple Calendar, Outlook and the rest). Used by emails, the
// customer's booking page and the business dashboard.
// ═══════════════════════════════════════════════════════════════════════════

/** Opens the address in Google Maps (the app on phones, the site elsewhere). */
export function mapsUrl(address: string, zip?: string | null): string {
  const q = [address, zip].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export interface MoveEvent {
  kind: "dropoff" | "pickup";
  /** YYYY-MM-DD */
  date: string;
  /** "8–11 AM" (free text, from the business's list) */
  window: string | null;
  address: string | null;
}

export interface CalendarBooking {
  businessName: string;
  packageName: string;
  toteCount: number;
  delivery_date: string | null;
  pickup_date: string | null;
  delivery_window: string | null;
  pickup_window: string | null;
  /** "street, zip" */
  delivery_address: string | null;
  pickup_address: string | null;
  /** Their booking page */
  pageUrl: string;
  /** Stable per booking, for the events' UIDs */
  token: string;
}

/** The booking's drop-off and pickup, once its move details are in. */
export function moveEvents(b: CalendarBooking): MoveEvent[] {
  if (!b.delivery_date || !b.pickup_date) return [];
  return [
    { kind: "dropoff", date: b.delivery_date, window: b.delivery_window, address: b.delivery_address },
    { kind: "pickup", date: b.pickup_date, window: b.pickup_window, address: b.pickup_address ?? b.delivery_address },
  ];
}

const nextDay = (d: string) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + 1);
  return x.toISOString().slice(0, 10);
};
const compact = (d: string) => d.replace(/-/g, "");

function title(b: CalendarBooking, e: MoveEvent): string {
  const what = e.kind === "dropoff" ? `Tote drop-off: ${b.toteCount} totes` : "Tote pickup";
  return `${what} (${b.businessName})${e.window ? `, ${e.window}` : ""}`;
}
function details(b: CalendarBooking, e: MoveEvent): string {
  return [
    e.kind === "dropoff" ? `${b.businessName} drops off your ${b.packageName} (${b.toteCount} totes).` : `${b.businessName} picks up your totes.`,
    e.window ? `Time: ${e.window}` : "",
    `Your rental: ${b.pageUrl}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** One event as a Google Calendar "add" link (all-day; the time window is in the title). */
export function googleCalendarUrl(b: CalendarBooking, e: MoveEvent): string {
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: title(b, e),
    dates: `${compact(e.date)}/${compact(nextDay(e.date))}`,
    details: details(b, e),
    ...(e.address ? { location: e.address } : {}),
  });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

// iCalendar text: escape \ ; , and newlines; fold lines at 75 octets.
const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
// TextEncoder: this file also runs in the browser
const bytes = (s: string) => new TextEncoder().encode(s).length;
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (bytes(rest) > 75) {
    let n = 75;
    while (bytes(rest.slice(0, n)) > 75) n--;
    out.push(rest.slice(0, n));
    rest = " " + rest.slice(n);
  }
  out.push(rest);
  return out.join("\r\n");
}

/** One event as an Outlook (outlook.com / Microsoft 365) "add" link, all-day. */
export function outlookCalendarUrl(b: CalendarBooking, e: MoveEvent): string {
  const p = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    subject: title(b, e),
    startdt: e.date,
    enddt: nextDay(e.date),
    allday: "true",
    body: details(b, e),
    ...(e.address ? { location: e.address } : {}),
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${p.toString()}`;
}

/** The events in an .ics file (all-day, with a reminder the evening before): both, or just one. */
export function bookingIcs(b: CalendarBooking, now = new Date(), only?: MoveEvent["kind"]): string {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Storage Network//Tote rentals//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...moveEvents(b)
      .filter((e) => !only || e.kind === only)
      .flatMap((e) => [
      "BEGIN:VEVENT",
      `UID:${e.kind}-${b.token}@storage-network.app`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(e.date)}`,
      `DTEND;VALUE=DATE:${compact(nextDay(e.date))}`,
      `SUMMARY:${icsText(title(b, e))}`,
      `DESCRIPTION:${icsText(details(b, e))}`,
      ...(e.address ? [`LOCATION:${icsText(e.address)}`] : []),
      `URL:${b.pageUrl}`,
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${icsText(title(b, e))}`,
      "TRIGGER:-PT6H",
      "END:VALARM",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Where the .ics lives: on the main site (a business subdomain serves no files under /booking). Apple Calendar opens it straight from the link. */
export function bookingIcsPath(slug: string, token: string, only?: MoveEvent["kind"]): string {
  return `/t/${slug}/booking/${token}/calendar.ics${only ? `?event=${only}` : ""}`;
}
