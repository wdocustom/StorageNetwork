import { emailButton } from "@/lib/emails/components/emailParts";
import { sendTransactionalEmail, type SendEmailResult } from "./core";
import { masterEmailLayout } from "./components/masterEmailLayout";
import { escapeHtml } from "./giftTemplates";
import { marketingHeaders, marketingUnsubscribeUrl, promoFooter } from "./marketingLayout";
import {
  TOTE_PLAN_ALL_ACCESS,
  TOTE_PLAN_FLASH_SALE,
  TOTE_PLAN_MINI,
  formatPlanPrice,
  isMiniDesign,
  totePlanName,
  totePlanSummary,
  type TotePlanDesign,
} from "@/lib/tote-plans";

// ═══════════════════════════════════════════════════════════════════════════
// Flash-sale email to design leads: people who used "email me my design" and
// haven't bought. Their newest design at the sale price ($9), one button back
// to it. Sent once per sale (plan_buyer_campaigns), only while it runs.
// ═══════════════════════════════════════════════════════════════════════════

export interface DesignSaleEmail {
  design: TotePlanDesign;
  /** Their design on /plans (the sale applies there automatically) */
  link: string;
  /** plan_buyer_campaigns.id */
  sendId: string;
}

const check = (text: string) => `
  <div style="margin-bottom:8px;">
    <span style="color:#facc15;font-size:13px;">&#10003;</span>
    <span style="color:#e5e5e5;font-size:14px;margin-left:6px;">${escapeHtml(text)}</span>
  </div>`;

export function designSaleEmailContent(p: DesignSaleEmail): { subject: string; html: string } {
  const sale = TOTE_PLAN_FLASH_SALE;
  const mini = isMiniDesign(p.design);
  const name = totePlanName(p.design);
  const price = formatPlanPrice(sale.price);
  const regular = formatPlanPrice(mini ? TOTE_PLAN_MINI.price : TOTE_PLAN_ALL_ACCESS.price);
  const includes = mini ? TOTE_PLAN_MINI.includes : TOTE_PLAN_ALL_ACCESS.includes;

  const body = `
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;">${escapeHtml(
      `The plans for the rack you designed are ${price} (normally ${regular}) until ${sale.endsLabel}.`
    )}</div>

    <p style="margin:0 0 6px;color:#facc15;font-size:13px;font-weight:800;text-align:center;">
      ${escapeHtml(sale.label)} &middot; ends ${escapeHtml(sale.endsLabel)}
    </p>
    <p style="margin:0 0 20px;color:#ffffff;font-size:24px;font-weight:900;line-height:1.25;text-align:center;">
      Your tote rack plans are ${price}
    </p>

    <p style="margin:0 0 8px;color:#ffffff;font-size:16px;">Hi there,</p>
    <p style="margin:0 0 20px;color:#e5e5e5;font-size:16px;line-height:1.7;">
      You saved this design on Storage Network. During our ${escapeHtml(sale.label)}, every tote rack plan is ${price},
      ${mini ? "mini racks" : "27-gallon racks"} included. That&rsquo;s lifetime plans for this rack and every size you design
      after it, for less than a box of screws.
    </p>

    <div style="background:#111111;border:1px solid #262626;border-radius:12px;padding:22px 18px;margin:0 0 20px;text-align:center;">
      <p style="margin:0 0 4px;color:#ffffff;font-size:18px;font-weight:800;">${escapeHtml(name)}</p>
      <p style="margin:0 0 16px;color:#a3a3a3;font-size:14px;">${escapeHtml(totePlanSummary(p.design))}</p>
      <p style="margin:0 0 6px;color:#ffffff;font-size:34px;font-weight:900;">
        ${price} <span style="color:#a3a3a3;font-size:17px;font-weight:600;text-decoration:line-through;">${regular}</span>
      </p>
      <p style="margin:0 0 18px;color:#4ade80;font-size:14px;font-weight:700;">Sale price until ${escapeHtml(sale.endsLabel)}</p>
      ${emailButton(p.link, "Get my plans")}
      <p style="margin:12px 0 0;color:#a3a3a3;font-size:13px;">Opens your exact design. The sale price is already applied.</p>
    </div>

    <div style="background:#111111;border:1px solid #262626;border-radius:8px;padding:16px 20px;margin-bottom:20px;">
      <p style="margin:0 0 10px;color:#a3a3a3;font-size:13px;font-weight:700;">What you get</p>
      ${includes.map(check).join("")}
    </div>

    <p style="margin:0 0 18px;color:#a3a3a3;font-size:15px;line-height:1.6;text-align:center;">
      Know someone with a garage full of piles? Gifts are ${price} each during the sale too.
    </p>

    ${promoFooter({
      reason: "You're getting this because you emailed yourself a design at storage-network.app.",
      unsubscribeUrl: marketingUnsubscribeUrl(p.sendId),
      stillGet: "Your saved design link keeps working.",
    })}
  `;

  return {
    subject: `${sale.label}: the plans for your ${name} are ${price}`,
    html: masterEmailLayout(sale.label, body),
  };
}

export async function sendDesignSaleEmail(to: string, p: DesignSaleEmail): Promise<SendEmailResult> {
  const { subject, html } = designSaleEmailContent(p);
  return sendTransactionalEmail({ to, subject, html, replyTo: "contact@storage-network.app", headers: marketingHeaders(p.sendId) });
}
