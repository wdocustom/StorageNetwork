import { getAppUrl } from "@/lib/url-helper";
import { siteConfig } from "@/config/site";
import { escapeHtml } from "@/utils/escapeHtml";

// ═══════════════════════════════════════════════════════════════════════════
// The shell and pieces every marketing email is built from (standards:
// CLAUDE.md, "Marketing emails"). Tables and inline CSS, one 600px column,
// black and yellow, live text for anything that matters.
//
// Text passed to these helpers is HTML: escape customer values first.
// ═══════════════════════════════════════════════════════════════════════════

export const EMAIL_FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const YELLOW = "#facc15";

/**
 * What an unsubscribe link's id belongs to, when it isn't a campaign send:
 * a rack quote, a plan purchase, a waitlist signup, a partner's referral or a
 * homeowner's invitation to a builder, or a lead pack asked for on /rentals
 * (optOutBySendId looks the email up from it).
 */
export type UnsubscribeSource = "lead" | "purchase" | "waitlist" | "partner" | "invite" | "pack";

export function marketingUnsubscribeUrl(id: string, source?: UnsubscribeSource): string {
  return `${getAppUrl()}/api/unsubscribe-marketing?token=${id}${source ? `&from=${source}` : ""}`;
}

/** One-click unsubscribe (RFC 8058): the endpoint takes the POST directly. */
export function unsubscribeHeaders(url: string): Record<string, string> {
  return { "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
}

export const marketingHeaders = (sendId: string) => unsubscribeHeaders(marketingUnsubscribeUrl(sendId));

/** "Storage Network · <mailing address>", or just the name while no address is set. */
export const mailingLine = (separator: string) => ["Storage Network", escapeHtml(siteConfig.mailingAddress)].filter(Boolean).join(separator);

export const paragraph = (html: string) =>
  `<p style="margin:0 0 18px;color:#e5e5e5;font-size:16px;line-height:1.65;">${html}</p>`;

/**
 * The CTA is an image: Gmail's dark mode turns dark text on a yellow button
 * white, and only images are left alone. With images blocked, the yellow cell
 * and black alt text still read as the button. Image: 900×150, in public/email.
 */
export function ctaButton(o: { href: string; label: string; image: string }): string {
  return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:450px;margin:0 auto;"><tr>
<td align="center" bgcolor="${YELLOW}" style="background-color:${YELLOW};border-radius:12px;">
<a href="${escapeHtml(o.href)}" target="_blank" style="display:block;text-decoration:none;"><img src="${getAppUrl()}${o.image}" alt="${escapeHtml(o.label)}" width="450" style="display:block;width:100%;max-width:450px;height:auto;border:0;border-radius:12px;font-family:${EMAIL_FONT};font-size:18px;font-weight:800;line-height:56px;color:#000000;text-align:center;"></a>
</td></tr></table>`;
}

/** A full-width picture or infographic. No URL, no slot. */
export function imageSlot(o: { url: string | null | undefined; alt: string; background?: string; href?: string }): string {
  if (!o.url) return "";
  const bg = o.background ?? "#171717";
  const img = `<img src="${escapeHtml(o.url)}" alt="${escapeHtml(o.alt)}" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:14px;background-color:${bg};color:#ffffff;font-family:${EMAIL_FONT};font-size:14px;line-height:1.5;text-align:center;">`;
  return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;"><tr><td bgcolor="${bg}" style="background-color:${bg};border-radius:14px;">${
    o.href ? `<a href="${escapeHtml(o.href)}" target="_blank" style="text-decoration:none;color:#ffffff;">${img}</a>` : img
  }</td></tr></table>`;
}

export function checkList(items: readonly string[]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${items
    .map(
      (t) =>
        `<tr><td width="26" valign="top" style="padding:6px 0;color:${YELLOW};font-size:16px;font-weight:800;line-height:1.5;">&#10003;</td><td style="padding:6px 0;color:#e5e5e5;font-size:15px;line-height:1.5;">${t}</td></tr>`,
    )
    .join("")}</table>`;
}

export interface MarketingShell {
  /** Inbox preview text (plain) */
  preheader: string;
  /** Small line over the headline */
  kicker?: string;
  headline: string;
  bodyHtml: string;
  /** Why they're getting this (plain) */
  reason: string;
  /** What unsubscribing leaves alone (plain) */
  stillGet: string;
  unsubscribe: { url: string; label: string };
}

/** Plan buyers' unsubscribe link, by send. */
export const offersUnsubscribe = (sendId: string) => ({ url: marketingUnsubscribeUrl(sendId), label: "Unsubscribe from offers" });

export function marketingShell(o: MarketingShell): string {
  const base = getAppUrl();
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<style>:root{color-scheme:light dark;supported-color-schemes:light dark;}</style>
<title>${escapeHtml(o.headline)}</title>
</head>
<body bgcolor="#000000" style="margin:0;padding:0;background-color:#000000;font-family:${EMAIL_FONT};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#000000;font-size:1px;line-height:1px;">${escapeHtml(o.preheader)}${"&#8199;&#847;".repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000" style="background-color:#000000;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;font-family:${EMAIL_FONT};">
<tr><td align="center" style="padding:32px 20px 24px;"><a href="${base}" target="_blank" style="text-decoration:none;"><img src="${base}/landing_page_logo.png" alt="Storage Network" width="130" style="display:block;width:130px;height:auto;border:0;color:${YELLOW};font-size:18px;font-weight:800;"></a></td></tr>
<tr><td align="center" style="padding:0 20px 28px;">
${o.kicker ? `<p style="margin:0 0 10px;color:${YELLOW};font-size:13px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">${escapeHtml(o.kicker)}</p>` : ""}
<h1 style="margin:0;color:#ffffff;font-size:32px;font-weight:800;line-height:1.15;letter-spacing:-0.5px;">${escapeHtml(o.headline)}</h1>
</td></tr>
<tr><td style="padding:0 20px 12px;">${o.bodyHtml}</td></tr>
<tr><td align="center" style="padding:24px 20px 40px;border-top:1px solid #262626;">
<p style="margin:0 0 8px;color:#a3a3a3;font-size:12px;line-height:1.6;">${escapeHtml(o.reason)}</p>
<p style="margin:0 0 8px;color:#a3a3a3;font-size:12px;line-height:1.6;"><a href="${escapeHtml(o.unsubscribe.url)}" style="color:${YELLOW};text-decoration:underline;">${escapeHtml(o.unsubscribe.label)}</a>. ${escapeHtml(o.stillGet)}</p>
<p style="margin:0;color:#a3a3a3;font-size:12px;line-height:1.6;">${mailingLine(" &middot; ")}</p>
</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}

/**
 * The same footer for promotional emails on masterEmailLayout: goes last in
 * the body. Pair it with unsubscribeHeaders(url).
 */
export function promoFooter(o: { reason: string; unsubscribeUrl: string; label?: string; stillGet?: string }): string {
  const p = (html: string) => `<p style="margin:0 0 6px;color:#a3a3a3;font-size:12px;line-height:1.6;text-align:center;">${html}</p>`;
  return `<div style="margin:28px 0 20px;">${p(escapeHtml(o.reason))}${p(
    `<a href="${escapeHtml(o.unsubscribeUrl)}" style="color:${YELLOW};text-decoration:underline;">${escapeHtml(o.label ?? "Unsubscribe from offers")}</a>${o.stillGet ? `. ${escapeHtml(o.stillGet)}` : ""}`,
  )}${p(mailingLine(" &middot; "))}</div>`;
}

/** The same footer for the plain-text version. */
export function marketingTextFooter(o: Pick<MarketingShell, "reason" | "stillGet" | "unsubscribe">): string {
  return `--\n${o.reason}\n${o.unsubscribe.label}: ${o.unsubscribe.url}\n${o.stillGet}\n${["Storage Network", siteConfig.mailingAddress].filter(Boolean).join(", ")}`;
}
