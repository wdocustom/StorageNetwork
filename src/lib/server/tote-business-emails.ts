import { escapeHtml } from "@/lib/emails/giftTemplates";
import { formatCents } from "@/lib/tote-business";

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
  delivery_address?: string;
  delivery_date: string;
  pickup_date: string;
  notes?: string | null;
};
export type BizRow = { name: string; slug?: string; contact_email: string | null; contact_phone: string | null };

export async function emailNewBooking(biz: BizRow, b: BookingRow) {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const { getAppUrl } = await import("@/lib/url-helper");
  const rows: [string, string][] = [
    ["Package", `${escapeHtml(b.package_name)} (${b.tote_count} totes)`],
    ["Delivery", fmtDate(b.delivery_date)],
    ["Pickup", fmtDate(b.pickup_date)],
    ["Price", `${formatCents(b.price_cents ?? 0)}${b.paid ? " · paid" : ""}`],
  ];
  const sends = [];
  if (biz.contact_email) {
    sends.push(
      sendTransactionalEmail({
        to: biz.contact_email,
        subject: `${b.paid ? "New paid booking" : "New booking request"}: ${b.customer_name}, ${fmtDate(b.delivery_date)}`,
        html: emailShell(
          "New booking request",
          `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;"><strong>${escapeHtml(b.customer_name)}</strong> requested a rental.</p>
          ${detailsTable([
            ...rows,
            ["Address", escapeHtml(b.delivery_address ?? "")],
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
    sendTransactionalEmail({
      to: b.customer_email,
      toName: b.customer_name,
      senderName: biz.name,
      replyTo: biz.contact_email ?? undefined,
      subject: `We got your tote rental request — ${biz.name}`,
      html: emailShell(
        b.paid ? "Booking paid" : "Request received",
        `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Hi ${escapeHtml(b.customer_name)}, thanks for booking with <strong>${escapeHtml(biz.name)}</strong>. ${b.paid ? "Your payment went through. " : ""}We'll confirm your dates shortly.</p>
        ${detailsTable(rows)}
        ${biz.contact_phone ? `<p style="margin:16px 0 0;color:#94a3b8;font-size:14px;">Questions? Call ${escapeHtml(biz.contact_phone)} or reply to this email.</p>` : ""}`,
      ),
    }),
  );
  await Promise.all(sends);
}

export async function emailCustomerStatus(biz: BizRow, b: BookingRow, status: "confirmed" | "cancelled") {
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const confirmed = status === "confirmed";
  await sendTransactionalEmail({
    to: b.customer_email,
    toName: b.customer_name,
    senderName: biz.name,
    replyTo: biz.contact_email ?? undefined,
    subject: confirmed ? `Your tote rental is confirmed — ${biz.name}` : `Your tote rental was cancelled — ${biz.name}`,
    html: emailShell(
      confirmed ? "You're booked" : "Booking cancelled",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">Hi ${escapeHtml(b.customer_name)}, ${
        confirmed
          ? `<strong>${escapeHtml(biz.name)}</strong> confirmed your rental.`
          : `<strong>${escapeHtml(biz.name)}</strong> cancelled your rental request. Reply to this email if you have questions.`
      }</p>
      ${detailsTable([
        ["Package", `${escapeHtml(b.package_name)} (${b.tote_count} totes)`],
        ["Delivery", fmtDate(b.delivery_date)],
        ["Pickup", fmtDate(b.pickup_date)],
      ])}`,
    ),
  });
}

