import { emailButton } from "@/lib/emails/components/emailParts";
import { sendTransactionalEmail, type SendEmailResult } from "./core";
import { masterEmailLayout } from "./components/masterEmailLayout";
import { getAppUrl } from "@/lib/url-helper";
import { escapeHtml } from "@/utils/escapeHtml";
import { BUILDER_SUBSCRIPTION, MARKET_HREF, builderHref, formatPrice, purchasedPlanHref } from "@/lib/builder/store";

// ═══════════════════════════════════════════════════════════════════════════
// Custom Builder emails
//
//   • subscriber welcome — their permanent link into the builder
//   • plan purchase — the buyer's permanent link to a plan bought from
//     another builder
//   • sale notice — tells a creator a plan sold and what they earned
//
// Same dark card style as the tote-plan emails (plansTemplates.ts).
// ═══════════════════════════════════════════════════════════════════════════

const button = (href: string, label: string) => `
  <div style="text-align:center;margin-bottom:28px;">
    ${emailButton(href, label)}
    <p style="margin:12px 0 0;color:#a3a3a3;font-size:13px;">Bookmark this link. It opens on your devices only: a new device asks for a code we email you.</p>
  </div>`;

const hero = (kicker: string, title: string, sub: string) => `
  <div style="background:#111111;border-radius:12px;padding:28px 24px;margin-bottom:20px;border:1px solid #262626;">
    <p style="margin:0 0 6px;color:#facc15;font-size:13px;font-weight:700;">${kicker}</p>
    <h2 style="margin:0 0 8px;color:#ffffff;font-size:20px;font-weight:800;">${title}</h2>
    <p style="margin:0;color:#a3a3a3;font-size:14px;">${sub}</p>
  </div>`;

export async function sendBuilderWelcomeEmail(email: string, accessToken: string): Promise<SendEmailResult> {
  const appUrl = getAppUrl();
  const body = `
    ${hero(BUILDER_SUBSCRIPTION.name, "You're in. Start building.", BUILDER_SUBSCRIPTION.tagline)}
    ${button(`${appUrl}${builderHref(accessToken)}`, "Open the builder")}
    <div style="background:#111111;border:1px solid #262626;border-radius:8px;padding:16px 20px;margin-bottom:20px;">
      <p style="margin:0 0 10px;color:#a3a3a3;font-size:13px;font-weight:700;">What's included</p>
      ${BUILDER_SUBSCRIPTION.includes
        .map(
          (item) => `
        <div style="display:flex;align-items:flex-start;gap:8px;margin-bottom:8px;">
          <span style="color:#facc15;font-size:13px;flex-shrink:0;margin-top:1px;">&#10003;</span>
          <span style="color:#e5e5e5;font-size:14px;">${item}</span>
        </div>`,
        )
        .join("")}
    </div>
    <div style="background:#111111;border:1px solid #262626;border-radius:8px;padding:14px 20px;">
      <p style="margin:0;color:#a3a3a3;font-size:13px;line-height:1.6;">
        ${formatPrice(BUILDER_SUBSCRIPTION.price)} a month, billed by Stripe. Manage or cancel any time from
        <strong style="color:#a3a3a3;">My designs</strong> in the builder.
      </p>
    </div>`;
  return sendTransactionalEmail({
    to: email,
    subject: `Your ${BUILDER_SUBSCRIPTION.name} link`,
    html: masterEmailLayout(BUILDER_SUBSCRIPTION.name, body),
  });
}

export async function sendBuilderPlanPurchaseEmail(email: string, designName: string, accessToken: string): Promise<SendEmailResult> {
  const appUrl = getAppUrl();
  const name = escapeHtml(designName);
  const body = `
    ${hero("Build plan", name, "Cut list, shopping list, interactive 3D guide and printable PDF.")}
    ${button(`${appUrl}${purchasedPlanHref(accessToken)}`, "Open my build plan")}
    <div style="background:#111111;border:1px solid #262626;border-radius:8px;padding:14px 20px;">
      <p style="margin:0;color:#a3a3a3;font-size:13px;line-height:1.6;">
        This plan is yours permanently, exactly as it was when you bought it.
        Want to design your own? <a href="${appUrl}/plans/builder" style="color:#facc15;text-decoration:none;">Try the Custom Builder</a>.
      </p>
    </div>`;
  return sendTransactionalEmail({
    to: email,
    subject: `Your ${designName} build plan`,
    html: masterEmailLayout(`${designName} — build plan`, body),
  });
}

export async function sendBuilderSaleEmail(
  creatorEmail: string,
  sale: { designName: string; amountCents: number; earningsCents: number },
): Promise<SendEmailResult> {
  const appUrl = getAppUrl();
  const body = `
    ${hero("Marketplace sale", `You earned ${formatPrice(sale.earningsCents)}`, `Someone just bought your ${escapeHtml(sale.designName)} plan for ${formatPrice(sale.amountCents)}.`)}
    <div style="background:#111111;border:1px solid #262626;border-radius:8px;padding:14px 20px;">
      <p style="margin:0;color:#a3a3a3;font-size:14px;line-height:1.6;">
        Your earnings are recorded with every sale and shown under <strong style="color:#e5e5e5;">My designs</strong> in the builder.
      </p>
      <p style="margin:10px 0 0;font-size:13px;"><a href="${appUrl}${MARKET_HREF}" style="color:#facc15;text-decoration:none;">See the marketplace &rarr;</a></p>
    </div>`;
  return sendTransactionalEmail({
    to: creatorEmail,
    subject: `Your ${sale.designName} plan sold: ${formatPrice(sale.earningsCents)} earned`,
    html: masterEmailLayout("Marketplace sale", body),
  });
}
