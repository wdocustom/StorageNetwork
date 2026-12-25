// ═══════════════════════════════════════════════════════════════════════════
// Tote rentals for installers — one-time announcement to every installer.
//
// Shows the tote rental dashboard (screenshots in /public/email/
// tote-rentals-addon), the $59/month installer rate, that setup and preview
// are free until they go live, and exactly where to find it:
// installer dashboard → More → Tote rentals.
// ═══════════════════════════════════════════════════════════════════════════

import { sendTransactionalEmail, type SendEmailResult } from "./core";
import { founderFrom, founderSignature } from "./founderSignature";
import { getAppUrl } from "@/lib/url-helper";
import { INSTALLER_TOTE_PRICE_CENTS, TOTE_BUSINESS_PLANS, formatCents } from "@/lib/tote-business";
import { calcInstallerPayoutCents } from "@/lib/realtor-fulfillment-payout";

export const TOTE_RENTALS_ADDON_SUBJECT = "New in your dashboard: run a tote rental business";

export interface ToteRentalsAddonData {
  firstName: string | null;
  toteRentalsUrl: string;
  unsubscribeUrl: string;
  /** Where the screenshots are served from; the live site unless previewing. */
  assetBase?: string;
}

const NAVY = "#0E1A2B";
const PANEL = "#14243A";
const EDGE = "#2A3D5E";
const YELLOW = "#FFC42E";
const MUTED = "#C3CEDD";
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function shot(src: string, alt: string, width: number): string {
  return `<img src="${src}" alt="${esc(alt)}" width="${width}" style="display:block;width:${width}px;max-width:100%;height:auto;margin:0 auto;border:0;outline:none;" />`;
}

function feature(img: string, title: string, body: string): string {
  return `
  <tr><td style="padding:36px 0 0;">
    ${img}
    <p style="margin:18px 0 0;text-align:center;color:#ffffff;font-size:20px;font-weight:800;line-height:1.3;">${title}</p>
    <p style="margin:6px auto 0;max-width:420px;text-align:center;color:${MUTED};font-size:16px;line-height:1.55;">${body}</p>
  </td></tr>`;
}

function button(href: string, label: string): string {
  return `<a href="${href}" style="display:inline-block;background:${YELLOW};color:${NAVY};padding:16px 34px;border-radius:12px;text-decoration:none;font-weight:800;font-size:17px;">${label}</a>`;
}

export function toteRentalsAddonEmailHtml(data: ToteRentalsAddonData): string {
  const base = data.assetBase ?? getAppUrl();
  const img = (name: string) => `${base}/email/tote-rentals-addon/${name}`;
  const rate = formatCents(INSTALLER_TOTE_PRICE_CENTS).replace(/\.00$/, "");
  const regular = Object.values(TOTE_BUSINESS_PLANS)
    .map((p) => p.priceCents)
    .sort((a, b) => a - b)
    .map((c) => formatCents(c).replace(/\.00$/, ""));
  const giftPay = formatCents(calcInstallerPayoutCents(10)).replace(/\.00$/, "");
  const hi = data.firstName?.trim() ? `${esc(data.firstName.trim())}, your` : "Your";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <style>:root { color-scheme: light dark; supported-color-schemes: light dark; }</style>
  <title>Tote rentals for installers</title>
</head>
<body bgcolor="${NAVY}" style="margin:0;padding:0;background-color:${NAVY};font-family:${FONT};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">Rent moving totes to the homeowners you already build for. Set it up and preview it free.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${NAVY}" style="background-color:${NAVY};"><tr><td align="center" style="padding:36px 18px 40px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">

    <tr><td align="center">
      <img src="${base}/landing_page_logo.png" alt="Storage Network" width="96" style="display:block;width:96px;height:auto;border:0;" />
    </td></tr>

    <tr><td style="padding:28px 0 0;text-align:center;">
      <p style="margin:0;color:${YELLOW};font-size:16px;font-weight:800;">New for installers</p>
      <h1 style="margin:8px 0 0;color:#ffffff;font-size:34px;line-height:1.12;font-weight:800;letter-spacing:-0.5px;">Your customers are moving. Rent them the totes.</h1>
      <p style="margin:16px auto 0;max-width:460px;color:${MUTED};font-size:17px;line-height:1.55;">${hi} installer dashboard now runs a tote rental business: booking site, card payments, delivery calendar and realtor gift jobs.</p>
    </td></tr>

    <tr><td style="padding:30px 0 0;">${shot(img("dashboard.png"), "The tote rental dashboard: booking site, bookings, totes, pricing and settings", 320)}</td></tr>

    <tr><td style="padding:30px 0 0;text-align:center;">${button(data.toteRentalsUrl, "Open tote rentals")}</td></tr>

    ${feature(shot(img("bookings.png"), "Bookings with drop-offs, pickups and money booked", 320), "Bookings come to you", "Customers book and pay online. Every drop-off and pickup lands on your calendar.")}
    ${feature(shot(img("pricing.png"), "Tote rental packages and prices", 320), "Your packages, your prices", "Starter packages are already set up. Change anything.")}
    ${feature(shot(img("flyer.png"), "A printable flyer with a booking QR code", 280), "Marketing that prints itself", "A flyer with your booking QR code, plus labels for every tote.")}

    <tr><td style="padding:40px 0 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PANEL};border:1px solid ${EDGE};border-radius:16px;">
        <tr><td style="padding:26px 24px;text-align:center;">
          <p style="margin:0;color:#ffffff;font-size:20px;font-weight:800;">Realtor gift jobs, too</p>
          <p style="margin:8px 0 0;color:${MUTED};font-size:16px;line-height:1.55;">Once you're live, realtor closing-gift deliveries in your area come to you. A 10-tote gift pays about ${giftPay}.</p>
        </td></tr>
      </table>
    </td></tr>

    <tr><td style="padding:40px 0 0;text-align:center;">
      <p style="margin:0;color:${YELLOW};font-size:64px;line-height:1;font-weight:800;letter-spacing:-1px;">${rate}<span style="color:${MUTED};font-size:20px;font-weight:600;letter-spacing:0;">/month</span></p>
      <p style="margin:10px 0 0;color:#ffffff;font-size:18px;font-weight:700;">Installer rate. Regular price is ${regular.join(" or ")}.</p>
      <p style="margin:8px 0 0;color:${MUTED};font-size:16px;line-height:1.55;">Set it up and preview it free. You only pay when you go live. Cancel anytime.</p>
    </td></tr>

    <tr><td style="padding:40px 0 0;text-align:center;">
      <p style="margin:0;color:#ffffff;font-size:22px;font-weight:800;">Where to find it</p>
      <p style="margin:8px 0 18px;color:${MUTED};font-size:16px;line-height:1.55;">In your installer dashboard, tap <strong style="color:#ffffff;">More</strong>, then <strong style="color:#ffffff;">Tote rentals</strong>.</p>
      ${shot(img("more-tab.png"), "The installer dashboard tab bar, with More on the right", 340)}
    </td></tr>

    <tr><td style="padding:34px 0 0;text-align:center;">${button(data.toteRentalsUrl, "Open tote rentals")}</td></tr>

    <tr><td style="padding:36px 0 0;">${founderSignature(MUTED)}</td></tr>

    <tr><td style="padding:20px 0 0;text-align:center;border-top:0;">
      <p style="margin:0;color:#5E6E85;font-size:12px;line-height:1.6;">
        Sent by <a href="${getAppUrl()}" style="color:#8FA0B8;text-decoration:none;font-weight:600;">Storage Network</a> to installers on the network.<br>
        <a href="${data.unsubscribeUrl}" style="color:#8FA0B8;text-decoration:underline;">Unsubscribe from these emails</a>
      </p>
    </td></tr>

  </table>
  </td></tr></table>
</body>
</html>`;
}

export async function sendToteRentalsAddonAnnouncementEmail(email: string, data: ToteRentalsAddonData): Promise<SendEmailResult> {
  return sendTransactionalEmail({ to: email, subject: TOTE_RENTALS_ADDON_SUBJECT, html: toteRentalsAddonEmailHtml(data), ...founderFrom() });
}
