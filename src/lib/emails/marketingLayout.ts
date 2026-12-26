import { getAppUrl } from "@/lib/url-helper";
import { siteConfig } from "@/config/site";
import { escapeHtml } from "@/utils/escapeHtml";
import { emailPage } from "./components/masterEmailLayout";
import { EMAIL_FONT, YELLOW, emailButton, paragraph } from "./components/emailParts";

// ═══════════════════════════════════════════════════════════════════════════
// The shell and pieces every marketing email is built from (standards:
// CLAUDE.md, "Marketing emails"). Tables and inline CSS, one 600px column,
// black and yellow, live text for anything that matters.
//
// Text passed to these helpers is HTML: escape customer values first.
// ═══════════════════════════════════════════════════════════════════════════

export { EMAIL_FONT, paragraph };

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

/** The one main button (emailButton), with its own picture: 900×150, in public/email. */
export const ctaButton = (o: { href: string; label: string; image: string }): string => emailButton(o.href, o.label, o.image);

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
  const p = (html: string, last = false) => `<p style="margin:0${last ? "" : " 0 8px"};color:#a3a3a3;font-size:12px;line-height:1.6;">${html}</p>`;
  return emailPage({
    title: escapeHtml(o.headline),
    preheader: escapeHtml(o.preheader),
    kicker: o.kicker && escapeHtml(o.kicker),
    bodyHtml: o.bodyHtml,
    footerHtml: `${p(escapeHtml(o.reason))}
${p(`<a href="${escapeHtml(o.unsubscribe.url)}" style="color:${YELLOW};text-decoration:underline;">${escapeHtml(o.unsubscribe.label)}</a>. ${escapeHtml(o.stillGet)}`)}
${p(mailingLine(" &middot; "), true)}`,
  });
}

/**
 * The same footer for promotional emails on masterEmailLayout: goes last in
 * the body, and the layout moves it into the page footer. Pair it with unsubscribeHeaders(url).
 */
export function promoFooter(o: { reason: string; unsubscribeUrl: string; label?: string; stillGet?: string }): string {
  const p = (html: string) => `<p style="margin:0 0 6px;color:#a3a3a3;font-size:12px;line-height:1.6;text-align:center;">${html}</p>`;
  return `<div data-footer="promo">${p(escapeHtml(o.reason))}${p(
    `<a href="${escapeHtml(o.unsubscribeUrl)}" style="color:${YELLOW};text-decoration:underline;">${escapeHtml(o.label ?? "Unsubscribe from offers")}</a>${o.stillGet ? `. ${escapeHtml(o.stillGet)}` : ""}`,
  )}${p(mailingLine(" &middot; "))}</div>`;
}

/** The same footer for the plain-text version. */
export function marketingTextFooter(o: Pick<MarketingShell, "reason" | "stillGet" | "unsubscribe">): string {
  return `--\n${o.reason}\n${o.unsubscribe.label}: ${o.unsubscribe.url}\n${o.stillGet}\n${["Storage Network", siteConfig.mailingAddress].filter(Boolean).join(", ")}`;
}
