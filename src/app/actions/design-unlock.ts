"use server";

import { getServiceClient } from "@/lib/supabase-server";
import { DESIGN_CHECKOUT_TYPE, designStripe, findDesignPromo, type DesignPromo } from "@/lib/server/design-unlock";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { DESIGN_UNLOCK_CENTS } from "@/lib/structures/design-unlock";
import { projectHeadline } from "@/lib/structures/projects";
import { parseSpec } from "@/lib/structures/spec";
import { RUN_CONFLICT_ERROR, settledSpec } from "@/lib/structures/settle";

// ═══════════════════════════════════════════════════════════════════════════
// Unlock a public design for $29: keep a copy of it, then off to Stripe
// checkout. Paid comes back through fulfilDesignCheckout (lib/server).
// ═══════════════════════════════════════════════════════════════════════════

/** The unlock dialog's "Have a code?": the price with it, checked with Stripe. */
export async function checkDesignPromo(rawCode: unknown): Promise<{ ok: true; code: string; priceCents: number; off: string } | { ok: false; error: string }> {
  try {
    await enforceActionRateLimit({ action: "design-promo-check", limit: 20, window: "10 m", identify: "ip" });
  } catch (err) {
    if (err instanceof RateLimitError) return { ok: false, error: err.message };
    throw err;
  }
  try {
    const got = await findDesignPromo(rawCode);
    return got.ok ? { ok: true, code: got.promo.code, priceCents: got.promo.priceCents, off: got.promo.off } : got;
  } catch (err) {
    console.error("[DesignUnlock] code check failed:", err);
    return { ok: false, error: "We couldn't check that code. Try again." };
  }
}

export async function startDesignUnlock(input: { spec: unknown; email?: string | null; promo?: string | null }): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const read = parseSpec(input.spec);
  if (!read) return { ok: false, error: "The design couldn't be read. Reload the page and try again." };
  const spec = settledSpec(read);
  if (!spec) return { ok: false, error: RUN_CONFLICT_ERROR };
  const email = input.email?.trim().toLowerCase() || null;
  if (email && (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return { ok: false, error: "That email doesn't look right." };
  const stripe = designStripe();
  if (!stripe) return { ok: false, error: "Payments aren't set up yet. Please try again later." };
  // A code is checked again here: the price comes from Stripe, never the page
  let promo: DesignPromo | null = null;
  if (input.promo) {
    const got = await findDesignPromo(input.promo).catch(() => ({ ok: false as const, error: "We couldn't check that code. Try again." }));
    if (!got.ok) return got;
    promo = got.promo;
  }

  const name = (spec.name?.trim() || projectHeadline(spec)).slice(0, 120);
  const db = getServiceClient();
  const { data: row, error } = await db.from("structure_designs").insert({ name, spec, email }).select("id, token").single();
  if (error || !row) {
    console.error("[DesignUnlock] save failed:", error?.message);
    return { ok: false, error: "Couldn't save your design. Try again." };
  }

  const { getAppUrl } = await import("@/lib/url-helper");
  const base = getAppUrl();
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    ...(email ? { customer_email: email } : {}),
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: DESIGN_UNLOCK_CENTS,
          product_data: { name: `${spec.kind === "coop" ? "Coop" : "Shed"} design: ${name}`, description: "A link to share it in 3D, and a PDF with 3D views, every choice and the priced materials list" },
        },
      },
    ],
    ...(promo ? { discounts: [{ promotion_code: promo.id }] } : {}),
    metadata: { type: DESIGN_CHECKOUT_TYPE, designId: row.id as string, ...(promo ? { promo_code: promo.code } : {}) },
    success_url: `${base}/designs/${row.token}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/plans/structures`,
  });
  if (!session.url) return { ok: false, error: "Couldn't open checkout. Try again." };
  await db.from("structure_designs").update({ stripe_session_id: session.id }).eq("id", row.id);
  return { ok: true, url: session.url };
}
