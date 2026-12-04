// ═══════════════════════════════════════════════════════════════════════════
// Installer network tour — two emails after onboarding (days 10 and 14).
//
// Replaces the nine one-off launch announcements (Mar–Nov 2026: open
// shelving + organizers, overhead storage, jig plans + material pricing,
// referral bounty, customer tote inventory, reviews, AI design chat,
// AI Asset Forge, feedback call) that kept dripping on every new installer
// one a day. Same features, written as what the platform does, not as news.
// The third and last email is tote rentals (toteRentalsAddonTemplate.ts).
// ═══════════════════════════════════════════════════════════════════════════

import { sendTransactionalEmail, type SendEmailResult } from "./core";
import { getAppUrl } from "@/lib/url-helper";
import { LADDER_JIG_PRICE } from "@/lib/ladder-jig";

export interface InstallerTourData {
  firstName: string | null;
  unsubscribeUrl: string;
}

const NAVY = "#0E1A2B";
const PANEL = "#14243A";
const EDGE = "#2A3D5E";
const YELLOW = "#FFC42E";
const MUTED = "#C3CEDD";
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const hello = (name: string | null) => (name?.trim() ? `Hi ${esc(name.trim())},` : "Hi there,");

interface Item {
  title: string;
  body: string;
  link: { href: string; label: string };
}

function item(i: Item): string {
  return `
  <tr><td style="padding:0 0 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PANEL};border:1px solid ${EDGE};border-radius:14px;">
      <tr><td style="padding:20px 22px;">
        <p style="margin:0;color:#ffffff;font-size:18px;font-weight:800;line-height:1.3;">${i.title}</p>
        <p style="margin:6px 0 0;color:${MUTED};font-size:15px;line-height:1.55;">${i.body}</p>
        <p style="margin:10px 0 0;font-size:15px;font-weight:700;"><a href="${i.link.href}" style="color:${YELLOW};text-decoration:underline;">${i.link.label}</a></p>
      </td></tr>
    </table>
  </td></tr>`;
}

function layout(opts: { title: string; preheader: string; kicker: string; headline: string; lede: string; items: Item[]; cta: { href: string; label: string }; after?: string; unsubscribeUrl: string; firstName: string | null }): string {
  const base = getAppUrl();
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <style>:root { color-scheme: light dark; supported-color-schemes: light dark; }</style>
  <title>${opts.title}</title>
</head>
<body bgcolor="${NAVY}" style="margin:0;padding:0;background-color:${NAVY};font-family:${FONT};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${opts.preheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${NAVY}" style="background-color:${NAVY};"><tr><td align="center" style="padding:36px 18px 40px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
    <tr><td align="center">
      <img src="${base}/landing_page_logo.png" alt="Storage Network" width="88" style="display:block;width:88px;height:auto;border:0;" />
    </td></tr>
    <tr><td style="padding:26px 0 0;">
      <p style="margin:0;color:${YELLOW};font-size:15px;font-weight:800;">${opts.kicker}</p>
      <h1 style="margin:8px 0 0;color:#ffffff;font-size:30px;line-height:1.15;font-weight:800;letter-spacing:-0.4px;">${opts.headline}</h1>
      <p style="margin:14px 0 24px;color:${MUTED};font-size:16px;line-height:1.55;">${hello(opts.firstName)} ${opts.lede}</p>
    </td></tr>
    ${opts.items.map(item).join("")}
    <tr><td style="padding:18px 0 0;text-align:center;">
      <a href="${opts.cta.href}" style="display:inline-block;background:${YELLOW};color:${NAVY};padding:15px 32px;border-radius:12px;text-decoration:none;font-weight:800;font-size:16px;">${opts.cta.label}</a>
    </td></tr>
    ${opts.after ?? ""}
    <tr><td style="padding:40px 0 0;text-align:center;">
      <p style="margin:0;color:#5E6E85;font-size:12px;line-height:1.6;">
        Sent by <a href="${base}" style="color:#8FA0B8;text-decoration:none;font-weight:600;">Storage Network</a> to installers on the network.<br>
        <a href="${opts.unsubscribeUrl}" style="color:#8FA0B8;text-decoration:underline;">Unsubscribe from these emails</a>
      </p>
    </td></tr>
  </table>
  </td></tr></table>
</body>
</html>`;
}

// ── Day 10: sell more on every job ─────────────────────────────────────────

export const TOUR_SELL_MORE_SUBJECT = "4 ways to make every job bigger";

export function tourSellMoreHtml(data: InstallerTourData): string {
  const base = getAppUrl();
  const jig = `$${LADDER_JIG_PRICE / 100}`;
  return layout({
    title: "Make every job bigger",
    preheader: "Overhead storage, shelving add-ons, your real material costs and a jig that speeds up builds.",
    kicker: "Getting the most from the network",
    headline: "Make every job bigger.",
    lede: "These are already in your account. Each one adds to the ticket or takes time off the build.",
    items: [
      {
        title: "Sell the ceiling too",
        body: "Customers can add overhead ceiling storage next to their wall build in your 3D designer. It's priced automatically and lands on the same cut list and install visit.",
        link: { href: `${base}/dashboard/marketing`, label: "Open your branded link" },
      },
      {
        title: "Shelving and organizer add-ons",
        body: "Open shelving units, plywood shelves, doors and paint options sit in the same designer. Turn off anything you don't offer in your settings.",
        link: { href: `${base}/dashboard/profile`, label: "Choose what you offer" },
      },
      {
        title: "Price with your real material costs",
        body: "Enter what you actually pay for lumber and totes under Profile, Material Pricing. Every job ticket then shows your true profit.",
        link: { href: `${base}/dashboard/profile`, label: "Set your material prices" },
      },
      {
        title: `A ladder jig plan for ${jig}`,
        body: "Build identical, square ladders every time, so anyone on your crew can do it. Cut list, hardware list and photos included. It's in Guides, with tutorial videos for the platform.",
        link: { href: `${base}/dashboard/guides`, label: "Open Guides" },
      },
    ],
    cta: { href: `${base}/dashboard`, label: "Open my dashboard" },
    unsubscribeUrl: data.unsubscribeUrl,
    firstName: data.firstName,
  });
}

// ── Day 14: keep customers coming back ─────────────────────────────────────

export const TOUR_COME_BACK_SUBJECT = "Keep customers coming back (and get paid on leads you can't take)";

export function tourComeBackHtml(data: InstallerTourData): string {
  const base = getAppUrl();
  return layout({
    title: "Keep customers coming back",
    preheader: "Tote inventory QR codes, verified reviews, an AI design assistant, marketing images and referral pay.",
    kicker: "Getting the most from the network",
    headline: "Keep customers coming back.",
    lede: "The job doesn't end at the install. These keep your name in front of customers and bring in work you'd otherwise miss.",
    items: [
      {
        title: "Racks that remember what's in every tote",
        body: "On a finished job, tap Create Inventory QR and stick the labels on the racks. Customers snap a photo of a tote and AI lists what's inside, with your link a scan away.",
        link: { href: `${base}/dashboard/leads`, label: "Open a finished job" },
      },
      {
        title: "Verified reviews",
        body: "Ask past customers for a review from their job. Verified reviews show on your page and help you win the next quote.",
        link: { href: `${base}/dashboard/leads`, label: "Request reviews" },
      },
      {
        title: "An AI assistant on your link",
        body: "Customers who land on your branded link get help designing their system before they book, so they show up ready to buy.",
        link: { href: `${base}/dashboard/marketing`, label: "See your branded link" },
      },
      {
        title: "Marketing photos in seconds",
        body: "The AI Asset Forge makes ad-ready images of garages and racks for Facebook, Marketplace and flyers. You earn credits as you complete jobs.",
        link: { href: `${base}/dashboard/marketing`, label: "Open Marketing" },
      },
      {
        title: "Get paid on leads outside your area",
        body: "When someone uses your link from outside your service area, we route them to a local installer and you get a referral cut.",
        link: { href: `${base}/dashboard/referrals`, label: "Open Referrals" },
      },
    ],
    cta: { href: `${base}/dashboard`, label: "Open my dashboard" },
    after: `
    <tr><td style="padding:28px 0 0;text-align:center;">
      <p style="margin:0;color:${MUTED};font-size:15px;line-height:1.55;">Want a walkthrough? <a href="${base}/demo" style="color:${YELLOW};font-weight:700;">Book a 15-minute call</a>, or just reply to this email.</p>
    </td></tr>`,
    unsubscribeUrl: data.unsubscribeUrl,
    firstName: data.firstName,
  });
}

export async function sendInstallerTourEmail(step: 1 | 2, email: string, data: InstallerTourData): Promise<SendEmailResult> {
  return step === 1
    ? sendTransactionalEmail({ to: email, subject: TOUR_SELL_MORE_SUBJECT, html: tourSellMoreHtml(data) })
    : sendTransactionalEmail({ to: email, subject: TOUR_COME_BACK_SUBJECT, html: tourComeBackHtml(data) });
}
