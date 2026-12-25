import { sendTransactionalEmail, type SendEmailResult } from "./core";
import { ctaButton, checkList, imageSlot, marketingHeaders, marketingShell, marketingTextFooter, offersUnsubscribe, paragraph } from "./marketingLayout";
import { getAppUrl } from "@/lib/url-helper";
import { CONTACT_EMAIL, miniOwnerOffer } from "@/lib/plan-library";
import { TOTE_PLAN_MINI, formatPlanPrice } from "@/lib/tote-plans";
import { escapeHtml } from "@/utils/escapeHtml";

// ═══════════════════════════════════════════════════════════════════════════
// DIY upsell: Mini Tote Rack Plans at the owner price, to people who bought
// and opened the 27-gallon tote rack plans. Who gets it and when:
// src/lib/server/mini-upsell.ts. Copy rules: psychology.md, segment 1.
// ═══════════════════════════════════════════════════════════════════════════

/** Subject and preview text options; the first is the one that sends. */
export const MINI_UPSELL_SUBJECTS = [
  { subject: "A smaller rack for the small stuff", preheader: "You own the big tote plans, so the Mini plans are $OWNER instead of $REGULAR." },
  { subject: "Your $OWNER price on the Mini rack plans", preheader: "Same way of building, sized for shoebox totes. One payment, yours for life." },
  { subject: "Where do the screws and craft supplies go?", preheader: "A Mini rack gives the little things a spot too. $OWNER for tote plan owners." },
] as const;

/** The picture under the intro (1200px wide, shown at 560). Null leaves it out. */
const PICTURE = {
  path: "/email/mini-upsell/big-stuff-small-stuff.jpg" as string | null,
  alt: "Big stuff: a full-size rack of 27-gallon totes. Small stuff: a Mini rack of 16 small totes, about half the size.",
};

const CTA = { label: "Design my Mini rack", image: "/email/mini-upsell/cta-design-mini-rack.png" };

export interface MiniUpsellData {
  customerName: string | null;
  /** What they bought, e.g. "4×4 Tote Organizer" */
  designName: string | null;
  /** Their tote plan link's token: it earns the owner price */
  accessToken: string;
  /** plan_buyer_campaigns.id */
  sendId: string;
  /** First name it's signed with (MARKETING_SENDER_NAME) */
  senderName: string;
  /** A published review to quote, or null for none */
  quote: string | null;
}

export function miniUpsellUrl(accessToken: string): string {
  return `${getAppUrl()}${miniOwnerOffer(accessToken).href}&utm_source=mini_upsell_email&utm_medium=email&utm_campaign=upsell_mini`;
}

export function buildMiniUpsellEmail(d: MiniUpsellData, variant = 0): { subject: string; html: string; text: string } {
  const owner = formatPlanPrice(TOTE_PLAN_MINI.ownerPrice);
  const regular = formatPlanPrice(TOTE_PLAN_MINI.price);
  const fill = (s: string) => s.replace("$OWNER", () => owner).replace("$REGULAR", () => regular);
  const pick = MINI_UPSELL_SUBJECTS[variant] ?? MINI_UPSELL_SUBJECTS[0];

  const first = d.customerName?.trim().split(/\s+/)[0] || "there";
  const url = miniUpsellUrl(d.accessToken);
  const bought = d.designName ? `the plans for your ${d.designName}` : "our tote rack plans";
  const base = getAppUrl();

  const copy = {
    intro: `${d.senderName} here, from Storage Network. You picked up ${bought}, so I wanted to show you the smaller version.`,
    what: "The Mini rack works the same way, just shrunk down. It holds 6.5 quart totes, the size for screws, craft supplies, kids' toys and everything else that sinks to the bottom of a big tote.",
    price: `You already own the tote rack plans, so you pay ${owner} instead of ${regular}. One payment, no subscription.`,
    under: `Designing is free, and your ${owner} price is already on this link.`,
    rush: "Haven't built the first one yet? No rush. The plans are yours for life.",
    out: "And if you don't need one, just ignore this. Questions? Hit reply.",
  };
  const footer = {
    reason: "You're getting this because you bought build plans at storage-network.app.",
    stillGet: "You'll still get your plan links and receipts.",
    unsubscribe: offersUnsubscribe(d.sendId),
  };

  const quote = d.quote
    ? `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;"><tr><td style="border-left:3px solid #facc15;padding:2px 0 2px 16px;">
<p style="margin:0 0 6px;color:#ffffff;font-size:17px;line-height:1.5;">&ldquo;${escapeHtml(d.quote)}&rdquo;</p>
<p style="margin:0;color:#a3a3a3;font-size:13px;line-height:1.5;">Verified buyer, 5 stars, about our full-size tote rack plans</p>
</td></tr></table>`
    : "";

  const bodyHtml = `
${paragraph(`Hi ${escapeHtml(first)},`)}
${paragraph(escapeHtml(copy.intro))}
${paragraph(escapeHtml(copy.what))}
${imageSlot({ url: PICTURE.path && `${base}${PICTURE.path}`, alt: PICTURE.alt, href: url })}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;"><tr><td bgcolor="#141414" style="background-color:#141414;border:1px solid #2e2e2e;border-radius:14px;padding:24px 20px;">
<p style="margin:0 0 4px;color:#ffffff;font-size:18px;font-weight:800;line-height:1.3;">${escapeHtml(TOTE_PLAN_MINI.name)}</p>
<p style="margin:0 0 8px;color:#facc15;font-size:40px;font-weight:800;line-height:1.1;">${owner} <span style="color:#a3a3a3;font-size:18px;font-weight:600;text-decoration:line-through;">${regular}</span></p>
<p style="margin:0 0 14px;color:#e5e5e5;font-size:15px;line-height:1.55;">${escapeHtml(copy.price)}</p>
${checkList(TOTE_PLAN_MINI.includes.map(escapeHtml))}
<div style="height:20px;line-height:20px;font-size:20px;">&nbsp;</div>
${ctaButton({ href: url, ...CTA })}
<p style="margin:12px 0 0;color:#a3a3a3;font-size:13px;line-height:1.5;text-align:center;">${escapeHtml(copy.under)}</p>
</td></tr></table>
${quote}
${paragraph(escapeHtml(copy.rush))}
${paragraph(escapeHtml(copy.out))}
${paragraph(escapeHtml(d.senderName))}`;

  const text = [
    `Hi ${first},`,
    copy.intro,
    copy.what,
    `${TOTE_PLAN_MINI.name}: ${owner} (regularly ${regular})\n${copy.price}`,
    TOTE_PLAN_MINI.includes.map((i) => `- ${i}`).join("\n"),
    `${CTA.label}: ${url}\n${copy.under}`,
    ...(d.quote ? [`"${d.quote}"\nVerified buyer, 5 stars, about our full-size tote rack plans`] : []),
    copy.rush,
    copy.out,
    d.senderName,
    marketingTextFooter(footer),
  ].join("\n\n");

  return {
    subject: fill(pick.subject),
    html: marketingShell({
      preheader: fill(pick.preheader),
      kicker: `Tote plan owner price: ${owner}`,
      headline: "Now build one for the small stuff.",
      bodyHtml,
      ...footer,
    }),
    text,
  };
}

export async function sendMiniUpsellEmail(to: string, d: MiniUpsellData): Promise<SendEmailResult> {
  return sendTransactionalEmail({
    to,
    ...buildMiniUpsellEmail(d),
    senderName: `${d.senderName} at Storage Network`,
    replyTo: CONTACT_EMAIL,
    headers: marketingHeaders(d.sendId),
  });
}
