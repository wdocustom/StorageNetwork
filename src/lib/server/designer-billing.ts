import "server-only";

import type Stripe from "stripe";
import { getServiceClient } from "@/lib/supabase-server";

// ═══════════════════════════════════════════════════════════════════════════
// Shed and coop designer add-on — Stripe → profiles.
//
// These subscriptions carry metadata.designerInstallerId, never userId, so
// the Pro subscription handlers in the webhook (which key on userId and on
// profiles.stripe_subscription_id) never touch them.
// ═══════════════════════════════════════════════════════════════════════════

type Status = "none" | "trialing" | "active" | "past_due" | "canceled";

export function designerStatus(s: Stripe.Subscription.Status): Status {
  switch (s) {
    case "active":
      return "active";
    case "trialing":
      return "trialing";
    case "past_due":
    case "unpaid":
      return "past_due";
    case "canceled":
    case "incomplete_expired":
      return "canceled";
    default:
      return "none";
  }
}

/** Record a designer subscription's state on its installer's profile, and email them when it turns on or ends */
export async function syncDesignerSubscription(sub: Stripe.Subscription): Promise<void> {
  const installerId = sub.metadata?.designerInstallerId;
  if (!installerId) return;
  const db = getServiceClient();
  const { data: cur } = await db
    .from("profiles")
    .select("designer_subscription_id, designer_subscribed_at, designer_subscription_status")
    .eq("id", installerId)
    .maybeSingle();
  const status = designerStatus(sub.status);
  // An old subscription's late event never overwrites a newer one
  if (cur?.designer_subscription_id && cur.designer_subscription_id !== sub.id && status !== "active" && status !== "trialing") return;
  const update: Record<string, unknown> = {
    designer_subscription_status: status,
    designer_subscription_id: sub.id,
    designer_stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer?.id,
  };
  if (!cur?.designer_subscribed_at && (status === "active" || status === "trialing")) update.designer_subscribed_at = new Date().toISOString();

  // Written only if the status is still what was read, so of two events
  // racing (checkout and subscription.created) one sends the email
  const prev = (cur?.designer_subscription_status as string | null | undefined) ?? null;
  const guarded = prev === null ? db.from("profiles").update(update).eq("id", installerId).is("designer_subscription_status", null) : db.from("profiles").update(update).eq("id", installerId).eq("designer_subscription_status", prev);
  const { data: won, error } = await guarded.select("id");
  if (error) {
    console.error("[DesignerBilling] sync failed:", installerId, error.message);
    return;
  }
  if (!won?.length) {
    // Someone else moved it first: record this event's state, send nothing
    const { error: again } = await db.from("profiles").update(update).eq("id", installerId);
    if (again) console.error("[DesignerBilling] sync failed:", installerId, again.message);
    return;
  }
  const email = designerEmailFor(prev ?? "none", status);
  if (email) await sendDesignerStatusEmail(installerId, email).catch((err) => console.error("[DesignerBilling] email failed:", installerId, err));
}

const OPEN = new Set(["active", "trialing", "past_due"]);

/** Which email a status change sends, if any */
export function designerEmailFor(prev: string, next: Status): "welcome" | "canceled" | null {
  if ((next === "active" || next === "trialing") && !OPEN.has(prev)) return "welcome";
  if (next === "canceled" && OPEN.has(prev)) return "canceled";
  return null;
}

/** The installer's name and email for billing emails */
export async function designerContact(installerId: string): Promise<{ name: string; email: string } | null> {
  const db = getServiceClient();
  const { data: p } = await db.from("profiles").select("business_name, first_name, last_name, email").eq("id", installerId).maybeSingle();
  let email = (p?.email as string | null | undefined) ?? null;
  if (!email) {
    const { data } = await db.auth.admin.getUserById(installerId);
    email = data?.user?.email ?? null;
  }
  if (!email) return null;
  const name = (p?.business_name as string | null) || [p?.first_name, p?.last_name].filter(Boolean).join(" ") || "there";
  return { name, email };
}

async function sendDesignerStatusEmail(installerId: string, kind: "welcome" | "canceled"): Promise<void> {
  const who = await designerContact(installerId);
  if (!who) return;
  const db = getServiceClient();
  const { sendDesignerWelcomeEmail, sendDesignerCanceledEmail } = await import("@/lib/emails/structureTemplates");
  if (kind === "welcome") {
    const { designsSentTo } = await import("@/lib/server/build-requests");
    await sendDesignerWelcomeEmail(who.email, { name: who.name, waiting: await designsSentTo(installerId, db) });
  } else {
    const { count } = await db.from("structure_projects").select("id", { count: "exact", head: true }).eq("installer_id", installerId).is("archived_at", null);
    await sendDesignerCanceledEmail(who.email, { name: who.name, projects: count ?? 0 });
  }
}

/** The installer a designer subscription belongs to, from an invoice (null for any other invoice) */
export async function designerInstallerOfInvoice(stripe: Stripe, invoice: Stripe.Invoice): Promise<{ installerId: string; sub: Stripe.Subscription } | null> {
  const inv = invoice as Stripe.Invoice & {
    subscription?: string | Stripe.Subscription | null;
    parent?: { subscription_details?: { subscription?: string | Stripe.Subscription | null; metadata?: Record<string, string> | null } | null } | null;
  };
  const ref = inv.parent?.subscription_details?.subscription ?? inv.subscription ?? null;
  const subId = typeof ref === "string" ? ref : ref?.id;
  if (!subId) return null;
  // Cheap check first: the invoice carries the subscription's metadata on newer API versions
  const meta = inv.parent?.subscription_details?.metadata;
  if (meta && !meta.designerInstallerId) return null;
  const sub = await stripe.subscriptions.retrieve(subId);
  const installerId = sub.metadata?.designerInstallerId;
  return installerId ? { installerId, sub } : null;
}

/** Renewal receipt for a paid designer invoice (not the first one: the welcome covers that) */
export async function sendDesignerInvoicePaid(stripe: Stripe, invoice: Stripe.Invoice): Promise<void> {
  if (invoice.billing_reason !== "subscription_cycle" || !invoice.amount_paid) return;
  const got = await designerInstallerOfInvoice(stripe, invoice);
  if (!got) return;
  const who = await designerContact(got.installerId);
  if (!who) return;
  const line = invoice.lines?.data?.[0]?.period;
  const iso = (t: number | undefined) => (t ? new Date(t * 1000).toISOString() : null);
  const { sendDesignerRenewalReceipt } = await import("@/lib/emails/structureTemplates");
  await sendDesignerRenewalReceipt(who.email, {
    name: who.name,
    amountCents: invoice.amount_paid,
    periodStart: iso(line?.start),
    periodEnd: iso(line?.end),
    invoiceUrl: invoice.hosted_invoice_url ?? null,
  });
}

/** The heads-up when a designer payment fails, with a link to pay and one to update the card */
export async function sendDesignerInvoiceFailed(stripe: Stripe, invoice: Stripe.Invoice): Promise<boolean> {
  const got = await designerInstallerOfInvoice(stripe, invoice);
  if (!got) return false;
  const who = await designerContact(got.installerId);
  if (!who) return true;
  const { getAppUrl } = await import("@/lib/url-helper");
  let portalUrl = `${getAppUrl()}/dashboard/designer`;
  try {
    const customer = typeof got.sub.customer === "string" ? got.sub.customer : got.sub.customer.id;
    portalUrl = (await stripe.billingPortal.sessions.create({ customer, return_url: `${getAppUrl()}/dashboard/designer` })).url;
  } catch (err) {
    console.error("[DesignerBilling] portal session failed:", err);
  }
  const { sendDesignerPaymentFailedEmail } = await import("@/lib/emails/structureTemplates");
  await sendDesignerPaymentFailedEmail(who.email, {
    name: who.name,
    amountCents: invoice.amount_due ?? 0,
    nextAttemptAt: invoice.next_payment_attempt ? new Date(invoice.next_payment_attempt * 1000).toISOString() : null,
    invoiceUrl: invoice.hosted_invoice_url ?? null,
    portalUrl,
  });
  return true;
}
