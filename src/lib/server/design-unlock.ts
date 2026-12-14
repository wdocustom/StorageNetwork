import "server-only";

import Stripe from "stripe";
import { cache } from "react";
import { getServiceClient } from "@/lib/supabase-server";
import { stripeConfig } from "@/lib/stripe/http";
import { DESIGN_UNLOCK_CENTS } from "@/lib/structures/design-unlock";
import { parseSpec, type StructureSpec } from "@/lib/structures/spec";
import { settledSpec } from "@/lib/structures/settle";

// ═══════════════════════════════════════════════════════════════════════════
// Public designs, unlocked for $29: checkout, fulfilment, and the page's data.
// Paid is decided by Stripe only: the webhook and the return from checkout
// both call fulfilDesignCheckout, which asks Stripe about the session.
// ═══════════════════════════════════════════════════════════════════════════

export const DESIGN_CHECKOUT_TYPE = "structure_design";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let _stripe: Stripe | null = null;
export function designStripe(): Stripe | null {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  _stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY, stripeConfig());
  return _stripe;
}

// ── Discount codes ───────────────────────────────────────────────────────
// Made in the Stripe dashboard (Product catalog → Coupons → a promotion
// code), so a new code needs no change here. Only codes tagged for these
// plans count: metadata plans = sheds-coops, on the promotion code or its
// coupon, so a coupon made for anything else in the account never
// discounts a design. Percent or dollar off, expiry and a redemption limit
// are all set (and enforced) in Stripe.

export const DESIGN_PROMO_TAG = { key: "plans", value: "sheds-coops" } as const;

export interface DesignPromo {
  /** The Stripe promotion code id, for the checkout's discounts */
  id: string;
  /** As the buyer should see it, e.g. SPRING10 */
  code: string;
  /** What the design costs with it, in cents (0 for a 100% code) */
  priceCents: number;
  /** "$10 off" / "25% off" */
  off: string;
}

/** Only letters, digits, - and _ can be part of a code */
export function cleanPromoCode(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) : "";
}

const tagged = (m: Stripe.Metadata | null | undefined) => m?.[DESIGN_PROMO_TAG.key]?.trim().toLowerCase() === DESIGN_PROMO_TAG.value;

/** The design's price with this code, or why it doesn't apply. Asks Stripe each time. */
export async function findDesignPromo(rawCode: unknown): Promise<{ ok: true; promo: DesignPromo } | { ok: false; error: string }> {
  const code = cleanPromoCode(rawCode);
  if (!code) return { ok: false, error: "Enter a code." };
  const stripe = designStripe();
  if (!stripe) return { ok: false, error: "Codes can't be checked right now. Try again later." };
  const invalid = { ok: false as const, error: "That code isn't valid." };
  // Stripe matches codes case-insensitively
  const { data } = await stripe.promotionCodes.list({ code, active: true, limit: 1, expand: ["data.promotion.coupon"] });
  const pc = data[0];
  const coupon = pc?.promotion?.coupon;
  if (!pc || !coupon || typeof coupon === "string" || !coupon.valid) return invalid;
  if (!tagged(pc.metadata) && !tagged(coupon.metadata)) return invalid;
  if (pc.expires_at && pc.expires_at * 1000 < Date.now()) return { ok: false, error: "That code has expired." };
  if (pc.max_redemptions !== null && pc.times_redeemed >= pc.max_redemptions) return { ok: false, error: "That code has been used up." };
  // A first-purchase-only code needs a Stripe customer, which this checkout doesn't make
  if (pc.restrictions?.first_time_transaction) return invalid;
  if (pc.restrictions?.minimum_amount && pc.restrictions.minimum_amount > DESIGN_UNLOCK_CENTS) return invalid;
  let off: number;
  let label: string;
  if (coupon.percent_off) {
    off = Math.round((DESIGN_UNLOCK_CENTS * coupon.percent_off) / 100);
    label = `${coupon.percent_off}% off`;
  } else if (coupon.amount_off && (coupon.currency ?? "usd").toLowerCase() === "usd") {
    off = coupon.amount_off;
    label = `$${(coupon.amount_off / 100).toFixed(coupon.amount_off % 100 ? 2 : 0)} off`;
  } else {
    return invalid;
  }
  return { ok: true, promo: { id: pc.id, code: pc.code, priceCents: Math.max(0, DESIGN_UNLOCK_CENTS - off), off: label } };
}

/** Paid, or settled by a 100%-off code (Stripe collects nothing and says so) */
export function designSessionSettled(s: { payment_status: string; status?: string | null }): boolean {
  return s.payment_status === "paid" || (s.payment_status === "no_payment_required" && s.status === "complete");
}

/** Mark a design paid if Stripe says this checkout was paid for it. True when it's paid. */
export async function fulfilDesignCheckout(sessionId: string, forToken?: string): Promise<boolean> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return false;
  const stripe = designStripe();
  if (!stripe) return false;
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const designId = session.metadata?.designId;
  if (session.metadata?.type !== DESIGN_CHECKOUT_TYPE || !designId || !designSessionSettled(session)) return false;
  const db = getServiceClient();
  const { data: row } = await db.from("structure_designs").select("id, token, status, name, spec, email").eq("id", designId).maybeSingle();
  if (!row || (forToken && row.token !== forToken)) return false;
  if (row.status === "paid") return true;
  // Keep the email given before checkout when Stripe has none
  const email = (session.customer_details?.email ?? session.customer_email ?? (row.email as string | null) ?? null)?.toLowerCase() ?? null;
  const paidAt = new Date().toISOString();
  const amountCents = session.amount_total ?? DESIGN_UNLOCK_CENTS;
  // Only the call that turns it paid (webhook or the return, whichever is first) sends the receipt
  const { data: turned, error } = await db
    .from("structure_designs")
    .update({ status: "paid", paid_at: paidAt, amount_cents: amountCents, stripe_session_id: session.id, ...(email ? { email } : {}) })
    .eq("id", row.id)
    .eq("status", "pending")
    .select("id");
  if (error) {
    console.error("[DesignUnlock] mark paid failed:", row.id, error.message);
    return false;
  }
  if (turned?.length && email) {
    const spec = parseSpec(row.spec);
    try {
      const { sendDesignUnlockedEmail } = await import("@/lib/emails/structureTemplates");
      const { projectHeadline } = await import("@/lib/structures/projects");
      await sendDesignUnlockedEmail(email, {
        name: row.name as string,
        kind: spec?.kind === "coop" ? "coop" : "shed",
        headline: spec ? projectHeadline(spec) : "",
        token: row.token as string,
        amountCents,
        paidAt,
      });
    } catch (err) {
      console.error("[DesignUnlock] receipt email failed:", row.id, err);
    }
  }
  return true;
}

export interface UnlockedDesign {
  token: string;
  name: string;
  spec: StructureSpec;
  paid: boolean;
}

export const loadDesign = cache(async (token: string): Promise<UnlockedDesign | null> => {
  if (!UUID_RE.test(token)) return null;
  const { data } = await getServiceClient().from("structure_designs").select("token, name, spec, status").eq("token", token).maybeSingle();
  if (!data) return null;
  // Designs saved before the run's clash checks are put right the same way
  const read = parseSpec(data.spec);
  const spec = read ? settledSpec(read) : null;
  return spec ? { token: data.token as string, name: data.name as string, spec, paid: data.status === "paid" } : null;
});
