import { getAppUrl } from "@/lib/url-helper";
import { masterEmailLayout } from "./components/masterEmailLayout";
import { localizeMoneyText } from "@/lib/geo/currency";
import { isSuppressedEmail } from "./suppressions";

// ═══════════════════════════════════════════════════════════════════════════
// Sending: Cloudflare Email Sending first (the Worker's EMAIL binding, in
// wrangler.jsonc; 3,000 a month come with Workers Paid), Resend as the
// backup. Cloudflare's sending is in beta, so any error there sends the
// same email through Resend instead, and nothing is lost.
//
//   EMAIL_PROVIDER=resend   (a dashboard variable) sends everything through
//                           Resend, no deploy needed
//
// Attachments (calendar invites) go through Cloudflare too, as bytes with
// their full content type (text/calendar; method=REQUEST), so mail apps
// show the invite rather than a plain file.
//
// Resend is called with fetch: its SDK pulled an email parser (mailparser,
// iconv-lite…, ~1.7 MB) into the Worker, and its v6 field mapping dropped
// reply_to and content_type.
// ═══════════════════════════════════════════════════════════════════════════

const RESEND_API = "https://api.resend.com/emails";

type Attachment = { filename: string; content: Buffer | string; content_type?: string };

/** An attachment as Resend's API takes it: base64 content. */
function apiAttachment(a: Attachment) {
  return {
    filename: a.filename,
    content: typeof a.content === "string" ? Buffer.from(a.content, "utf8").toString("base64") : Buffer.from(a.content).toString("base64"),
    ...(a.content_type && { content_type: a.content_type }),
  };
}

/** The parts of a Cloudflare send_email binding we use (types: `wrangler types`). */
interface CloudflareEmail {
  send(message: {
    from: { name: string; email: string };
    to: string;
    subject: string;
    html: string;
    replyTo?: string;
    headers?: Record<string, string>;
    attachments?: { disposition: "attachment"; filename: string; type: string; content: Uint8Array }[];
  }): Promise<{ messageId: string }>;
}

/** An attachment as the Cloudflare binding takes it: raw bytes and a type. */
function cloudflareAttachment(a: Attachment) {
  return {
    disposition: "attachment" as const,
    filename: a.filename,
    type: a.content_type || "application/octet-stream",
    content: new Uint8Array(typeof a.content === "string" ? Buffer.from(a.content, "utf8") : a.content),
  };
}

/** The Worker's EMAIL binding, or null off Cloudflare (local dev, tests). */
async function cloudflareEmail(): Promise<CloudflareEmail | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return (getCloudflareContext().env as { EMAIL?: CloudflareEmail }).EMAIL ?? null;
  } catch {
    return null;
  }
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
  attachments?: Attachment[];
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

/** Reserved, never-delivered domains (RFC 2606): demo and seed data uses them. */
const UNDELIVERABLE = /@(?:[a-z0-9-]+\.)*(?:example\.(?:com|net|org)|example|test|invalid|localhost)$/i;
export const isUndeliverableEmail = (to: string) => UNDELIVERABLE.test(to.trim());

/** The From address — also the organizer on calendar invites we send. */
export const senderEmail = () => SENDER_EMAIL;

export async function sendTransactionalEmail(
  params: SendEmailParams
): Promise<SendEmailResult> {
  const { to, senderName, replyTo, headers, attachments, currency } = params;
  const subject = localizeMoneyText(params.subject, currency);
  const html = localizeMoneyText(params.html, currency);

  console.log("[Email] Attempting to send email to:", to, "| Subject:", subject);

  // Demo customers (example.com): nothing to deliver to
  if (isUndeliverableEmail(to)) {
    console.log("[Email] Skipped: reserved demo address");
    return { success: true, messageId: "skipped-demo-address" };
  }

  // On the do-not-email list (bounced before): not sent anywhere, Resend included
  if (await isSuppressedEmail(to)) {
    console.log("[Email] Skipped: address is on the do-not-email list");
    return { success: true, messageId: "skipped-suppressed" };
  }

  const from = { name: senderName || SENDER_NAME, email: SENDER_EMAIL };
  const message: OutgoingEmail = { from, to, subject, html, replyTo, headers, attachments };

  if (process.env.EMAIL_PROVIDER !== "resend") {
    const cf = await cloudflareEmail();
    if (cf) {
      try {
        const sent = await cf.send({
          from,
          to,
          subject,
          html,
          ...(replyTo && { replyTo }),
          ...(headers && { headers }),
          ...(attachments?.length && { attachments: attachments.map(cloudflareAttachment) }),
        });
        console.log("[Email] Sent via Cloudflare:", sent.messageId);
        return { success: true, messageId: sent.messageId };
      } catch (err) {
        console.warn("[Email] Cloudflare send failed, sending through Resend instead:", err instanceof Error ? err.message : err);
      }
    }
  }

  if (process.env.NODE_ENV === "development" && !process.env.RESEND_API_KEY) {
    console.log("[Email DEV] Would send:", { to, subject, replyTo });
    return { success: true, messageId: "dev-" + Date.now() };
  }
  return sendViaResend(message);
}

interface OutgoingEmail {
  from: { name: string; email: string };
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
  headers?: Record<string, string>;
  attachments?: Attachment[];
}

async function sendViaResend(m: OutgoingEmail): Promise<SendEmailResult> {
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
        from: `${m.from.name} <${m.from.email}>`,
        to: [m.to],
        subject: m.subject,
        html: m.html,
        ...(m.replyTo && { reply_to: m.replyTo }),
        ...(m.headers && { headers: m.headers }),
        ...(m.attachments?.length && { attachments: m.attachments.map(apiAttachment) }),
      }),
    });
    const body = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;
    if (!res.ok) {
      console.error("[Email] Resend error:", res.status, body);
      return { success: false, error: body?.message || `Resend returned ${res.status}` };
    }
    console.log("[Email] Sent via Resend:", body?.id);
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
