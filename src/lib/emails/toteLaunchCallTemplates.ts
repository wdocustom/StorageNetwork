// ═══════════════════════════════════════════════════════════════════════════
// Tote rental launch call: confirmation to the business owner and a heads-up
// to the platform owner, who sends the Google Meet invite.
// ═══════════════════════════════════════════════════════════════════════════

import { sendTransactionalEmail } from "./core";
import { masterEmailLayout } from "./components/masterEmailLayout";
import { escapeHtml } from "./giftTemplates";
import { OWNER_EMAIL } from "@/lib/demo-constants";

export interface LaunchCallEmailData {
  name: string;
  email: string;
  phone: string | null;
  businessName: string;
  businessCity: string | null;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM, Central Time
  notes: string | null;
  calendarLink: string;
  adminUrl: string;
}

export function formatCallDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
}

export function formatCallTime(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"} CT`;
}

const row = (k: string, v: string) =>
  `<tr style="border-top:1px solid #1e293b;"><td style="padding:10px 0;color:#94a3b8;font-size:14px;">${k}</td><td style="padding:10px 0;text-align:right;color:#e2e8f0;font-size:14px;">${v}</td></tr>`;

const button = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:#FFC42E;color:#0E1A2B;padding:14px 28px;border-radius:10px;text-decoration:none;font-weight:800;font-size:15px;">${label}</a>`;

export async function sendLaunchCallConfirmation(d: LaunchCallEmailData) {
  const first = escapeHtml(d.name.split(" ")[0] || d.name);
  const when = `${formatCallDate(d.date)} at ${formatCallTime(d.time)}`;
  const body = `
    <p style="margin:0 0 8px;color:#ffffff;font-size:16px;">Hi ${first},</p>
    <p style="margin:0 0 24px;color:#cbd5e1;font-size:15px;line-height:1.6;">Your launch call is booked. We'll go through your dashboard together and get ${escapeHtml(d.businessName)} ready to take bookings.</p>
    <table style="width:100%;border-collapse:collapse;margin:0 0 24px;">
      ${row("When", when)}
      ${row("Length", "About 15 minutes")}
      ${row("Where", "Google Meet")}
    </table>
    <p style="margin:0 0 24px;color:#cbd5e1;font-size:15px;line-height:1.6;">You'll get the Google Meet link by email before the call. Have your dashboard open if you can.</p>
    <div style="text-align:center;margin:0 0 24px;">${button(d.calendarLink, "Add to Google Calendar")}</div>
    <p style="margin:0;color:#94a3b8;font-size:13px;text-align:center;">Need a different time? Reply to this email.</p>`;
  return sendTransactionalEmail({
    to: d.email,
    toName: d.name,
    subject: `Launch call booked: ${when}`,
    html: masterEmailLayout("Launch call booked", body),
  });
}

export async function sendLaunchCallOwnerNotice(d: LaunchCallEmailData) {
  const when = `${formatCallDate(d.date)} at ${formatCallTime(d.time)}`;
  const body = `
    <p style="margin:0 0 20px;color:#ffffff;font-size:18px;font-weight:800;">New tote rental launch call</p>
    <table style="width:100%;border-collapse:collapse;margin:0 0 20px;">
      ${row("Business", `${escapeHtml(d.businessName)}${d.businessCity ? `, ${escapeHtml(d.businessCity)}` : ""}`)}
      ${row("Owner", escapeHtml(d.name))}
      ${row("Email", `<a href="mailto:${escapeHtml(d.email)}" style="color:#FFC42E;">${escapeHtml(d.email)}</a>`)}
      ${d.phone ? row("Phone", `<a href="tel:${escapeHtml(d.phone)}" style="color:#FFC42E;">${escapeHtml(d.phone)}</a>`) : ""}
      ${row("When", when)}
    </table>
    ${d.notes ? `<p style="margin:0 0 20px;color:#cbd5e1;font-size:14px;line-height:1.6;"><b style="color:#fff;">They want help with:</b><br>${escapeHtml(d.notes).replace(/\n/g, "<br>")}</p>` : ""}
    <p style="margin:0 0 20px;color:#cbd5e1;font-size:14px;line-height:1.6;">Send them the Google Meet invite: open the calendar link, it has them as a guest, and add Google Meet video conferencing before you save.</p>
    <div style="text-align:center;margin:0 0 16px;">${button(d.calendarLink, "Create the Meet invite")}</div>
    <p style="margin:0;text-align:center;font-size:13px;"><a href="${d.adminUrl}" style="color:#94a3b8;">See their business in admin</a></p>`;
  return sendTransactionalEmail({
    to: OWNER_EMAIL,
    toName: "Storage Network",
    subject: `Tote launch call: ${d.businessName}, ${when}`,
    html: masterEmailLayout("New launch call", body),
  });
}
