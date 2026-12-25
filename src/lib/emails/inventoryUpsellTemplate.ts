import { sendTransactionalEmail, type SendEmailResult } from "./core";
import { ctaButton, checkList, imageSlot, marketingHeaders, marketingShell, marketingTextFooter, offersUnsubscribe, paragraph } from "./marketingLayout";
import { getAppUrl } from "@/lib/url-helper";
import { CONTACT_EMAIL } from "@/lib/plan-library";
import { DIY_INVENTORY, diyInventoryHref } from "@/lib/diy-inventory";
import { formatPlanPrice } from "@/lib/tote-plans";
import { escapeHtml } from "@/utils/escapeHtml";

// ═══════════════════════════════════════════════════════════════════════════
// DIY upsell: Smart Inventory, to tote plan buyers whose rack is likely up.
// Who gets it and when: src/lib/server/inventory-upsell.ts. Copy rules:
// psychology.md, segment 1.
// ═══════════════════════════════════════════════════════════════════════════

/** Subject and preview text options; the first is the one that sends. */
export const INVENTORY_UPSELL_SUBJECTS = [
  { subject: "Which tote is the camping stove in?", preheader: "Search your whole rack from your phone. $PRICE once, for every rack you build." },
  { subject: "A list for every tote on your rack", preheader: "Snap a photo of what's inside, then find it later by searching. $PRICE, one time." },
  { subject: "From the front, they all look the same", preheader: "Here's a way to know what's in each tote without pulling it down." },
] as const;

/** The picture under the intro (1200px wide, shown at 560). Null leaves it out. */
const PICTURE = {
  path: "/email/inventory-upsell/rack-search.png" as string | null,
  alt: "A search for camping, with one tote on the rack lit up in yellow: tote 2-1, garage rack.",
};

const CTA = { label: "Organize my totes", image: "/email/inventory-upsell/cta-organize-my-totes.png" };

const INCLUDES = [
  "Search every tote from your phone",
  "Snap a photo to list what's inside, or type it in",
  "Print a QR label, so anyone at home can look things up",
  "Add every rack you build, at no extra cost",
];

export interface InventoryUpsellData {
  customerName: string | null;
  /** What they bought, e.g. "4×4 Tote Organizer" */
  designName: string | null;
  /** Their tote plan link's token: it opens their inventory page */
  accessToken: string;
  /** plan_buyer_campaigns.id */
  sendId: string;
  /** First name it's signed with (MARKETING_SENDER_NAME) */
  senderName: string;
}

export function inventoryUpsellUrl(accessToken: string): string {
  return `${getAppUrl()}${diyInventoryHref(accessToken)}&utm_source=inventory_upsell_email&utm_medium=email&utm_campaign=upsell_inventory`;
}

export function buildInventoryUpsellEmail(d: InventoryUpsellData, variant = 0): { subject: string; html: string; text: string } {
  const price = formatPlanPrice(DIY_INVENTORY.price);
  const pick = INVENTORY_UPSELL_SUBJECTS[variant] ?? INVENTORY_UPSELL_SUBJECTS[0];
  const preheader = pick.preheader.replace("$PRICE", () => price);
  const first = d.customerName?.trim().split(/\s+/)[0] || "there";
  const url = inventoryUpsellUrl(d.accessToken);
  const rack = d.designName ? `your ${d.designName}` : "your tote rack";

  const copy = {
    intro: `${d.senderName} here, from Storage Network. It's been a little while since you got the plans for ${rack}, so it may be up and full by now.`,
    catch: "There's one catch with a wall of matching totes: from the front, they all look the same.",
    what: `So we made a list for them. Tap a tote on your phone, snap a photo, and it writes down what's inside. Months later, search "camping stove" and it shows you which tote to pull.`,
    price: "One payment, no subscription.",
    out: "Rack not built yet? No rush. You'll find this on your plans page whenever you're ready.",
    bye: "And if you already know what's in every tote, I'm impressed. Ignore this one. Questions? Hit reply.",
  };
  const footer = {
    reason: "You're getting this because you bought build plans at storage-network.app.",
    stillGet: "You'll still get your plan links and receipts.",
    unsubscribe: offersUnsubscribe(d.sendId),
  };

  const bodyHtml = `
${paragraph(`Hi ${escapeHtml(first)},`)}
${paragraph(escapeHtml(copy.intro))}
${paragraph(escapeHtml(copy.catch))}
${paragraph(escapeHtml(copy.what))}
${imageSlot({ url: PICTURE.path && `${getAppUrl()}${PICTURE.path}`, alt: PICTURE.alt, href: url })}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;"><tr><td bgcolor="#141414" style="background-color:#141414;border:1px solid #2e2e2e;border-radius:14px;padding:24px 20px;">
<p style="margin:0 0 4px;color:#ffffff;font-size:18px;font-weight:800;line-height:1.3;">${escapeHtml(DIY_INVENTORY.name)}</p>
<p style="margin:0 0 8px;color:#facc15;font-size:40px;font-weight:800;line-height:1.1;">${price}</p>
<p style="margin:0 0 14px;color:#e5e5e5;font-size:15px;line-height:1.55;">${escapeHtml(copy.price)}</p>
${checkList(INCLUDES.map(escapeHtml))}
<div style="height:20px;line-height:20px;font-size:20px;">&nbsp;</div>
${ctaButton({ href: url, ...CTA })}
</td></tr></table>
${paragraph(escapeHtml(copy.out))}
${paragraph(escapeHtml(copy.bye))}
${paragraph(escapeHtml(d.senderName))}`;

  const text = [
    `Hi ${first},`,
    copy.intro,
    copy.catch,
    copy.what,
    `${DIY_INVENTORY.name}: ${price}\n${copy.price}`,
    INCLUDES.map((i) => `- ${i}`).join("\n"),
    `${CTA.label}: ${url}`,
    copy.out,
    copy.bye,
    d.senderName,
    marketingTextFooter(footer),
  ].join("\n\n");

  return {
    subject: pick.subject,
    html: marketingShell({ preheader, kicker: "For your tote rack", headline: "Know what's in every tote.", bodyHtml, ...footer }),
    text,
  };
}

export async function sendInventoryUpsellEmail(to: string, d: InventoryUpsellData): Promise<SendEmailResult> {
  return sendTransactionalEmail({
    to,
    ...buildInventoryUpsellEmail(d),
    senderName: `${d.senderName} at Storage Network`,
    replyTo: CONTACT_EMAIL,
    headers: marketingHeaders(d.sendId),
  });
}
