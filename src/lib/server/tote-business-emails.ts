import { escapeHtml } from "@/lib/emails/giftTemplates";
import { INSTALLER_TOTE_PRICE_CENTS, formatCents, storefrontUrl } from "@/lib/tote-business";
import type { EmailBrand } from "@/lib/emails/components/masterEmailLayout";
import { bookingIcsPath, googleCalendarUrl, outlookCalendarUrl, mapsUrl, moveEvents } from "@/lib/tote-booking-links";

// ═══════════════════════════════════════════════════════════════════════════
// Tote rental business emails: a new booking (to the business and the
// customer) and booking confirmed / cancelled (to the customer). Sent from
// the storefront action and, for paid bookings, once payment lands.
// ═══════════════════════════════════════════════════════════════════════════


const fmtDate = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

function detailsTable(rows: [string, string][]): string {
  return `<table style="width:100%;font-size:14px;color:#cbd5e1;border-collapse:collapse;">${rows
    .map(
      ([k, v]) =>
        `<tr style="border-top:1px solid #1e293b;"><td style="padding:8px 0;color:#94a3b8;">${k}</td><td style="padding:8px 0;text-align:right;color:#e2e8f0;">${v}</td></tr>`,
    )
    .join("")}</table>`;
}

export type BookingRow = {
  package_name: string;
  tote_count: number;
  duration_days?: number;
  price_cents?: number;
  /** Paid online (card) at booking */
  paid?: boolean;
  customer_name: string;
  customer_email: string;
  customer_phone?: string | null;
  /** Move details: empty until the customer adds them, after booking */
  delivery_address?: string | null;
  delivery_zip?: string | null;
  delivery_date: string | null;
  pickup_date: string | null;
  notes?: string | null;
  /** Opens the customer's own booking page */
  access_token?: string | null;
  /** Signed the rental agreement at booking */
  agreement_signed_name?: string | null;
  /** Extras added at checkout */
  extras?: { name: string; unit_cents: number; qty: number }[] | null;
  pickup_address?: string | null;
  pickup_zip?: string | null;
  delivery_window?: string | null;
  pickup_window?: string | null;
  discount_code?: string | null;
  discount_cents?: number | null;
};

const withWindow = (date: string | null, w?: string | null) => (date ? `${fmtDate(date)}${w ? `, ${escapeHtml(w)}` : ""}` : "To be added");
const mapLink = (address: string, zip?: string | null) =>
  `<a href="${mapsUrl(address, zip)}" style="color:#93c5fd;text-decoration:underline;">${escapeHtml(address)}${zip ? `, ${escapeHtml(zip)}` : ""}</a>`;
/** The delivery address, opening in maps */
const addressOf = (b: BookingRow) => (b.delivery_address ? mapLink(b.delivery_address, b.delivery_zip) : "To be added");
/** "Pickup at" row, when it's not the delivery address */
const pickupAt = (b: BookingRow): [string, string][] =>
  b.pickup_address ? [["Pickup at", mapLink(b.pickup_address, b.pickup_zip)]] : [];
export type BizRow = {
  name: string;
  slug?: string;
  contact_email: string | null;
  contact_phone: string | null;
  /** Own-brand businesses' customer emails carry their logo */
  plan?: string | null;
  logo_url?: string | null;
  /** Their own domain, once connected */
  custom_domain?: string | null;
};

/** Customer emails from an own-brand business wear its logo; the rest, ours. */
export function emailBrand(biz: BizRow): EmailBrand | null {
  // Mail apps only show hosted images (not data: URIs)
  return biz.plan === "own_brand" && biz.logo_url && /^https:\/\//.test(biz.logo_url) ? { name: biz.name, logoUrl: biz.logo_url } : null;
}
const brandShell =
  (biz: BizRow, emailShell: (title: string, body: string, brand?: EmailBrand | null) => string): Shell =>
  (title, body) =>
    emailShell(title, body, emailBrand(biz));

/** "Add to calendar" (an .ics for Apple, Outlook and the rest) plus Google Calendar links, once the dates are in. */
function calendarButtons(biz: BizRow, b: BookingRow, appUrl: string): string {
  if (!biz.slug || !b.access_token) return "";
  const cal = {
    businessName: biz.name,
    packageName: b.package_name,
    toteCount: b.tote_count,
    delivery_date: b.delivery_date,
    pickup_date: b.pickup_date,
    delivery_window: b.delivery_window ?? null,
    pickup_window: b.pickup_window ?? null,
    delivery_address: b.delivery_address ? [b.delivery_address, b.delivery_zip].filter(Boolean).join(", ") : null,
    pickup_address: b.pickup_address ? [b.pickup_address, b.pickup_zip].filter(Boolean).join(", ") : null,
    pageUrl: bookingPageUrl(biz.slug, b.access_token, biz.custom_domain),
    token: b.access_token,
  };
  const events = moveEvents(cal);
  if (!events.length) return "";
  // One quiet row per event: open it straight in the customer's calendar
  const slug = biz.slug;
  const token = b.access_token;
  const link = (href: string, label: string) => `<a href="${href}" style="color:#93c5fd;font-weight:600;">${label}</a>`;
  const row = (e: (typeof events)[number]) =>
    `${e.kind === "dropoff" ? "Drop-off" : "Pickup"}: ${[
      link(googleCalendarUrl(cal, e), "Google"),
      link(`${appUrl}${bookingIcsPath(slug, token, e.kind)}`, "Apple"),
      link(outlookCalendarUrl(cal, e), "Outlook"),
    ].join(" &middot; ")}`;
  return `<p style="text-align:center;margin:20px 0 4px;font-size:13px;line-height:1.9;color:#94a3b8;">Add to your calendar<br>${events.map(row).join("<br>")}</p>`;
}

/** The customer's booking page, on the business's own booking site. */
export function bookingPageUrl(slug: string, token: string, customDomain?: string | null): string {
  return `${storefrontUrl(slug, customDomain)}/booking/${token}`;
}
export function reviewPageUrl(slug: string, token: string, customDomain?: string | null): string {
  return `${storefrontUrl(slug, customDomain)}/review/${token}`;
}

const button = (href: string, label: string) =>
  `<div style="text-align:center;margin:24px 0 8px;"><a href="${href}" style="display:inline-block;background-color:#facc15;color:#1e293b;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:700;">${label}</a></div>`;

/** "View your rental" for customer emails, when we know the page. */
function bookingButton(biz: BizRow, b: BookingRow): string {
  if (!biz.slug || !b.access_token) return "";
  const page = bookingPageUrl(biz.slug, b.access_token, biz.custom_domain);
  const signed = b.agreement_signed_name
    ? `<p style="text-align:center;margin:4px 0 0;font-size:14px;"><a href="${page}/agreement" style="color:#475569;">Your signed rental agreement</a></p>`
    : "";
  return button(page, "View your rental") + signed;
}

type GearNote = { note: string; early: string };
/** To the owner, on top: what to buy, or who could be ready early for this booking (lib/tote-gear) */
const buyNote = (gear?: GearNote | null) =>
  gear ? yellowBox(gear.note) + (gear.early ? `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">${escapeHtml(`${gear.early} Open the booking to ask if they're ready early.`)}</p>` : "") : "";
const yellowBox = (note: string) =>
  note ? `<p style="margin:0 0 16px;padding:12px 14px;border-radius:10px;background-color:#facc15;color:#1e293b;font-size:15px;font-weight:700;">${escapeHtml(note)}</p>` : "";

/** `buy`: for the owner only, what they need to buy for it. */
export async function emailNewBooking(biz: BizRow, b: BookingRow, buy?: GearNote | null) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const { getAppUrl } = await import("@/lib/url-helper");
  const rows: [string, string][] = [
    ["Package", `${escapeHtml(b.package_name)} (${b.tote_count} totes)`],
    ["Delivery", withWindow(b.delivery_date, b.delivery_window)],
    ["Pickup", withWindow(b.pickup_date, b.pickup_window)],
    ...pickupAt(b),
    ...(b.extras?.length
      ? ([["Extras", b.extras.map((x) => `${escapeHtml(x.name)}${x.qty > 1 ? ` × ${x.qty}` : ""}`).join(", ")]] as [string, string][])
      : []),
    ...(b.discount_cents ? ([["Discount", `${escapeHtml(b.discount_code ?? "")} −${formatCents(b.discount_cents)}`]] as [string, string][]) : []),
    ["Price", `${formatCents(b.price_cents ?? 0)}${b.paid ? " · paid" : ""}`],
  ];
  const sends = [];
  if (biz.contact_email) {
    sends.push(
      sendTransactionalEmail({
        to: biz.contact_email,
        subject: `${b.paid ? "New paid booking" : "New booking request"}: ${b.customer_name}${b.delivery_date ? `, ${fmtDate(b.delivery_date)}` : ""}`,
        html: emailShell(
          "New booking request",
          `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;"><strong>${escapeHtml(b.customer_name)}</strong> ${b.paid ? "booked and paid for" : "requested"} a rental.${
            b.delivery_address
              ? ""
              : b.delivery_date
                ? " Their dates are reserved. We've asked them to add their address and phone number, and we'll email you when they do."
                : " We've asked them to add their move details (dates, addresses, phone). We'll email you when they do."
          }</p>
          ${buyNote(buy)}
          ${detailsTable([
            ...rows,
            ["Address", addressOf(b)],
            ["Email", escapeHtml(b.customer_email)],
            ...(b.customer_phone ? ([["Phone", escapeHtml(b.customer_phone)]] as [string, string][]) : []),
            ...(b.notes ? ([["Notes", escapeHtml(b.notes)]] as [string, string][]) : []),
          ])}
          <div style="text-align:center;margin:24px 0;"><a href="${getAppUrl()}/rentals/dashboard" style="display:inline-block;background-color:#facc15;color:#1e293b;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:700;">Confirm it in your dashboard &rarr;</a></div>`,
        ),
        replyTo: b.customer_email,
      }),
    );
  }
  sends.push(
    !b.delivery_address && biz.slug && b.access_token
      ? sendTransactionalEmail(addMoveDetailsEmail(biz, b, rows, brandShell(biz, emailShell)))
      : sendTransactionalEmail({
          to: b.customer_email,
          toName: b.customer_name,
          senderName: biz.name,
          replyTo: biz.contact_email ?? undefined,
          subject: `We got your tote rental request — ${biz.name}`,
          html: brandShell(biz, emailShell)(
            b.paid ? "Booking paid" : "Request received",
            `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Hi ${escapeHtml(b.customer_name)}, thanks for booking with <strong>${escapeHtml(biz.name)}</strong>. ${b.paid ? "Your payment went through. " : ""}We'll confirm your dates shortly.</p>
            ${detailsTable(rows)}
            ${bookingButton(biz, b)}
            ${biz.contact_phone ? `<p style="margin:16px 0 0;color:#94a3b8;font-size:14px;">Questions? Call ${escapeHtml(biz.contact_phone)} or reply to this email.</p>` : ""}`,
          ),
        }),
  );
  await Promise.all(sends);
}

type Shell = (title: string, body: string) => string;

/** To the customer, right after booking: the one thing left to do. */
function addMoveDetailsEmail(biz: BizRow, b: BookingRow, rows: [string, string][], emailShell: Shell, reminder = false) {
  const page = bookingPageUrl(biz.slug!, b.access_token!, biz.custom_domain);
  const first = escapeHtml(b.customer_name.split(" ")[0]);
  return {
    to: b.customer_email,
    toName: b.customer_name,
    senderName: biz.name,
    replyTo: biz.contact_email ?? undefined,
    subject: reminder ? `Reminder: add your move details — ${biz.name}` : `Next step: add your move details — ${biz.name}`,
    html: emailShell(
      reminder ? "We still need your move details" : b.paid ? "You're booked. One more step." : "Request received. One more step.",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Hi ${first}, ${
        reminder ? `your totes from <strong>${escapeHtml(biz.name)}</strong> can't be scheduled yet.` : `thanks for booking with <strong>${escapeHtml(biz.name)}</strong>.${b.paid ? " Your payment went through." : ""}`
      } ${
        b.delivery_date
          ? `Your totes are reserved for <strong>${fmtDate(b.delivery_date)}</strong> to <strong>${fmtDate(b.pickup_date ?? b.delivery_date)}</strong>. Now tell us where to bring them: your address and phone number. It takes about a minute.`
          : "Tell us when and where to bring your totes: your delivery date, addresses and phone number. It takes about a minute."
      }</p>
      ${button(page, "Add your move details")}
      <p style="margin:0 0 20px;color:#94a3b8;font-size:13px;text-align:center;">We can't schedule your drop-off until you do.</p>
      ${detailsTable(b.delivery_date ? rows : rows.filter(([k]) => k !== "Delivery" && k !== "Pickup"))}
      ${b.agreement_signed_name ? `<p style="text-align:center;margin:16px 0 0;font-size:14px;"><a href="${page}/agreement" style="color:#94a3b8;">Your signed rental agreement</a></p>` : ""}
      ${biz.contact_phone ? `<p style="margin:16px 0 0;color:#94a3b8;font-size:14px;">Questions? Call ${escapeHtml(biz.contact_phone)} or reply to this email.</p>` : ""}`,
    ),
  };
}

/** A day after booking, if the move details still aren't in. */
export async function emailMoveDetailsReminder(biz: BizRow & { slug: string }, b: BookingRow & { access_token: string }) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const rows: [string, string][] = [
    ["Package", `${escapeHtml(b.package_name)} (${b.tote_count} totes)`],
    ...(b.delivery_date
      ? ([
          ["Delivery", fmtDate(b.delivery_date)],
          ["Pickup", fmtDate(b.pickup_date ?? b.delivery_date)],
        ] as [string, string][])
      : []),
  ];
  await sendTransactionalEmail(addMoveDetailsEmail(biz, b, rows, brandShell(biz, emailShell), true));
}

/** The customer added (or changed) their move details: tell the business, and confirm to the customer. */
export async function emailMoveDetails(biz: BizRow, b: BookingRow, updated: boolean, buy?: GearNote | null) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const { getAppUrl } = await import("@/lib/url-helper");
  const rows: [string, string][] = [
    ["Package", `${escapeHtml(b.package_name)} (${b.tote_count} totes)`],
    ["Delivery", withWindow(b.delivery_date, b.delivery_window)],
    ["Pickup", withWindow(b.pickup_date, b.pickup_window)],
    ["Address", addressOf(b)],
    ...pickupAt(b),
  ];
  const sends = [];
  if (biz.contact_email) {
    sends.push(
      sendTransactionalEmail({
        to: biz.contact_email,
        replyTo: b.customer_email,
        subject: `${updated ? "Move details changed" : "Move details in"}: ${b.customer_name}${b.delivery_date ? `, ${fmtDate(b.delivery_date)}` : ""}`,
        html: emailShell(
          updated ? "Move details changed" : "Ready to schedule",
          `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;"><strong>${escapeHtml(b.customer_name)}</strong> ${updated ? "changed" : "added"} their move details.</p>
          ${buyNote(buy)}
          ${detailsTable([
            ...rows,
            ["Email", escapeHtml(b.customer_email)],
            ...(b.customer_phone ? ([["Phone", escapeHtml(b.customer_phone)]] as [string, string][]) : []),
            ...(b.notes ? ([["Notes", escapeHtml(b.notes)]] as [string, string][]) : []),
          ])}
          ${button(`${getAppUrl()}/rentals/dashboard`, "Confirm it in your dashboard")}`,
        ),
      }),
    );
  }
  sends.push(
    sendTransactionalEmail({
      to: b.customer_email,
      toName: b.customer_name,
      senderName: biz.name,
      replyTo: biz.contact_email ?? undefined,
      subject: `Got your move details — ${biz.name}`,
      html: brandShell(biz, emailShell)(
        "Got your move details",
        `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Thanks, ${escapeHtml(b.customer_name.split(" ")[0])}. <strong>${escapeHtml(biz.name)}</strong> will confirm your drop-off shortly.</p>
        ${detailsTable(rows)}
        ${calendarButtons(biz, b, getAppUrl())}
        ${bookingButton(biz, b)}`,
      ),
    }),
  );
  await Promise.all(sends);
}

/** labels: the business has QR labels on its totes, so the customer can scan them into a packing list */
export async function emailCustomerStatus(biz: BizRow, b: BookingRow, status: "confirmed" | "cancelled", labels = false) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const { getAppUrl } = await import("@/lib/url-helper");
  const confirmed = status === "confirmed";
  await sendTransactionalEmail({
    to: b.customer_email,
    toName: b.customer_name,
    senderName: biz.name,
    replyTo: biz.contact_email ?? undefined,
    subject: confirmed ? `Your tote rental is confirmed — ${biz.name}` : `Your tote rental was cancelled — ${biz.name}`,
    html: brandShell(biz, emailShell)(
      confirmed ? "You're booked" : "Booking cancelled",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Hi ${escapeHtml(b.customer_name)}, ${
        confirmed
          ? `<strong>${escapeHtml(biz.name)}</strong> confirmed your rental.`
          : `<strong>${escapeHtml(biz.name)}</strong> cancelled your rental request. Reply to this email if you have questions.`
      }</p>
      ${detailsTable([
        ["Package", `${escapeHtml(b.package_name)} (${b.tote_count} totes)`],
        ["Delivery", withWindow(b.delivery_date, b.delivery_window)],
        ["Pickup", withWindow(b.pickup_date, b.pickup_window)],
        ...pickupAt(b),
      ])}
      ${confirmed ? calendarButtons(biz, b, getAppUrl()) : ""}
      ${confirmed ? bookingButton(biz, b) : ""}
      ${confirmed ? `<p style="margin:8px 0 0;color:#94a3b8;font-size:14px;text-align:center;">Need another date or an extra week? Ask on that page.${labels ? " When your totes arrive, scan them there to keep a free list of what's in each one." : ""}</p>` : ""}`,
    ),
  });
}

/** To the business: a customer says their totes are packed up and ready to go. */
export async function emailPickupRequested(biz: BizRow, b: BookingRow & { access_token: string }) {
  if (!biz.contact_email) return;
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const { getAppUrl } = await import("@/lib/url-helper");
  await sendTransactionalEmail({
    to: biz.contact_email,
    replyTo: b.customer_email,
    subject: `Ready for pickup: ${b.customer_name}`,
    html: emailShell(
      "Ready for pickup",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;"><strong>${escapeHtml(b.customer_name)}</strong> says their totes are ready to be picked up.</p>
      ${detailsTable([
        ["Package", `${escapeHtml(b.package_name)} (${b.tote_count} totes)`],
        ["Scheduled pickup", withWindow(b.pickup_date, b.pickup_window)],
        ["Address", addressOf(b)],
        ...(b.customer_phone ? ([["Phone", escapeHtml(b.customer_phone)]] as [string, string][]) : []),
      ])}
      ${button(`${getAppUrl()}/rentals/dashboard`, "Open your dashboard")}`,
    ),
  });
}

/** To a customer who has their totes: are you ready early? Keeping them until the pickup day is fine. */
export async function emailEarlyPickup(biz: BizRow & { slug: string }, b: BookingRow & { access_token: string }) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const day = b.pickup_date ? fmtDate(b.pickup_date) : "your pickup day";
  await sendTransactionalEmail({
    to: b.customer_email,
    toName: b.customer_name,
    senderName: biz.name,
    replyTo: biz.contact_email ?? undefined,
    subject: `Done with your totes early? — ${biz.name}`,
    html: brandShell(biz, emailShell)(
      "Done with your totes early?",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Hi ${escapeHtml(b.customer_name.split(" ")[0])}, if you're finished with your ${b.tote_count} totes, <strong>${escapeHtml(biz.name)}</strong> can pick them up sooner. Open your rental and tap “My totes are ready for pickup”, and they'll be in touch.</p>
      ${button(bookingPageUrl(biz.slug, b.access_token, biz.custom_domain), "Open your rental")}
      <p style="margin:16px 0 0;color:#e2e8f0;font-size:15px;">Still using them? Nothing to do. Your pickup stays ${day}.</p>
      ${biz.contact_phone ? `<p style="margin:16px 0 0;color:#94a3b8;font-size:14px;">Questions? Call ${escapeHtml(biz.contact_phone)} or reply to this email.</p>` : ""}`,
    ),
  });
}

/** To the customer: how did we do? One tap to a star rating. */
export async function emailReviewRequest(biz: BizRow & { slug: string }, b: BookingRow & { access_token: string }) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const url = reviewPageUrl(biz.slug, b.access_token, biz.custom_domain);
  const star = (n: number) =>
    `<a href="${url}?rating=${n}" style="display:inline-block;margin:0 3px;font-size:34px;line-height:1;color:#facc15;text-decoration:none;" aria-label="${n} star${n === 1 ? "" : "s"}">&#9733;</a>`;
  await sendTransactionalEmail({
    to: b.customer_email,
    toName: b.customer_name,
    senderName: biz.name,
    replyTo: biz.contact_email ?? undefined,
    subject: `How did your move go? — ${biz.name}`,
    html: brandShell(biz, emailShell)(
      "How did we do?",
      `<p style="margin:0 0 8px;color:#e2e8f0;font-size:15px;">Hi ${escapeHtml(b.customer_name.split(" ")[0])}, thanks for moving with <strong>${escapeHtml(biz.name)}</strong>. A quick review helps other people in your area find us.</p>
      <p style="margin:0 0 4px;color:#94a3b8;font-size:14px;text-align:center;">Tap a star to rate us</p>
      <div style="text-align:center;margin:0 0 8px;">${[1, 2, 3, 4, 5].map(star).join("")}</div>
      ${button(url, "Leave a review")}`,
    ),
  });
}

// ── Bookings that wait on the owner's OK, and bookings the owner entered ──

const rentalRows = (b: BookingRow): [string, string][] => [
  ["Package", `${escapeHtml(b.package_name)} (${b.tote_count} totes)`],
  ["Delivery", withWindow(b.delivery_date, b.delivery_window)],
  ["Pickup", withWindow(b.pickup_date, b.pickup_window)],
  ...(b.delivery_address ? ([["Address", addressOf(b)]] as [string, string][]) : []),
  ...pickupAt(b),
  ...(b.extras?.length
    ? ([["Extras", b.extras.map((x) => `${escapeHtml(x.name)}${x.qty > 1 ? ` × ${x.qty}` : ""}`).join(", ")]] as [string, string][])
    : []),
  ...(b.discount_cents ? ([["Discount", `${escapeHtml(b.discount_code ?? "")} −${formatCents(b.discount_cents)}`]] as [string, string][]) : []),
  ["Total", `${formatCents(b.price_cents ?? 0)}${b.paid ? " · paid" : ""}`],
];

const steps = (items: string[]) =>
  `<table role="presentation" style="width:100%;margin:4px 0 8px;border-collapse:collapse;">${items
    .map(
      (t, i) =>
        `<tr><td style="width:30px;padding:6px 0;vertical-align:top;"><span style="display:inline-block;width:22px;height:22px;line-height:22px;text-align:center;border-radius:11px;background-color:#facc15;color:#1e293b;font-size:12px;font-weight:800;">${i + 1}</span></td><td style="padding:6px 0;color:#e2e8f0;font-size:14px;">${t}</td></tr>`,
    )
    .join("")}</table>`;

/**
 * A customer asked for dates when the business was short on totes. The
 * request came through anyway: the owner decides (and can add totes).
 */
export async function emailNeedsApproval(biz: BizRow, b: BookingRow, totesShort: number, buy?: GearNote | null) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const { getAppUrl } = await import("@/lib/url-helper");
  const first = escapeHtml(b.customer_name.split(" ")[0]);
  const sends = [];
  if (biz.contact_email) {
    sends.push(
      sendTransactionalEmail({
        to: biz.contact_email,
        replyTo: b.customer_email,
        subject: `Needs your OK: ${b.customer_name}, ${b.tote_count} totes${b.delivery_date ? ` from ${fmtDate(b.delivery_date)}` : ""}`,
        html: emailShell(
          "A booking needs your OK",
          `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;"><strong>${escapeHtml(b.customer_name)}</strong> wants to book, but you're <strong>${totesShort} ${totesShort === 1 ? "tote" : "totes"} short</strong> on some of those days. We didn't turn them away. Approve it if you can make it work, and we'll email them a link to pay.</p>
          ${buyNote(buy)}
          ${detailsTable([...rentalRows(b), ["Email", escapeHtml(b.customer_email)]])}
          ${button(`${getAppUrl()}/rentals/dashboard?tab=bookings`, "Approve or decline")}`,
        ),
      }),
    );
  }
  if (biz.slug && b.access_token) {
    sends.push(
      sendTransactionalEmail({
        to: b.customer_email,
        toName: b.customer_name,
        senderName: biz.name,
        replyTo: biz.contact_email ?? undefined,
        subject: `We got your request — ${biz.name}`,
        html: brandShell(biz, emailShell)(
          "Request received",
          `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Hi ${first}, thanks for choosing <strong>${escapeHtml(biz.name)}</strong>. Your dates are popular, so we're making sure your totes are ready. You haven't been charged.</p>
          ${steps([
            `${escapeHtml(biz.name)} confirms your totes, usually within a day.`,
            "You get an email with a secure link to pay and lock in your booking.",
            "Tell us where to bring them. You can do that now, from your booking page.",
          ])}
          ${detailsTable(rentalRows(b))}
          ${button(bookingPageUrl(biz.slug, b.access_token, biz.custom_domain), "View your request")}
          ${biz.contact_phone ? `<p style="margin:16px 0 0;color:#94a3b8;font-size:14px;">Questions? Call ${escapeHtml(biz.contact_phone)} or reply to this email.</p>` : ""}`,
        ),
      }),
    );
  }
  await Promise.all(sends);
}

/**
 * To the customer: their booking is a go. Either the owner approved their
 * request, or the owner booked it for them (a phone call). The one button
 * takes them to sign (if they haven't) and pay (if the business takes cards).
 */
export async function emailBookingReady(biz: BizRow & { slug: string }, b: BookingRow & { access_token: string }, o: { kind: "approved" | "entered"; payOnline: boolean; mustSign: boolean }) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const { getAppUrl } = await import("@/lib/url-helper");
  const first = escapeHtml(b.customer_name.split(" ")[0]);
  const page = bookingPageUrl(biz.slug, b.access_token, biz.custom_domain);
  const todo = [
    ...(o.mustSign ? ["Review and sign the rental agreement."] : []),
    ...(o.payOnline ? [`Pay ${formatCents(b.price_cents ?? 0)} by card. It's secure and takes a minute.`] : []),
    ...(!b.delivery_address ? ["Tell us where to bring your totes."] : []),
  ];
  const cta = o.payOnline ? `${o.mustSign ? "Sign and pay" : "Pay"} ${formatCents(b.price_cents ?? 0)}` : o.mustSign ? "Sign your rental agreement" : "View your booking";
  const intro =
    o.kind === "approved"
      ? `Good news: <strong>${escapeHtml(biz.name)}</strong> has your totes. Your booking is approved.`
      : `<strong>${escapeHtml(biz.name)}</strong> booked your moving totes. Here's everything in one place.`;
  await sendTransactionalEmail({
    to: b.customer_email,
    toName: b.customer_name,
    senderName: biz.name,
    replyTo: biz.contact_email ?? undefined,
    subject: o.payOnline
      ? `${o.kind === "approved" ? "You're approved" : "Your tote rental"}: ${o.mustSign ? "sign and pay" : "pay"} to lock it in — ${biz.name}`
      : `${o.kind === "approved" ? "You're approved" : "Your tote rental is booked"} — ${biz.name}`,
    html: brandShell(biz, emailShell)(
      o.kind === "approved" ? "You're approved" : "You're booked",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Hi ${first}, ${intro}${todo.length ? ` ${todo.length === 1 ? "One quick step left" : "A couple of quick steps left"}:` : ""}</p>
      ${todo.length ? steps(todo) : ""}
      ${button(page, cta)}
      ${o.payOnline ? `<p style="margin:0 0 20px;color:#94a3b8;font-size:13px;text-align:center;">&#128274; Secure checkout by Stripe. Your totes are set aside for your dates.</p>` : ""}
      ${detailsTable(rentalRows(b))}
      ${b.delivery_address ? calendarButtons(biz, b, getAppUrl()) : ""}
      ${biz.contact_phone ? `<p style="margin:16px 0 0;color:#94a3b8;font-size:14px;">Questions? Call ${escapeHtml(biz.contact_phone)} or reply to this email.</p>` : ""}`,
    ),
  });
}

/** A booking paid from its emailed link: the customer's receipt, and a heads-up to the owner. */
export async function emailBookingPaid(biz: BizRow & { slug: string }, b: BookingRow & { access_token: string }, confirmed: boolean) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const { getAppUrl } = await import("@/lib/url-helper");
  const rows = rentalRows({ ...b, paid: true });
  const sends = [
    sendTransactionalEmail({
      to: b.customer_email,
      toName: b.customer_name,
      senderName: biz.name,
      replyTo: biz.contact_email ?? undefined,
      subject: `Payment received — ${biz.name}`,
      html: brandShell(biz, emailShell)(
        "Paid. You're all set.",
        `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Thanks, ${escapeHtml(b.customer_name.split(" ")[0])}. Your payment to <strong>${escapeHtml(biz.name)}</strong> went through${
          confirmed ? " and your rental is confirmed" : ""
        }.${b.delivery_address ? "" : " Last step: tell us where to bring your totes."}</p>
        ${detailsTable(rows)}
        ${b.delivery_address ? calendarButtons(biz, b, getAppUrl()) : ""}
        ${button(bookingPageUrl(biz.slug, b.access_token, biz.custom_domain), b.delivery_address ? "View your rental" : "Add your move details")}`,
      ),
    }),
  ];
  if (biz.contact_email) {
    sends.push(
      sendTransactionalEmail({
        to: biz.contact_email,
        replyTo: b.customer_email,
        subject: `Paid: ${b.customer_name}, ${formatCents(b.price_cents ?? 0)}`,
        html: emailShell(
          "Booking paid",
          `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;"><strong>${escapeHtml(b.customer_name)}</strong> paid for their rental${confirmed ? ". It's confirmed on your schedule." : "."}</p>
          ${detailsTable(rows)}
          ${button(`${getAppUrl()}/rentals/dashboard?tab=bookings`, "Open your bookings")}`,
        ),
      }),
    );
  }
  await Promise.all(sends);
}


// ── Welcome: sent once, right after a tote rental business signs up ───────

export type WelcomeBiz = {
  name: string;
  slug: string;
  plan: "network" | "own_brand";
  city: string | null;
  ownerFirstName?: string | null;
  /** Opens the draft site for anyone with the link */
  previewUrl: string;
  /** Signed up from a lead pack: its packages and partners came with them */
  fromPack?: boolean;
  /** A rack installer adding tote rentals: the installer rate, not the two plans */
  installer?: boolean;
};

/** The steps a new business takes to start taking bookings, each a link into its dashboard. */
export function welcomeSteps(dashboard: string, fromPack = false): { title: string; body: string; href: string }[] {
  return [
    { title: "Set your service area", body: "Your home ZIP and how far you drive. This also lists you on the city pages for every town you cover.", href: `${dashboard}?tab=settings#service-area` },
    { title: "Check your packages", body: fromPack ? "We brought over the packages from your lead pack. Check the tote counts, prices and rental lengths." : "We added three starter packages. Set your own tote counts and prices.", href: `${dashboard}?tab=packages` },
    { title: "Turn on card payments", body: "Connect Stripe so customers pay when they book, straight to you.", href: `${dashboard}?tab=settings#payments` },
    { title: "Go live when you're ready", body: "Press Go live, start your plan, and your site opens to the public. You can let bookings pay down the plan.", href: dashboard },
    { title: "Get on Google Maps", body: "Set up a free Google Business Profile as a service-area business, your home address hidden. We fill in your name, phone, cities and website for you.", href: `${dashboard}?tab=settings#google` },
  ];
}

type PlanInfo = { name: string; priceCents: number; pitch: string; points: string[] };

/** The two plans side by side, the one they picked marked. Email-safe table layout. */
export function planComparison(picked: "network" | "own_brand", plans: Record<"network" | "own_brand", PlanInfo>): string {
  const col = (key: "network" | "own_brand") => {
    const p = plans[key];
    const mine = key === picked;
    return `<td style="vertical-align:top;width:50%;padding:16px;border-radius:12px;background-color:${mine ? "#1e293b" : "#0f172a"};border:${mine ? "2px solid #facc15" : "1px solid #1e293b"};">
      ${mine ? `<div style="display:inline-block;background-color:#facc15;color:#1e293b;font-size:11px;font-weight:800;padding:2px 8px;border-radius:10px;margin-bottom:8px;">Your pick</div>` : `<div style="height:22px;margin-bottom:8px;"></div>`}
      <div style="color:#f8fafc;font-weight:800;font-size:15px;">${p.name}</div>
      <div style="color:#facc15;font-weight:800;font-size:24px;margin:4px 0;">$${p.priceCents / 100}<span style="color:#94a3b8;font-size:13px;font-weight:600;">/month</span></div>
      <div style="color:#cbd5e1;font-size:13px;margin-bottom:8px;">${p.pitch}</div>
      ${p.points.map((t) => `<div style="color:#94a3b8;font-size:13px;padding:2px 0;">&#10003; ${escapeHtml(t)}</div>`).join("")}
    </td>`;
  };
  return `<p style="margin:0 0 4px;color:#f8fafc;font-size:16px;font-weight:700;">Your plan</p>
    <p style="margin:0 0 12px;color:#94a3b8;font-size:14px;">Both plans include your booking site, unlimited bookings, card payments straight to you, city page listings and realtor gift deliveries. The difference is whose name customers see. You can switch in your dashboard until you start your plan.</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:0 -8px 12px;"><tr>${col("network")}${col("own_brand")}</tr></table>
    <div style="background-color:#0f172a;border:1px solid #1e293b;border-radius:12px;padding:14px 16px;margin:0 0 32px;">
      <div style="color:#f8fafc;font-weight:800;font-size:15px;">Let bookings pay your plan</div>
      <div style="color:#94a3b8;font-size:13px;margin-top:4px;">On either plan, pick 5 to 25% of each card booking to go toward your monthly charge. Once bookings cover it, the rest are all yours. Set it in your dashboard.</div>
    </div>`;
}

/** An installer's price, in place of the plan comparison. */
function installerRateNote(): string {
  return `<div style="background-color:#0f172a;border:1px solid #1e293b;border-radius:12px;padding:14px 16px;margin:0 0 32px;">
      <div style="color:#f8fafc;font-weight:800;font-size:15px;">Your installer rate: ${formatCents(INSTALLER_TOTE_PRICE_CENTS)}/month</div>
      <div style="color:#94a3b8;font-size:13px;margin-top:4px;">Nothing to pay until you go live. Cancel any time.</div>
    </div>`;
}

/** The welcome email's subject and HTML (split out so it can be previewed). */
export async function welcomeEmail(biz: WelcomeBiz): Promise<{ subject: string; html: string }> {
  const { emailShell } = await import("@/lib/email");
  const { getAppUrl } = await import("@/lib/url-helper");
  const { displayName, TOTE_BUSINESS_PLANS } = await import("@/lib/tote-business");
  const dashboard = `${getAppUrl()}/rentals/dashboard`;
  const site = storefrontUrl(biz.slug);
  const siteLabel = site.replace(/^https:\/\//, "");
  const shown = displayName({ plan: biz.plan, name: biz.name, city: biz.city });
  const hi = biz.ownerFirstName ? `Hi ${escapeHtml(biz.ownerFirstName)}, ` : "";

  const steps = welcomeSteps(dashboard, biz.fromPack)
    .map(
      (s, i) => `<tr>
        <td style="vertical-align:top;padding:14px 14px 14px 0;width:32px;"><div style="width:28px;height:28px;border-radius:14px;background-color:#facc15;color:#1e293b;font-weight:800;font-size:14px;line-height:28px;text-align:center;">${i + 1}</div></td>
        <td style="vertical-align:top;padding:14px 0;border-bottom:1px solid #1e293b;">
          <a href="${s.href}" style="color:#f8fafc;font-weight:700;font-size:15px;text-decoration:none;">${s.title}</a>
          <div style="color:#94a3b8;font-size:14px;margin-top:2px;">${s.body}</div>
        </td>
      </tr>`,
    )
    .join("");

  return {
    subject: `Welcome to Storage Network — ${shown} is set up`,
    html: emailShell(
      "Your tote rental business is set up",
      `<p style="margin:0 0 20px;color:#e2e8f0;font-size:15px;">${hi}your booking site is ready to look at and make yours.${biz.fromPack ? " The partners from your lead pack are in Sales, with follow-ups set." : ""}</p>
      <div style="background-color:#0f172a;border:1px solid #1e293b;border-radius:12px;padding:18px;text-align:center;margin:0 0 28px;">
        <div style="color:#94a3b8;font-size:13px;">Your preview link</div>
        <a href="${biz.previewUrl}" style="color:#facc15;font-size:20px;font-weight:800;">See your booking site</a>
        <div style="color:#94a3b8;font-size:13px;margin-top:8px;">Anyone with this link can see your draft. Your public address, <span style="color:#e2e8f0;">${siteLabel}</span>, works once you go live.</div>
      </div>
      <div style="text-align:center;margin:0 0 32px;"><a href="${dashboard}" style="display:inline-block;background-color:#facc15;color:#1e293b;padding:14px 32px;border-radius:10px;text-decoration:none;font-weight:800;font-size:16px;">Open your dashboard &rarr;</a></div>
      ${biz.installer ? installerRateNote() : planComparison(biz.plan, TOTE_BUSINESS_PLANS)}
      <p style="margin:0 0 4px;color:#f8fafc;font-size:16px;font-weight:700;">Five steps to your first booking</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">${steps}</table>
      <div style="text-align:center;margin:28px 0 24px;"><a href="${dashboard}" style="display:inline-block;background-color:#facc15;color:#1e293b;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:700;">Go to your dashboard &rarr;</a></div>
      <p style="margin:0 0 8px;color:#f8fafc;font-size:15px;font-weight:700;">Once you're live</p>
      <ul style="margin:0 0 20px;padding-left:18px;color:#cbd5e1;font-size:14px;">
        <li style="margin-bottom:6px;"><strong style="color:#e2e8f0;">Print your branding kit</strong> for flyers and tote labels with your booking QR code.</li>
        <li style="margin-bottom:6px;"><strong style="color:#e2e8f0;">Turn on realtor gifts</strong> to get paid delivering totes that agents send their clients.</li>
        <li><strong style="color:#e2e8f0;">Set up the tote manager</strong> (free with your plan) to track every tote with its own QR label.</li>
      </ul>
      <p style="margin:0;color:#94a3b8;font-size:13px;">Questions? Just reply to this email.</p>`,
    ),
  };
}

export async function emailToteBusinessWelcome(to: string, biz: WelcomeBiz) {
  const { sendTransactionalEmail } = await import("@/lib/email");
  const { subject, html } = await welcomeEmail(biz);
  await sendTransactionalEmail({ to, replyTo: "support@storage-network.app", subject, html });
}

// ── Setup emails: days 1, 3 and 7 for a business that hasn't gone live ────

export type SetupBiz = {
  id: string;
  slug: string;
  /** What customers see */
  name: string;
  hasArea: boolean;
  needsLogo: boolean;
  introEndsAt: string | null;
};

/** One setup email's subject and HTML (src/lib/tote-setup-emails.ts says when). */
export async function setupEmail(step: 1 | 2 | 3, biz: SetupBiz): Promise<{ subject: string; html: string; unsubscribeUrl: string }> {
  const { emailShell } = await import("@/lib/email");
  const { getAppUrl } = await import("@/lib/url-helper");
  const { INTRO_OFFER, inIntro } = await import("@/lib/tote-business");
  const { signSetupUnsubscribe, storefrontPreviewUrl } = await import("@/lib/server/storefront-preview");
  const app = getAppUrl();
  const dashboard = `${app}/rentals/dashboard`;
  const preview = storefrontPreviewUrl(app, biz);
  const unsubscribeUrl = `${app}/api/unsubscribe-setup?b=${biz.id}&k=${signSetupUnsubscribe(biz.id)}`;
  const name = escapeHtml(biz.name);
  const p = (t: string) => `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">${t}</p>`;
  const link = (href: string, label: string) => `<a href="${href}" style="color:#facc15;font-weight:700;">${label}</a>`;
  const button = (href: string, label: string) =>
    `<div style="text-align:center;margin:24px 0;"><a href="${href}" style="display:inline-block;background-color:#facc15;color:#1e293b;padding:14px 32px;border-radius:10px;text-decoration:none;font-weight:800;font-size:16px;">${label}</a></div>`;
  const { promoFooter } = await import("@/lib/emails/marketingLayout");
  const footer = promoFooter({
    reason: "You're getting this because you set up a booking site on Storage Network.",
    unsubscribeUrl,
    label: "Unsubscribe from setup reminders",
    stillGet: "You'll still get emails about your account and bookings.",
  });

  if (step === 1) {
    const next = !biz.hasArea
      ? { t: "set your service area, so customers know you deliver to them", href: `${dashboard}?tab=settings#service-area`, label: "Set your service area" }
      : biz.needsLogo
        ? { t: "add your logo", href: `${dashboard}?tab=settings#design`, label: "Add your logo" }
        : { t: "check your packages and prices", href: `${dashboard}?tab=pricing`, label: "Check your packages" };
    return {
      subject: `Your preview link for ${biz.name}`,
      unsubscribeUrl,
      html: emailShell(
        "Take a look at your booking site",
        `${p(`Here's ${link(preview, `${name}, as customers will see it`)}. Anyone with the link can see your draft, so send it to someone you trust and ask what they think.`)}
        ${p(`One next step: ${next.t}.`)}
        ${button(next.href, next.label)}${footer}`,
      ),
    };
  }
  if (step === 2) {
    return {
      subject: "Want to finish your site together?",
      unsubscribeUrl,
      html: emailShell(
        "Launch it with us",
        `${p(`Book a 15-minute Google Meet with the owner of Storage Network. We'll go through ${name} together, set up what's left and get you ready for your first booking.`)}
        ${p("Pick a time from the launch call card on your dashboard.")}
        ${button(dashboard, "Pick a time")}
        ${p(`Prefer to look around first? ${link(preview, "Open your preview")}.`)}${footer}`,
      ),
    };
  }
  const intro = inIntro(biz.introEndsAt)
    ? p(
        `Your ${INTRO_OFFER.percentOff}% intro price runs until ${new Date(biz.introEndsAt!).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}. It covers the months between when you start your plan and then.`,
      )
    : "";
  return {
    subject: `${biz.name} is ready when you are`,
    unsubscribeUrl,
    html: emailShell(
      "Ready when you are",
      `${p(`This is our last reminder. ${name} is saved just as you left it, and there's nothing to pay until you go live.`)}
      ${p("When you're ready, press Go live and start your plan. There's no contract.")}
      ${intro}
      ${button(dashboard, "Open your dashboard")}
      ${p("Decided it's not for you, or stuck on something? Reply and tell us. We read every one.")}${footer}`,
    ),
  };
}

export async function emailToteSetup(to: string, step: 1 | 2 | 3, biz: SetupBiz) {
  const { sendTransactionalEmail } = await import("@/lib/email");
  const { subject, html, unsubscribeUrl } = await setupEmail(step, biz);
  const res = await sendTransactionalEmail({
    to,
    replyTo: "support@storage-network.app",
    subject,
    html,
    headers: { "List-Unsubscribe": `<${unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  });
  if (!res.success) throw new Error(res.error ?? "send failed");
}

/** A question from the storefront's contact form. Reply goes to the customer. */
export async function emailToteMessage(biz: { name: string; contact_email: string }, m: { name: string; email: string; phone?: string; body: string }) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  await sendTransactionalEmail({
    to: biz.contact_email,
    subject: `Question from ${m.name}`,
    html: emailShell(
      "A question from your booking site",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;white-space:pre-wrap;">${escapeHtml(m.body)}</p>
      ${detailsTable([
        ["From", escapeHtml(m.name)],
        ["Email", escapeHtml(m.email)],
        ...(m.phone ? ([["Phone", escapeHtml(m.phone)]] as [string, string][]) : []),
      ])}
      <p style="margin:16px 0 0;color:#94a3b8;font-size:14px;">Reply to this email to answer ${escapeHtml(m.name)}.</p>`,
    ),
    replyTo: m.email,
  });
}

// ── Damaged tote charges ─────────────────────────────────────────────────

export type DamageEmail = {
  customer_name: string;
  customer_email: string;
  amount_cents: number;
  tote_code: string;
  access_token?: string | null;
  /** Signed links: the tote going out to them (if we have it) and the damage */
  photos?: { before: EmailPhoto | null; damage: EmailPhoto[] };
};

/** A photo for an email: its link and when it was taken. */
export type EmailPhoto = { url: string; at: string };

/** The damage photos, with the tote as it went out beside them when there is one. */
function damagePhotos(p: DamageEmail["photos"]): string {
  if (!p || (!p.damage.length && !p.before)) return "";
  const img = ({ url, at }: EmailPhoto, caption: string) =>
    `<td style="padding:4px;vertical-align:top;width:50%;"><a href="${escapeHtml(url)}"><img src="${escapeHtml(url)}" alt="${escapeHtml(caption)}" width="250" style="display:block;width:100%;max-width:250px;border-radius:8px;border:1px solid #334155;"></a><p style="margin:6px 0 0;font-size:12px;color:#94a3b8;text-align:center;">${escapeHtml(caption)}<br><span style="font-size:11px;color:#64748b;">Taken ${escapeHtml(at)}</span></p></td>`;
  const cells = [...(p.before ? [img(p.before, "When it went out to you")] : []), ...p.damage.map((u, i) => img(u, p.damage.length > 1 ? `The damage (${i + 1})` : "The damage"))];
  const rows: string[] = [];
  for (let i = 0; i < cells.length; i += 2) rows.push(`<tr>${cells[i]}${cells[i + 1] ?? '<td style="width:50%;"></td>'}</tr>`);
  return `<table role="presentation" style="width:100%;border-collapse:collapse;margin:16px 0 8px;">${rows.join("")}</table>`;
}

/** To the customer: notice before their card on file is charged for a damaged tote (the agreement's section 3). */
export async function emailDamageNotice(biz: BizRow, d: DamageEmail & { charge_on: string; card_last4: string | null }) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const first = escapeHtml(d.customer_name.split(" ")[0]);
  await sendTransactionalEmail({
    to: d.customer_email,
    toName: d.customer_name,
    senderName: biz.name,
    replyTo: biz.contact_email ?? undefined,
    subject: `A tote came back damaged — ${biz.name}`,
    html: brandShell(biz, emailShell)(
      "A tote came back damaged",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Hi ${first}, when <strong>${escapeHtml(biz.name)}</strong> inspected the totes from your rental, tote <strong>${escapeHtml(d.tote_code)}</strong> was damaged beyond normal wear, so it can't be rented again.</p>
      <p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">As your rental agreement allows, we'll charge the damaged-tote fee to your card on file${d.card_last4 ? ` ending in ${escapeHtml(d.card_last4)}` : ""} on <strong>${escapeHtml(d.charge_on)}</strong>.</p>
      ${detailsTable([
        ["Damaged tote", escapeHtml(d.tote_code)],
        ["Fee", formatCents(d.amount_cents)],
        ["Charged on", escapeHtml(d.charge_on)],
      ])}
      ${damagePhotos(d.photos)}
      ${biz.slug && d.access_token ? `<p style="text-align:center;margin:16px 0 0;font-size:14px;"><a href="${bookingPageUrl(biz.slug, d.access_token, biz.custom_domain)}/agreement" style="color:#94a3b8;">Your signed rental agreement</a></p>` : ""}
      <p style="margin:16px 0 0;color:#94a3b8;font-size:14px;">Think this is a mistake? Reply to this email${biz.contact_phone ? ` or call ${escapeHtml(biz.contact_phone)}` : ""} before then and we'll look again.</p>`,
    ),
  });
}

/** To the customer: the damaged-tote charge went through. */
export async function emailDamageReceipt(biz: BizRow, d: DamageEmail) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const first = escapeHtml(d.customer_name.split(" ")[0]);
  await sendTransactionalEmail({
    to: d.customer_email,
    toName: d.customer_name,
    senderName: biz.name,
    replyTo: biz.contact_email ?? undefined,
    subject: `Receipt: damaged tote fee — ${biz.name}`,
    html: brandShell(biz, emailShell)(
      "Damaged tote fee",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Hi ${first}, we charged the damaged-tote fee to your card on file, as we let you know.</p>
      ${detailsTable([
        ["Damaged tote", escapeHtml(d.tote_code)],
        ["Charged", formatCents(d.amount_cents)],
      ])}
      ${damagePhotos(d.photos)}
      ${biz.contact_phone ? `<p style="margin:16px 0 0;color:#94a3b8;font-size:14px;">Questions? Call ${escapeHtml(biz.contact_phone)} or reply to this email.</p>` : ""}`,
    ),
  });
}

/** To the business: a scheduled damage charge didn't go through. */
export async function emailDamageFailed(biz: BizRow, d: DamageEmail & { reason: string }) {
  if (!biz.contact_email) return;
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const { getAppUrl } = await import("@/lib/url-helper");
  await sendTransactionalEmail({
    to: biz.contact_email,
    subject: `Damage charge didn't go through: ${d.customer_name}`,
    html: emailShell(
      "Damage charge didn't go through",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">We couldn't charge <strong>${escapeHtml(d.customer_name)}</strong>'s card on file ${formatCents(d.amount_cents)} for damaged tote ${escapeHtml(d.tote_code)}: ${escapeHtml(d.reason)}</p>
      <p style="margin:0 0 16px;color:#94a3b8;font-size:14px;">Reach out to them at ${escapeHtml(d.customer_email)} to collect it another way.</p>
      ${button(`${getAppUrl()}/rentals/dashboard?tab=totes`, "Open your totes")}`,
    ),
    replyTo: d.customer_email,
  });
}

/** An operator subscribed to MAX Marketing: tell the platform team to start their campaigns. */
export async function emailMaxMarketingUnlock(
  biz: { name: string; slug: string; contact_email: string | null; max_only?: boolean | null; max_link_token?: string | null },
  plan: "monthly" | "annual",
  trial = false
) {
  const { sendTransactionalEmail } = await import("@/lib/email");
  // A MAX Marketing-only client (their own website): $179/month, leads on their private page
  if (biz.max_only && biz.max_link_token) {
    const { MAX_CLIENT_PRICE_LABEL } = await import("@/lib/max-clients");
    const page = `https://storage-network.app/max/${biz.max_link_token}`;
    await sendTransactionalEmail({
      to: "support@storage-network.app",
      replyTo: biz.contact_email ?? undefined,
      subject: `New Leads Only client: ${biz.name} (${MAX_CLIENT_PRICE_LABEL})`,
      html: `<p><strong>${escapeHtml(biz.name)}</strong> just started Leads Only, no booking site (${MAX_CLIENT_PRICE_LABEL}, paid through Stripe). Grokbot picks up their area on its next run.</p>
<p>Their page: <a href="${page}">${page}</a><br>Contact: ${escapeHtml(biz.contact_email ?? "none on file")}</p>`,
    });
    if (biz.contact_email) {
      const { emailShell } = await import("@/lib/email");
      await sendTransactionalEmail({
        to: biz.contact_email,
        replyTo: "support@storage-network.app",
        subject: "You're on: Leads Only",
        html: emailShell(
          "You're on",
          `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Thanks for starting Leads Only. We're looking in your area now. When someone's ready to book, you'll get an email with their name, how to reach them, their move date and what they need. Reach out the same day if you can.</p>
<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Leads Only works with your own website, so it has no booking site or dashboard. If you meant to get those too, that's MAX with Marketing. You can switch on your leads page, and what you just paid counts toward it.</p>
<p style="margin:24px 0;"><a href="${page}" style="display:inline-block;background:#FFC42E;color:#0E1A2B;font-weight:800;padding:12px 20px;border-radius:10px;text-decoration:none;">Your leads page</a></p>
<p style="margin:0;color:#94a3b8;font-size:13px;">Bookmark that page and keep it private. Manage billing from the bottom of it any time.</p>`,
        ),
      });
    }
    return;
  }
  const price = plan === "annual" ? "$2,490 / year" : "$249 / month";
  await sendTransactionalEmail({
    to: "support@storage-network.app",
    replyTo: biz.contact_email ?? undefined,
    subject: `New MAX with Marketing subscriber: ${biz.name} (${trial ? `free first month, then ${price}` : price})`,
    html: `<p><strong>${escapeHtml(biz.name)}</strong> just started MAX with Marketing, <strong>${plan}</strong> (${price}). ${trial ? "First month free (card on file through Stripe); billing starts when it ends." : "Paid through Stripe."} It includes their Storage Network plan: their own monthly plan was cancelled with a prorated credit (a network location keeps its network's plan).</p>
<p>Site: <a href="${storefrontUrl(biz.slug)}">${storefrontUrl(biz.slug)}</a><br>Contact: ${escapeHtml(biz.contact_email ?? "none on file")}</p>
<p>Reply to this email to reach them and kick off their campaigns.</p>`,
  });
}

/** To the business: a customer asked to change their dates, address or length. They answer from the dashboard. */
export async function emailChangeRequested(biz: BizRow, b: BookingRow, c: { what: string; price_cents: number; note: string | null }) {
  if (!biz.contact_email) return;
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const { getAppUrl } = await import("@/lib/url-helper");
  await sendTransactionalEmail({
    to: biz.contact_email,
    replyTo: b.customer_email,
    subject: `Change asked for: ${b.customer_name}`,
    html: emailShell(
      "A customer asked for a change",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;"><strong>${escapeHtml(b.customer_name)}</strong> would like: <strong>${escapeHtml(c.what)}</strong>${c.price_cents ? ` for <strong>${formatCents(c.price_cents)}</strong> more` : ""}. Nothing changes until you say yes.</p>
      ${c.note ? `<p style="margin:0 0 16px;color:#cbd5e1;font-size:15px;">They wrote: "${escapeHtml(c.note)}"</p>` : ""}
      ${button(`${getAppUrl()}/rentals/dashboard?tab=bookings`, "Say yes or no")}
      <p style="margin:0 0 8px;color:#94a3b8;font-size:14px;">Their booking now:</p>
      ${detailsTable(rentalRows(b))}`,
    ),
  });
}

/** To the customer: the business answered their change, or their payment for it landed. */
export async function emailChangeAnswered(
  biz: BizRow & { slug: string },
  /** The booking as it is now */
  b: BookingRow & { access_token: string },
  c: { what: string; price_cents: number; reply: string | null; outcome: "approved" | "due" | "declined" | "paid" },
) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const name = escapeHtml(biz.name);
  const first = escapeHtml(b.customer_name.split(" ")[0]);
  const price = formatCents(c.price_cents);
  const what = `<strong>${escapeHtml(c.what)}</strong>`;
  const [subject, title, line, cta] = {
    approved: ["Your change is set", "Your change is set", `${name} said yes: ${what}.${c.price_cents ? ` We added ${price} to your total.` : ""}`, "View your rental"],
    due: [`Your change is set. ${price} to pay`, "Your change is set", `${name} said yes: ${what}. It adds ${price}, which you can pay from your rental page.`, `Pay ${price}`],
    declined: ["About the change you asked for", "That change won't work this time", `${name} can't do this one: ${what}. Your rental stays as it was.`, "View your rental"],
    paid: [`Receipt: ${price}`, "Payment received", `Thanks. We got your ${price} for this: ${what}.`, "View your rental"],
  }[c.outcome];
  await sendTransactionalEmail({
    to: b.customer_email,
    toName: b.customer_name,
    senderName: biz.name,
    replyTo: biz.contact_email ?? undefined,
    subject: `${subject} — ${biz.name}`,
    html: brandShell(biz, emailShell)(
      title,
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Hi ${first}, ${line}</p>
      ${c.reply ? `<p style="margin:0 0 16px;color:#cbd5e1;font-size:15px;">They wrote: "${escapeHtml(c.reply)}"</p>` : ""}
      ${button(bookingPageUrl(biz.slug, b.access_token, biz.custom_domain), cta)}
      ${detailsTable(rentalRows(b))}
      ${biz.contact_phone ? `<p style="margin:16px 0 0;color:#94a3b8;font-size:14px;">Questions? Call ${escapeHtml(biz.contact_phone)} or reply to this email.</p>` : ""}`,
    ),
  });
}
