import { sendTransactionalEmail, type SendEmailResult } from "./core";
import { masterEmailLayout } from "./components/masterEmailLayout";
import { getAppUrl } from "@/lib/url-helper";
import { CONTACT_EMAIL } from "@/lib/plan-library";

// ═══════════════════════════════════════════════════════════════════════════
// "Text a builder" emails: the owner's heads-up when a buyer's question is
// handed to him (backup to the text), and the buyer's "a builder answered".
// ═══════════════════════════════════════════════════════════════════════════

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function planHelpAdminUrl(threadId: string): string {
  return `${getAppUrl()}/dashboard/admin/plan-help?thread=${encodeURIComponent(threadId)}`;
}

export function planHelpBuyerUrl(accessToken: string): string {
  return `${getAppUrl()}/plans/build?token=${encodeURIComponent(accessToken)}&help=1`;
}

const quote = (text: string) =>
  `<div style="background:#111;border-radius:12px;padding:18px 20px;margin-bottom:20px;border:1px solid #222;">
     <p style="margin:0;color:#e5e5e5;font-size:14px;line-height:1.6;white-space:pre-line;">${esc(text)}</p>
   </div>`;

const button = (href: string, label: string) =>
  `<div style="text-align:center;"><a href="${href}" style="display:inline-block;background:#facc15;color:#000;font-weight:800;font-size:14px;text-decoration:none;padding:12px 28px;border-radius:10px;">${label}</a></div>`;

export async function sendPlanHelpOwnerEmail(data: {
  threadId: string;
  email: string;
  planName: string;
  question: string;
  context: string | null;
}): Promise<SendEmailResult> {
  const body = `
    <p style="margin:0 0 6px;color:#fff;font-size:16px;font-weight:700;">A plan buyer needs a builder.</p>
    <p style="margin:0 0 16px;color:#a3a3a3;font-size:13px;">
      ${esc(data.email)} &middot; ${esc(data.planName)}${data.context ? ` &middot; ${esc(data.context)}` : ""}
    </p>
    ${quote(data.question)}
    ${button(planHelpAdminUrl(data.threadId), "Answer in Plan help")}
  `;
  return sendTransactionalEmail({
    to: CONTACT_EMAIL,
    replyTo: data.email,
    subject: `Build help: ${data.question.slice(0, 60)}${data.question.length > 60 ? "…" : ""}`,
    html: masterEmailLayout("Build help", body),
  });
}

export async function sendPlanHelpReplyEmail(data: {
  to: string;
  accessToken: string;
  planName: string;
  reply: string;
}): Promise<SendEmailResult> {
  const body = `
    <p style="margin:0 0 6px;color:#fff;font-size:16px;font-weight:700;">A builder answered your question.</p>
    <p style="margin:0 0 16px;color:#a3a3a3;font-size:13px;">${esc(data.planName)}</p>
    ${quote(data.reply)}
    <p style="margin:0 0 20px;color:#a3a3a3;font-size:14px;line-height:1.6;">
      Reply right in your build plan, under &ldquo;Text a builder&rdquo;, and we&rsquo;ll keep helping until it&rsquo;s built.
    </p>
    ${button(planHelpBuyerUrl(data.accessToken), "Open my build plan")}
  `;
  return sendTransactionalEmail({
    to: data.to,
    subject: "A builder answered your question",
    html: masterEmailLayout("A builder answered", body),
  });
}
