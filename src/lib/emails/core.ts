import { getAppUrl } from "@/lib/url-helper";
import { masterEmailLayout } from "./components/masterEmailLayout";
import { localizeMoneyText } from "@/lib/geo/currency";
import { isSuppressedEmail } from "./suppressions";

// ═══════════════════════════════════════════════════════════════════════════
// Sending: Cloudflare Email Sending, through the Worker's EMAIL binding
// (wrangler.jsonc). There is no second provider: a temporary error is retried
// here, and anything else is returned to the caller as a failure.
//
// Attachments (calendar invites) go as bytes with their full content type
// (text/calendar; method=REQUEST), so mail apps show the invite rather than
// a plain file.
// ═══════════════════════════════════════════════════════════════════════════

type Attachment = { filename: string; content: Buffer | string; content_type?: string };

/** The parts of a Cloudflare send_email binding we use (types: `wrangler types`). */
interface CloudflareEmail {
  send(message: {
    from: { name: string; email: string };
    to: string;
    subject: string;
    html: string;
    text?: string;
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
  /** Plain-text version (marketing email always has one) */
  text?: string;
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

const SENDER_EMAIL = process.env.EMAIL_SENDER_ADDRESS || "orders@storage-network.app";
const SENDER_NAME = process.env.EMAIL_SENDER_NAME || "Storage Network";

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
  const text = params.text && localizeMoneyText(params.text, currency);

  console.log("[Email] Attempting to send email to:", to, "| Subject:", subject);

  // Demo customers (example.com): nothing to deliver to
  if (isUndeliverableEmail(to)) {
    console.log("[Email] Skipped: reserved demo address");
    return { success: true, messageId: "skipped-demo-address" };
  }

  // On the do-not-email list (bounced before): not sent
  if (await isSuppressedEmail(to)) {
    console.log("[Email] Skipped: address is on the do-not-email list");
    return { success: true, messageId: "skipped-suppressed" };
  }

  const from = { name: senderName || SENDER_NAME, email: SENDER_EMAIL };
  const cf = await cloudflareEmail();
  if (!cf) {
    if (process.env.NODE_ENV === "development") {
      console.log("[Email DEV] Would send:", { to, subject, replyTo });
      return { success: true, messageId: "dev-" + Date.now() };
    }
    console.error("[Email] No EMAIL binding: nothing sent");
    return { success: false, error: "Email service not configured" };
  }

  for (let attempt = 0; ; attempt++) {
    try {
      const sent = await cf.send({
        from,
        to,
        subject,
        html,
        ...(text && { text }),
        ...(replyTo && { replyTo }),
        ...(headers && { headers }),
        ...(attachments?.length && { attachments: attachments.map(cloudflareAttachment) }),
      });
      console.log("[Email] Sent via Cloudflare:", sent.messageId);
      return { success: true, messageId: sent.messageId };
    } catch (err) {
      const error = err instanceof Error ? err.message : "Failed to send email";
      const wait = RETRY_WAITS_MS[attempt];
      if (wait === undefined || !isTemporary(err)) {
        console.error("[Email] Cloudflare send failed:", errorCode(err) ?? "", error);
        return { success: false, error };
      }
      console.warn("[Email] Cloudflare send failed, trying again:", errorCode(err) ?? "", error);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

const RETRY_WAITS_MS = [500, 2000];
const TEMPORARY = new Set(["E_RATE_LIMIT_EXCEEDED", "E_INTERNAL_SERVER_ERROR"]);

const errorCode = (err: unknown) => (err as { code?: unknown } | null)?.code;

/**
 * Worth another try: Cloudflare says so, or gave no reason (a dropped
 * connection). A TypeError is our own malformed message, and every other
 * code (bad address, suppressed, daily limit) would just fail again.
 */
function isTemporary(err: unknown): boolean {
  const code = errorCode(err);
  return typeof code === "string" ? TEMPORARY.has(code) : !(err instanceof TypeError);
}

// emailShell is now an alias for the pure-black masterEmailLayout. Kept as
// a named export so existing import sites keep working — every email in the
// system now renders with the same layout.
export const emailShell = masterEmailLayout;
