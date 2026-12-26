import { emailButton } from "@/lib/emails/components/emailParts";
import { sendTransactionalEmail, type SendEmailResult } from "./core";
import { masterEmailLayout } from "./components/masterEmailLayout";
import { escapeHtml } from "./giftTemplates";
import { marketingHeaders, marketingUnsubscribeUrl, promoFooter } from "./marketingLayout";
import { LADDER_JIG_NAME, LADDER_JIG_PRICE } from "@/lib/ladder-jig";
import {
  TOTE_PLAN_ALL_ACCESS,
  formatPlanPrice,
  totePlanName,
  totePlanSummary,
  type TotePlanDesign,
} from "@/lib/tote-plans";

// ═══════════════════════════════════════════════════════════════════════════
// Come-back email to people who emailed themselves a design but never
// bought: their design, the price they saved it at ($14 or $16), and the
// Ladder Building Jig plans free with it. One button, back to their design.
// ═══════════════════════════════════════════════════════════════════════════

export interface DesignComebackEmail {
  design: TotePlanDesign;
  /** The design link with the come-back offer applied */
  link: string;
  priceCents: number;
  /** plan_buyer_campaigns.id */
  sendId: string;
}

const money = (cents: number) => formatPlanPrice(cents);

const TOTE_INCLUDES = [
  "Interactive 3D build guide: rotate, zoom and step through every cut",
  "Printable PDF with the shopping list and cut diagrams",
  "A free plan for every tote rack you design after this one, for life",
];

const JIG_INCLUDES = [
  "Every ladder frame comes out square and identical",
  "Rail marks built in: no measuring each rung",
  "Made from one sheet of OSB and three 2×4s",
];

const check = (text: string) => `
  <div style="margin-bottom:8px;">
    <span style="color:#facc15;font-size:13px;">&#10003;</span>
    <span style="color:#e5e5e5;font-size:14px;margin-left:6px;">${escapeHtml(text)}</span>
  </div>`;

export function designComebackEmailContent(p: DesignComebackEmail): { subject: string; html: string } {
  const name = totePlanName(p.design);
  const price = money(p.priceCents);
  const regular = money(TOTE_PLAN_ALL_ACCESS.price);
  const jigValue = money(LADDER_JIG_PRICE);

  const body = `
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;">${escapeHtml(
      `Still ${price}, the price you saved it at, plus our ${LADDER_JIG_NAME} plans free.`
    )}</div>

    <p style="margin:0 0 8px;color:#ffffff;font-size:16px;">Hi there,</p>
    <p style="margin:0 0 20px;color:#e5e5e5;font-size:16px;line-height:1.7;">
      You saved this tote rack design a little while ago. It&rsquo;s still here at the price you saved it at, and
      we&rsquo;ve added something to make the build easier: our ${escapeHtml(LADDER_JIG_NAME)} plans, free.
    </p>

    <div style="background:#111111;border:1px solid #262626;border-radius:12px;padding:22px 18px;margin:0 0 20px;text-align:center;">
      <p style="margin:0 0 4px;color:#ffffff;font-size:18px;font-weight:800;">${escapeHtml(name)}</p>
      <p style="margin:0 0 16px;color:#a3a3a3;font-size:14px;">${escapeHtml(totePlanSummary(p.design))}</p>
      <p style="margin:0 0 4px;color:#facc15;font-size:13px;font-weight:700;">Your price</p>
      <p style="margin:0 0 6px;color:#ffffff;font-size:30px;font-weight:900;">
        ${price} <span style="color:#a3a3a3;font-size:16px;font-weight:600;text-decoration:line-through;">${regular}</span>
      </p>
      <p style="margin:0 0 18px;color:#4ade80;font-size:14px;font-weight:700;">+ ${escapeHtml(LADDER_JIG_NAME)} plans free (${jigValue} value)</p>
      ${emailButton(p.link, "Get my plans")}
      <p style="margin:12px 0 0;color:#a3a3a3;font-size:13px;">Opens your exact design with this price applied.</p>
    </div>

    <div style="background:#111111;border:1px solid #262626;border-radius:8px;padding:16px 20px;margin-bottom:14px;">
      <p style="margin:0 0 10px;color:#a3a3a3;font-size:13px;font-weight:700;">Your tote rack plans</p>
      ${TOTE_INCLUDES.map(check).join("")}
    </div>

    <div style="background:#111111;border:1px solid #262626;border-radius:8px;padding:16px 20px;margin-bottom:20px;">
      <p style="margin:0 0 10px;color:#a3a3a3;font-size:13px;font-weight:700;">Free with them: ${escapeHtml(
        LADDER_JIG_NAME
      )}</p>
      ${JIG_INCLUDES.map(check).join("")}
      <p style="margin:6px 0 0;color:#a3a3a3;font-size:13px;line-height:1.5;">Printable step-by-step PDF. Its link arrives in its own email when you buy.</p>
    </div>

    ${promoFooter({
      reason: "You're getting this because you emailed yourself a design at storage-network.app. Questions? Just reply.",
      unsubscribeUrl: marketingUnsubscribeUrl(p.sendId),
      stillGet: "Your saved design link keeps working.",
    })}
  `;

  return {
    subject: `Your ${name} design: still ${price}, plus free jig plans`,
    html: masterEmailLayout("Your tote rack design", body),
  };
}

export async function sendDesignComebackEmail(to: string, p: DesignComebackEmail): Promise<SendEmailResult> {
  const { subject, html } = designComebackEmailContent(p);
  return sendTransactionalEmail({
    to,
    subject,
    html,
    replyTo: "contact@storage-network.app",
    headers: marketingHeaders(p.sendId),
  });
}
