import Stripe from "stripe";
import { stripeConfig } from "@/lib/stripe/http";
import { getServiceClient } from "@/lib/supabase-server";
import { checkTransferEligibility } from "@/lib/stripe/cross-border";
import { subscriptionAllowsLive } from "@/lib/tote-business";
import { mapSubscriptionStatus } from "@/lib/server/tote-business-billing";
import { NETWORK_PAYOUT_HOLD_DAYS, networkLocationName } from "@/lib/tote-network";

// ═══════════════════════════════════════════════════════════════════════════
// Tote rental networks, server side (see migration 205 and lib/tote-network):
//   syncNetworkBranding       the parent's brand onto every location
//   mirrorNetworkPlan         the parent's plan status onto covered locations
//   syncNetworkSeats          Stripe quantity = covered locations
//   syncToteNetworkSubscription  webhook: Stripe → tote_networks (+ mirror)
//   recordCollectedCut        a card booking paid: hold the parent's cut
//   recordOwedCut             a booking confirmed without the full cut on it
//   voidBookingCuts           a booking cancelled: void (or reverse) the cut
//   processDueNetworkPayouts  pay held cuts to the parent (cron + dashboard)
// ═══════════════════════════════════════════════════════════════════════════

const db = () => getServiceClient();

let _stripe: Stripe | null = null;
export function networkStripe(): Stripe | null {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  _stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY, stripeConfig());
  return _stripe;
}

const now = () => new Date().toISOString();

// ── Branding ─────────────────────────────────────────────────────────────

/**
 * The parent's name, logo, color and website onto its locations ("Acme Totes
 * Dallas"). Locations run as own-brand storefronts; they can't change these.
 */
export async function syncNetworkBranding(networkId: string, onlyBusinessId?: string): Promise<void> {
  const { data: net } = await db().from("tote_networks").select("name, logo_url, brand_color, website_url").eq("id", networkId).maybeSingle();
  if (!net) return;
  let q = db().from("tote_businesses").select("id, network_location").eq("network_id", networkId);
  if (onlyBusinessId) q = q.eq("id", onlyBusinessId);
  const { data: locations } = await q;
  for (const loc of locations ?? []) {
    const { error } = await db()
      .from("tote_businesses")
      .update({
        plan: "own_brand",
        name: networkLocationName(net.name as string, loc.network_location as string | null),
        logo_url: net.logo_url,
        brand_color: net.brand_color,
        website_url: net.website_url,
        updated_at: now(),
      })
      .eq("id", loc.id);
    if (error) console.error("[ToteNetworks] branding sync failed:", loc.id, error.message);
  }
}

// ── The plan for covered locations ───────────────────────────────────────

/**
 * Covered locations take the parent's plan status, so "paid up" checks work
 * as for any business. A lapsed parent plan takes covered sites offline,
 * unless a location is on per-booking pricing.
 */
export async function mirrorNetworkPlan(networkId: string, onlyBusinessId?: string): Promise<void> {
  const { data: net } = await db().from("tote_networks").select("subscription_status").eq("id", networkId).maybeSingle();
  if (!net) return;
  const status = (net.subscription_status as string) ?? "none";
  let q = db().from("tote_businesses").select("id, status").eq("network_id", networkId).eq("network_covers_plan", true);
  if (onlyBusinessId) q = q.eq("id", onlyBusinessId);
  const { data: covered } = await q;
  for (const b of covered ?? []) {
    const update: Record<string, unknown> = { subscription_status: status, billing: "monthly", updated_at: now() };
    if (!subscriptionAllowsLive(status) && b.status === "live") update.status = "draft";
    await db().from("tote_businesses").update(update).eq("id", b.id);
  }
}

/** How many locations the parent pays for. */
export async function coveredCount(networkId: string): Promise<number> {
  const { count } = await db().from("tote_businesses").select("id", { count: "exact", head: true }).eq("network_id", networkId).eq("network_covers_plan", true);
  return count ?? 0;
}

/** Keep the parent's subscription quantity at its covered locations (prorated). */
export async function syncNetworkSeats(networkId: string): Promise<void> {
  const stripe = networkStripe();
  if (!stripe) return;
  const { data: net } = await db().from("tote_networks").select("stripe_subscription_id, subscription_status").eq("id", networkId).maybeSingle();
  if (!net?.stripe_subscription_id || !subscriptionAllowsLive(net.subscription_status as string)) return;
  try {
    const sub = await stripe.subscriptions.retrieve(net.stripe_subscription_id as string);
    const item = sub.items.data[0];
    const want = await coveredCount(networkId);
    if (item && item.quantity !== want) {
      await stripe.subscriptions.update(sub.id, {
        items: [{ id: item.id, quantity: want }],
        proration_behavior: "create_prorations",
      });
    }
  } catch (err) {
    console.error("[ToteNetworks] seat sync failed:", networkId, err);
  }
}

/** Webhook: the parent's subscription changed. */
export async function syncToteNetworkSubscription(sub: Stripe.Subscription): Promise<void> {
  const networkId = sub.metadata?.toteNetworkId;
  if (!networkId) return;
  const { error } = await db()
    .from("tote_networks")
    .update({
      subscription_status: mapSubscriptionStatus(sub.status),
      stripe_subscription_id: sub.id,
      stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer?.id,
      updated_at: now(),
    })
    .eq("id", networkId);
  if (error) console.error("[ToteNetworks] subscription sync failed:", networkId, error.message);
  await mirrorNetworkPlan(networkId);
}

// ── The cut on each booking ──────────────────────────────────────────────

/** A card booking was paid: the cut that rode on it waits out the hold, then goes to the parent. */
export async function recordCollectedCut(bookingId: string, paymentIntentId: string | null): Promise<void> {
  const { data: b } = await db()
    .from("tote_business_bookings")
    .select("id, business_id, network_id, network_collected_cents, price_cents")
    .eq("id", bookingId)
    .maybeSingle();
  if (!b?.network_id || !((b.network_collected_cents as number) > 0)) return;
  const due = new Date(Date.now() + NETWORK_PAYOUT_HOLD_DAYS * 86_400_000).toISOString();
  const { error } = await db()
    .from("tote_network_earnings")
    .upsert(
      {
        network_id: b.network_id,
        business_id: b.business_id,
        booking_id: b.id,
        kind: "collected",
        amount_cents: b.network_collected_cents,
        booking_cents: b.price_cents,
        status: "held",
        payment_intent_id: paymentIntentId,
        due_at: due,
      },
      { onConflict: "booking_id,kind", ignoreDuplicates: true },
    );
  if (error) console.error("[ToteNetworks] record cut failed:", bookingId, error.message);
}

/** A booking was confirmed: any of the cut that didn't ride on a card payment is owed. */
export async function recordOwedCut(bookingId: string): Promise<void> {
  const { data: b } = await db()
    .from("tote_business_bookings")
    .select("id, business_id, network_id, network_cut_cents, network_collected_cents, payment_status, price_cents")
    .eq("id", bookingId)
    .maybeSingle();
  if (!b?.network_id) return;
  const collected = b.payment_status === "paid" ? ((b.network_collected_cents as number) ?? 0) : 0;
  const owed = ((b.network_cut_cents as number) ?? 0) - collected;
  if (owed <= 0) return;
  const { error } = await db()
    .from("tote_network_earnings")
    .upsert(
      { network_id: b.network_id, business_id: b.business_id, booking_id: b.id, kind: "owed", amount_cents: owed, booking_cents: b.price_cents, status: "owed" },
      { onConflict: "booking_id,kind", ignoreDuplicates: true },
    );
  if (error) console.error("[ToteNetworks] record owed failed:", bookingId, error.message);
}

/**
 * A booking was cancelled (and refunded, application fee included): nothing
 * is owed and a held cut is void. A cut already paid to the parent is
 * reversed from the parent's Stripe balance.
 */
export async function voidBookingCuts(bookingId: string): Promise<void> {
  const { data: rows } = await db().from("tote_network_earnings").select("id, status, stripe_transfer_id").eq("booking_id", bookingId);
  for (const r of rows ?? []) {
    if (r.status === "void") continue;
    if (r.status === "paid" && r.stripe_transfer_id) {
      const stripe = networkStripe();
      try {
        if (!stripe) throw new Error("Stripe isn't configured");
        await stripe.transfers.createReversal(r.stripe_transfer_id as string, {}, { idempotencyKey: `tote-network-reverse-${r.id}` });
      } catch (err) {
        console.error("[ToteNetworks] reversal failed:", r.id, err);
        await db()
          .from("tote_network_earnings")
          .update({ last_error: `reversal failed: ${err instanceof Error ? err.message : "unknown"}`.slice(0, 300), updated_at: now() })
          .eq("id", r.id);
        continue;
      }
    }
    // A row mid-payout is left to the payout pass, which re-checks the booking.
    if (r.status === "processing") continue;
    await db().from("tote_network_earnings").update({ status: "void", updated_at: now() }).eq("id", r.id);
  }
}

// ── Paying the parent ────────────────────────────────────────────────────

export interface NetworkPayoutResult {
  paid: number;
  held: number;
  voided: number;
}

/**
 * Pay every held cut past its hold to its parent's Stripe account. Claims
 * each row (held → processing) so two passes can't both pay it; anything
 * that stops a transfer puts it back to held with the reason.
 */
export async function processDueNetworkPayouts(opts: { networkIds?: string[]; limit?: number } = {}): Promise<NetworkPayoutResult> {
  const result: NetworkPayoutResult = { paid: 0, held: 0, voided: 0 };
  const stripe = networkStripe();
  if (!stripe) return result;
  let q = db()
    .from("tote_network_earnings")
    .select("id")
    .eq("status", "held")
    .lte("due_at", now())
    .order("due_at")
    .limit(opts.limit ?? 100);
  if (opts.networkIds?.length) q = q.in("network_id", opts.networkIds);
  const { data: due } = await q;

  for (const row of due ?? []) {
    const { data: claimed } = await db()
      .from("tote_network_earnings")
      .update({ status: "processing", updated_at: now() })
      .eq("id", row.id)
      .eq("status", "held")
      .select("id, network_id, booking_id, amount_cents, currency, payment_intent_id")
      .maybeSingle();
    if (!claimed) continue;
    const backToHeld = async (reason: string) => {
      await db().from("tote_network_earnings").update({ status: "held", last_error: reason.slice(0, 300), updated_at: now() }).eq("id", claimed.id);
      result.held++;
    };
    try {
      const { data: booking } = await db().from("tote_business_bookings").select("status, payment_status").eq("id", claimed.booking_id).maybeSingle();
      if (!booking || booking.status === "cancelled" || booking.payment_status === "refunded") {
        await db().from("tote_network_earnings").update({ status: "void", updated_at: now() }).eq("id", claimed.id);
        result.voided++;
        continue;
      }
      const { data: net } = await db().from("tote_networks").select("owner_id, name").eq("id", claimed.network_id).maybeSingle();
      const { data: owner } = net ? await db().from("profiles").select("stripe_account_id").eq("id", net.owner_id).maybeSingle() : { data: null };
      const account = owner?.stripe_account_id as string | null;
      if (!account) {
        await backToHeld("the network hasn't connected Stripe for payouts");
        continue;
      }
      const eligible = await checkTransferEligibility(stripe, account, (claimed.currency as string) || "usd");
      if (!eligible.ok) {
        await backToHeld(eligible.detail);
        continue;
      }
      const transfer = await stripe.transfers.create(
        {
          amount: claimed.amount_cents as number,
          currency: (claimed.currency as string) || "usd",
          destination: account,
          ...(claimed.payment_intent_id ? { transfer_group: claimed.payment_intent_id as string } : {}),
          description: `Network cut: ${net?.name ?? "network"}, booking ${String(claimed.booking_id).slice(0, 8)}`,
          metadata: { tote_network_earning_id: claimed.id as string, booking_id: String(claimed.booking_id) },
        },
        { idempotencyKey: `tote-network-earning-${claimed.id}` },
      );
      await db()
        .from("tote_network_earnings")
        .update({ status: "paid", stripe_transfer_id: transfer.id, paid_at: now(), last_error: null, updated_at: now() })
        .eq("id", claimed.id);
      result.paid++;
    } catch (err) {
      await backToHeld(err instanceof Error ? err.message : "transfer failed");
    }
  }
  return result;
}
