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

/** Mark a design paid if Stripe says this checkout was paid for it. True when it's paid. */
export async function fulfilDesignCheckout(sessionId: string, forToken?: string): Promise<boolean> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return false;
  const stripe = designStripe();
  if (!stripe) return false;
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const designId = session.metadata?.designId;
  if (session.metadata?.type !== DESIGN_CHECKOUT_TYPE || !designId || session.payment_status !== "paid") return false;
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
