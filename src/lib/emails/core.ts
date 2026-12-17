import { getAppUrl } from "@/lib/url-helper";
import { masterEmailLayout } from "./components/masterEmailLayout";
import { localizeMoneyText } from "@/lib/geo/currency";

// Sent straight to Resend's API with fetch. The `resend` SDK pulled an email
// parser (mailparser, iconv-lite…, ~1.7 MB) into the Worker that sending
// never uses, and its v6 field mapping dropped reply_to and content_type.
const RESEND_API = "https://api.resend.com/emails";

/** An attachment as Resend's API takes it: base64 content. */
function apiAttachment(a: { filename: string; content: Buffer | string; content_type?: string }) {
  return {
    filename: a.filename,
    content: typeof a.content === "string" ? Buffer.from(a.content, "utf8").toString("base64") : Buffer.from(a.content).toString("base64"),
    ...(a.content_type && { content_type: a.content_type }),
  };
}

export interface SendEmailParams {
  to: string;
  toName?: string;
  subject: string;
  html: string;
  senderName?: string;
  replyTo?: string;
  /** Extra headers, e.g. List-Unsubscribe on promotional email. */
  headers?: Record<string, string>;
  /** Files to attach, e.g. a calendar invite. */
  attachments?: Array<{ filename: string; content: Buffer | string; content_type?: string }>;
  /**
   * The job's currency ("usd" | "cad"). Templates write plain "$"; for a CAD
   * job every "$<amount>" in the subject and body is sent as "CA$<amount>".
   * Omit (or "usd") and the email goes out exactly as rendered.
   */
  currency?: string;
}

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

const SENDER_EMAIL = process.env.RESEND_SENDER_EMAIL || "orders@storage-network.app";
const SENDER_NAME = process.env.RESEND_SENDER_NAME || "Storage Network";

/** The From address — also the organizer on calendar invites we send. */
export const senderEmail = () => SENDER_EMAIL;

export async function sendTransactionalEmail(
  params: SendEmailParams
): Promise<SendEmailResult> {
  const { to, senderName, replyTo, headers, attachments, currency } = params;
  const subject = localizeMoneyText(params.subject, currency);
  const html = localizeMoneyText(params.html, currency);

  console.log("[Email] Attempting to send email to:", to, "| Subject:", subject);

  if (process.env.NODE_ENV === "development" && !process.env.RESEND_API_KEY) {
    console.log("[Email DEV] Would send:", { to, subject, replyTo });
    return { success: true, messageId: "dev-" + Date.now() };
  }

  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.error("[Email] RESEND_API_KEY not configured");
    return { success: false, error: "Email service not configured" };
  }

  try {
    const res = await fetch(RESEND_API, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: `${senderName || SENDER_NAME} <${SENDER_EMAIL}>`,
        to: [to],
        subject,
        html,
        ...(replyTo && { reply_to: replyTo }),
        ...(headers && { headers }),
        ...(attachments?.length && { attachments: attachments.map(apiAttachment) }),
      }),
    });
    const body = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;
    if (!res.ok) {
      console.error("[Email] Resend error:", res.status, body);
      return { success: false, error: body?.message || `Resend returned ${res.status}` };
    }
    return { success: true, messageId: body?.id };
  } catch (err) {
    console.error("[Email] Send error:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to send email",
    };
  }
}

// emailShell is now an alias for the pure-black masterEmailLayout. Kept as
// a named export so existing import sites keep working — every email in the
// system now renders with the same layout.
export const emailShell = masterEmailLayout;
