import "server-only";

import { randomBytes } from "node:crypto";
import type Stripe from "stripe";
import { getServiceClient } from "@/lib/supabase-server";
import { maxClientStripe } from "@/lib/server/max-client-checkout";
import { moveUpCharges, moveUpPrice, type MoveUpPrice } from "@/lib/max-move-up";
import { billMoney } from "@/lib/plan-bill";
import { claimPackForBusiness } from "@/lib/server/lead-packs";
import { recordBusinessStep } from "@/lib/server/rentals-funnel";
import { MAX_FIRST_MONTH_PERCENT_OFF, MAX_MARKETING_MONTHLY_CENTS, STARTER_PACKAGES, slugProblem, suggestSlug } from "@/lib/tote-business";
import { clampRadius } from "@/lib/server/tote-zip-claims";

// Leads Only → MAX with Marketing, from the client's private page
// (/max/<token>). The same Stripe subscription changes price, so they're
// never charged for both; then the client becomes a full business with their
// lead pack filled in, and gets a link to make their account.
// Until their booking site is live, leads still go to their own website.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLAIM_DAYS = 14;
const db = () => getServiceClient();
const PRODUCT = "sn-max-with-marketing";

interface Client {
  id: string;
  name: string;
  contact_email: string | null;
  external_url: string | null;
  website_url: string | null;
  max_radius_miles: number | null;
  max_marketing_status: string | null;
  max_marketing_subscription_id: string | null;
  max_comped: boolean | null;
  max_intro_months: number | null;
  max_client_notes: string | null;
  prefilled: { packToken?: string } | null;
}

async function client(token: string): Promise<Client | null> {
  if (!UUID.test(token ?? "")) return null;
  const { data } = await db()
    .from("tote_businesses")
    .select("id, name, contact_email, external_url, website_url, max_radius_miles, max_marketing_status, max_marketing_subscription_id, max_comped, max_intro_months, max_client_notes, prefilled")
    .eq("max_link_token", token)
    .eq("max_only", true)
    .maybeSingle();
  return data as Client | null;
}

const canMove = (c: Client) => !c.max_comped && c.max_marketing_status === "active" && !!c.max_marketing_subscription_id;

async function quote(stripe: Stripe, subId: string, now: number, months: number): Promise<{ sub: Stripe.Subscription; done: boolean; price: MoveUpPrice } | null> {
  const sub = await stripe.subscriptions.retrieve(subId, { expand: ["latest_invoice"] });
  const item = sub.items.data[0];
  if (sub.status !== "active" || !item) return null;
  const inv = sub.latest_invoice as Stripe.Invoice | null;
  return {
    sub,
    // Charged already, but we stopped before finishing: pick up from there
    done: sub.metadata?.movedUp === "true",
    price: moveUpPrice(inv?.amount_paid ?? 0, item.current_period_start, item.current_period_end, now, months),
  };
}

/** What switching costs today; null when they can't */
export async function moveUpQuote(token: string): Promise<MoveUpPrice | null> {
  const c = await client(token);
  const stripe = maxClientStripe();
  if (!c || !canMove(c) || !stripe) return null;
  return quote(stripe, c.max_marketing_subscription_id!, Date.now() / 1000, c.max_intro_months ?? 1)
    .then((q) => q?.price ?? null)
    .catch((e) => (console.error("[max-move-up] quote failed:", e), null));
}

async function product(stripe: Stripe): Promise<string> {
  try {
    return (await stripe.products.retrieve(PRODUCT)).id;
  } catch (e) {
    if ((e as Stripe.errors.StripeError)?.code !== "resource_missing") throw e;
    return (
      await stripe.products.create({
        id: PRODUCT,
        name: "Storage Network MAX with Marketing",
        description: "Your booking site and dashboard, and we find customers and send them to it",
      })
    ).id;
  }
}

type Moved = { ok: true; url: string } | { ok: false; error: string };
const FAILED = "That didn't go through, and you haven't been charged. Please try again.";

/** Switch them. `agreedCents`: the amount they saw on the button. */
export async function moveUp(token: string, agreedCents: number): Promise<Moved> {
  const c = await client(token);
  if (!c) {
    const url = await movedUpUrl(token);
    return url ? { ok: true, url } : { ok: false, error: "This link isn't valid." };
  }
  if (!canMove(c)) return { ok: false, error: "Your marketing needs to be on and paid up first. Use Manage billing at the bottom of this page." };
  const stripe = maxClientStripe();
  if (!stripe) return { ok: false, error: "Billing isn't set up yet." };

  try {
    const q = await quote(stripe, c.max_marketing_subscription_id!, Date.now() / 1000, c.max_intro_months ?? 1);
    if (!q) return { ok: false, error: "Your marketing needs to be on and paid up first. Use Manage billing at the bottom of this page." };
    if (!q.done) {
      // The credit shrinks by the minute, so hold them to what the button said (if it's recent)
      const due = agreedCents;
      if (!Number.isInteger(due) || due < 0 || due > q.price.dueCents || q.price.dueCents - due > 100) return { ok: false, error: "The price changed since you opened this page. Refresh it to see today's amount." };
      // Two quick presses are one charge; a retry after a declined card is a new one
      const key = `move-up-${q.sub.id}-${due}-${Math.floor(Date.now() / 300_000)}`;
      const { months, halfCents } = q.price;
      const half = await stripe.coupons.create(
        {
          percent_off: MAX_FIRST_MONTH_PERCENT_OFF,
          ...(months > 1 ? { duration: "repeating" as const, duration_in_months: months } : { duration: "once" as const }),
          max_redemptions: 1,
          name: months > 1 ? `${MAX_FIRST_MONTH_PERCENT_OFF}% off ${months} months` : `First month ${MAX_FIRST_MONTH_PERCENT_OFF}% off`,
        },
        { idempotencyKey: `${key}-half-${months}` },
      );
      const credit = halfCents > due ? await stripe.coupons.create({ amount_off: halfCents - due, currency: "usd", duration: "once", max_redemptions: 1, name: "Credit for Leads Only" }, { idempotencyKey: `${key}-credit` }) : null;
      const items = [
        { id: q.sub.items.data[0].id, quantity: 1, price_data: { currency: "usd", product: await product(stripe), unit_amount: MAX_MARKETING_MONTHLY_CENTS, recurring: { interval: "month" as const } } },
      ];
      // A new month starts now. The credit is in the coupon, so Stripe adds none of its own.
      const change = { items, billing_cycle_anchor: "now" as const, proration_behavior: "none" as const };
      // The credit comes off after the half. Stripe's own total decides which
      // order does that; if neither gives the amount on the button, stop.
      const h = { coupon: half.id };
      const orders = credit ? [[h, { coupon: credit.id }], [{ coupon: credit.id }, h]] : [[h]];
      let discounts: { coupon: string }[] | null = null;
      const seen: number[] = [];
      for (const o of orders) {
        const preview = await stripe.invoices.createPreview({
          customer: typeof q.sub.customer === "string" ? q.sub.customer : q.sub.customer.id,
          subscription: q.sub.id,
          subscription_details: change,
          discounts: o,
        });
        seen.push(preview.total);
        if (preview.total === due) {
          discounts = o;
          break;
        }
      }
      if (!discounts) {
        console.error(JSON.stringify({ tag: "max-move-up", mismatch: true, businessId: c.id, due, stripe: seen }));
        return { ok: false, error: "We couldn't confirm the amount, so nothing was charged. Message us and we'll switch you ourselves." };
      }
      await stripe.subscriptions.update(
        q.sub.id,
        { ...change, discounts, cancel_at_period_end: false, payment_behavior: "error_if_incomplete", metadata: { ...q.sub.metadata, maxOnly: "", movedUp: "true" } },
        { idempotencyKey: key },
      );
    }
  } catch (e) {
    const err = e as Stripe.errors.StripeError;
    console.error("[max-move-up] stripe failed:", c.id, err?.message ?? e);
    if (err?.type === "StripeCardError") return { ok: false, error: "Your card was declined, and nothing changed. Update it with Manage billing at the bottom of this page, then try again." };
    return { ok: false, error: FAILED };
  }

  // Paid. From here every step can be run again by opening the page.
  const slug = await freeSlug(c.name);
  const now = new Date().toISOString();
  const { data: moved, error } = await db()
    .from("tote_businesses")
    .update({
      max_only: false,
      plan: "own_brand",
      slug,
      subscription_status: "active",
      billing: "monthly",
      billing_changed_at: now,
      max_marketing_plan: "monthly",
      max_intro_months: null,
      website_url: c.website_url ?? c.external_url,
      ...(c.max_radius_miles ? { service_radius_miles: clampRadius(c.max_radius_miles) } : {}),
      max_client_notes: [c.max_client_notes, `${now.slice(0, 10)}: moved from Leads Only to MAX with Marketing.`].filter(Boolean).join(" | "),
      updated_at: now,
    })
    .eq("id", c.id)
    .eq("max_only", true)
    .select("id");
  if (error || !moved?.length) {
    console.error(JSON.stringify({ tag: "max-move-up", chargedNotMoved: true, businessId: c.id, error: error?.message }));
    return { ok: false, error: "Your plan is switched, but your site isn't set up yet. Press the button again to finish. You won't be charged again." };
  }

  const pack = c.prefilled?.packToken;
  const filled = pack ? await claimPackForBusiness(pack, c.id).catch((e) => (console.error("[max-move-up] pack carry-over failed:", e), false)) : false;
  if (!filled) {
    const { count } = await db().from("tote_business_packages").select("id", { count: "exact", head: true }).eq("business_id", c.id);
    if (!count) await db().from("tote_business_packages").insert(STARTER_PACKAGES.map((p, i) => ({ ...p, business_id: c.id, sort_order: i })));
  }
  await recordBusinessStep(c.id, "plan_started", { detail: "max" });
  const url = await movedUpUrl(token);
  if (url) await tellThem(c, token, agreedCents).catch((e) => console.error("[max-move-up] email failed:", e));
  return url ? { ok: true, url } : { ok: false, error: "You're switched. Refresh this page to make your account." };
}

/** Someone who moved up: their page now leads to making an account, or to the dashboard once they have */
export async function movedUpUrl(token: string): Promise<string | null> {
  if (!UUID.test(token ?? "")) return null;
  const { data } = await db().from("tote_businesses").select("id, owner_id, owner_claim_token, owner_claim_expires_at").eq("max_link_token", token).eq("max_only", false).not("max_marketing_subscription_id", "is", null).maybeSingle();
  if (!data) return null;
  if (data.owner_id) return "/rentals/dashboard";
  if (data.owner_claim_token && data.owner_claim_expires_at && new Date(data.owner_claim_expires_at as string).getTime() > Date.now() + 60_000) return `/rentals/claim/${data.owner_claim_token}`;
  const claim = randomBytes(24).toString("base64url");
  const { data: ok } = await db()
    .from("tote_businesses")
    .update({ owner_claim_token: claim, owner_claim_expires_at: new Date(Date.now() + CLAIM_DAYS * 86_400_000).toISOString() })
    .eq("id", data.id as string)
    .is("owner_id", null)
    .select("id");
  return ok?.length ? `/rentals/claim/${claim}` : null;
}

async function freeSlug(name: string): Promise<string> {
  const s = suggestSlug(name);
  const base = s.length >= 3 ? s.slice(0, 34).replace(/-+$/, "") : `${s || "my"}-totes`;
  for (let i = 1; i <= 20; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    if (slugProblem(slug)) continue;
    const { data } = await db().from("tote_businesses").select("id").eq("slug", slug).maybeSingle();
    if (!data) return slug;
  }
  return `${base.slice(0, 26)}-${randomBytes(3).toString("hex")}`;
}

async function tellThem(c: Client, token: string, paidCents: number) {
  const months = c.max_intro_months ?? 1;
  const half = moveUpPrice(0, 0, 0, 0, months);
  const charges = moveUpCharges({ ...half, dueCents: paidCents }, Date.now() / 1000);
  const billing = `${charges.map((x) => `${x.label}: ${billMoney(x.cents)}`).join("<br>")}<br>Then ${billMoney(MAX_MARKETING_MONTHLY_CENTS)} each month. Cancel anytime.`;
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const { escapeHtml } = await import("@/lib/emails/giftTemplates");
  // Their same private page: it always leads to the right next step
  const link = `https://storage-network.app/max/${token}`;
  await sendTransactionalEmail({
    to: "support@storage-network.app",
    ...(c.contact_email ? { replyTo: c.contact_email } : {}),
    subject: `Moved up to MAX with Marketing: ${c.name}`,
    html: `<p><strong>${escapeHtml(c.name)}</strong> moved from Leads Only to MAX with Marketing. Their booking site is set up and waiting for them to make their account.</p><p>${billing}</p>`,
  });
  if (!c.contact_email) return;
  await sendTransactionalEmail({
    to: c.contact_email,
    replyTo: "support@storage-network.app",
    subject: "You're on MAX with Marketing: finish your booking site",
    html: emailShell(
      "Your booking site is ready to check",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">You're on MAX with Marketing. We've started your booking site and dashboard with what we know about ${escapeHtml(c.name)}. Make your account, check your prices, and go live when you're ready. Until then, customers we find still go to your own website.</p>
<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;"><strong>Your billing, ${months > 1 ? `half off for ${months} months` : "first month half off"}</strong><br>${billing}</p>
<p style="margin:24px 0;"><a href="${link}" style="display:inline-block;background:#FFC42E;color:#0E1A2B;font-weight:800;padding:12px 20px;border-radius:10px;text-decoration:none;">Open my business</a></p>
<p style="margin:0;color:#94a3b8;font-size:13px;">Keep this link private. Questions? Reply to this email.</p>`,
    ),
  });
}
