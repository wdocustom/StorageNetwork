"use server";

// ═══════════════════════════════════════════════════════════════════════════
// TOTE PLAN ACCESS — the only door to a paid tote organizer plan
//
// /plans/build calls openTotePlan() with one of:
//   • sessionId  — first visit, straight from Stripe. Verifies payment,
//                  records the purchase (idempotent on stripe_session_id)
//                  and emails the permanent access link.
//   • token      — return visit from that email link.
//   • proDesign  — paid Pro installer or admin; re-checked server-side.
//                  Pro installers get the PDF plan only: the 3D guide comes
//                  with a purchased plan (admins keep it).
//   • leadId     — the installer assigned a lead that came from the plans
//                  designer ("have a pro build it"): the customer's exact
//                  design, read from the lead, for that installer only.
//
// Purchases also pass the device gate (@/lib/server/plan-device): a link
// opened on a device the buyer hasn't used comes back with `verify` and the
// page asks for the code emailed to the buyer.
//
// The design is always read from Stripe metadata or the purchase row,
// never trusted from the URL, and the full plan (shopping list, cut plan,
// steps) is only generated after access is established.
//
// All-Access (since Nov 12, 2026): every tote purchase opens with the full
// plan (3D guide + PDF), whatever tier the row records, and its link lets
// the buyer generate plans for more designs at no charge
// (createIncludedPlan). Those plans are rows of their own, with
// included_from pointing at the paid purchase.
// ═══════════════════════════════════════════════════════════════════════════

import { buildGuideScene } from "@/lib/server/guide-scene";
import Stripe from "stripe";
import { stripeConfig } from "@/lib/stripe/http";
import { getServiceClient } from "@/lib/supabase-server";
import { getAuthenticatedUser } from "@/lib/auth";
import { generateDIYPlan, type CompleteDIYPlan } from "@/app/actions/generate-plan";
import { checkDIYPlanAccess } from "@/app/actions/diy-plan-checkout";
import { PLAN_ROW_COLUMNS, bundleMiniSessionId, fulfilPlanSession, isFreshPurchase, type FulfilledRow } from "@/lib/server/plan-fulfilment";
import { checkPlanDevice } from "@/lib/server/plan-device";
import { recordPlanActivity } from "@/lib/server/plan-activity";
import type { PlanOpenVia } from "@/lib/plan-activity";
import {
  enforceActionRateLimit,
  RateLimitError,
} from "@/lib/server/action-rate-limit";
import { miniOwnerOffer } from "@/lib/plan-library";
import { LADDER_JIG_PLAN_ID, ladderJigHref, LADDER_JIG_PATH } from "@/lib/ladder-jig";
import {
  TOTE_PLAN_ALL_ACCESS_TIER,
  TOTE_PLAN_ID,
  TOTE_PLAN_MINI,
  isTotePlanProduct,
  planIdForDesign,
  TOTE_PLAN_LIMITS,
  decodeTotePlanDesign,
  encodeTotePlanDesign,
  isTotePlanTier,
  parseTotePlanDesign,
  type TotePlanDesign,
  type TotePlanTier,
} from "@/lib/tote-plans";

let _stripe: Stripe | null = null;
function getStripe(): Stripe {
  if (!_stripe) _stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, stripeConfig());
  return _stripe;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OpenTotePlanInput =
  | { sessionId: string }
  | { token: string; upgradeSessionId?: string }
  | { proDesign: unknown }
  | { leadId: string };

export type OpenTotePlanResult =
  | {
      ok: true;
      tier: TotePlanTier;
      design: TotePlanDesign;
      plan: CompleteDIYPlan;
      /** Permanent access token — absent for Pro/admin access */
      token?: string;
      /** Buyer email — present on the first visit so the page can confirm it */
      emailSentTo?: string;
      /** First visit from checkout: what Stripe charged, in cents (Meta Purchase value) */
      paidCents?: number;
      /** First visit from checkout, bundle: the Mini Tote Rack Plans' access token */
      bundleMiniToken?: string;
      /** Buyer's first name (from checkout) — the PDF cover says "Designed for …" */
      firstName?: string;
      /** Buyer email + order ref, stamped on every PDF page (purchases only) */
      license?: { email: string; order: string };
      access: "purchase" | "pro" | "admin" | "installer";
      /** Ladder jig link: their own jig plans if bought, else the $5 owner offer (purchases only) */
      jig?: { owned: boolean; href: string };
      /** 27-gallon buyers without the Mini plans: the mini designer at the owner price */
      miniOffer?: { href: string; price: number };
    }
  | {
      ok: false;
      error: string;
      /** Set when the link is fine but this device needs the emailed code */
      verify?: { token: string; emailHint: string };
    };

interface PurchaseRow {
  access_token: string;
  email: string;
  tier: string | null;
  build_config: unknown;
  plan_id: string;
  customer_name: string | null;
  /** All-Access: the paid purchase this free plan was built under */
  included_from: string | null;
}

const PURCHASE_COLUMNS = "access_token, email, tier, build_config, plan_id, customer_name, included_from";

/** "Skyler Camacho" → "Skyler"; null when there's nothing usable. */
function firstNameOf(name: string | null | undefined): string | undefined {
  const first = name?.trim().split(/\s+/)[0];
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : undefined;
}

async function buildResult(
  row: PurchaseRow,
  extras: { emailSentTo?: string } = {},
): Promise<OpenTotePlanResult> {
  // build_config is a design ({units, name}) or, for purchases made before
  // multi-unit plans, a single unit config — parseTotePlanDesign reads both.
  const design = parseTotePlanDesign(row.build_config);
  if (!isTotePlanProduct(row.plan_id) || !design || !isTotePlanTier(row.tier)) {
    return { ok: false, error: "This link isn't for a tote organizer plan." };
  }
  // Mini plans are their own product; the ladder jig marks 2×4 rails only.
  const mini = row.plan_id === TOTE_PLAN_MINI.id;
  const plan = await generateDIYPlan(design);
  const owned = (planId: string) =>
    getServiceClient().from("public_plan_purchases").select("access_token").eq("email", row.email).eq("plan_id", planId).limit(1).maybeSingle();
  const [{ data: jigRow }, { data: miniRow }] = mini
    ? [{ data: null }, { data: null }]
    : await Promise.all([owned(LADDER_JIG_PLAN_ID), owned(TOTE_PLAN_MINI.id)]);
  return {
    ok: true,
    // All-Access: every tote plan opens with the 3D guide and the PDF,
    // including ones bought as "pdf" before Nov 12, 2026.
    tier: TOTE_PLAN_ALL_ACCESS_TIER,
    design,
    plan,
    token: row.access_token,
    firstName: firstNameOf(row.customer_name),
    license: { email: row.email, order: orderRef(row.access_token) },
    access: "purchase",
    ...(mini
      ? {}
      : {
          jig: jigRow
            ? { owned: true, href: `${LADDER_JIG_PATH}?token=${jigRow.access_token}` }
            : { owned: false, href: ladderJigHref(row.access_token) },
          ...(miniRow ? {} : { miniOffer: miniOwnerOffer(row.access_token) }),
        }),
    ...extras,
  };
}

/** Short order reference for the PDF footer, e.g. "SN-3F9A2C1B". */
function orderRef(token: string): string {
  return `SN-${token.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

async function findByToken(token: string): Promise<PurchaseRow | null> {
  if (!UUID_RE.test(token)) return null;
  const { data } = await getServiceClient()
    .from("public_plan_purchases")
    .select(PURCHASE_COLUMNS)
    .eq("access_token", token)
    .maybeSingle();
  return (data as PurchaseRow | null) ?? null;
}

export async function openTotePlan(input: OpenTotePlanInput): Promise<OpenTotePlanResult> {
  try {
    const result =
      "proDesign" in input
        ? await openForPro(input.proDesign)
        : "leadId" in input
          ? await openForLeadInstaller(input.leadId)
          : "sessionId" in input
            ? await openFromCheckout(input.sessionId)
            : await openFromToken(input.token, input.upgradeSessionId);
    // The 3D guide comes with a purchase (admins too). Pro installers and
    // lead installers get the PDF plan; its scenes never leave the server.
    return result.ok && result.tier === "interactive" ? withGuideScenes(result) : result;
  } catch (err) {
    console.error("[TotePlanAccess]", err);
    return { ok: false, error: "We couldn't load your plan. Please try again." };
  }
}

async function openForPro(rawDesign: unknown): Promise<OpenTotePlanResult> {
  const access = await checkDIYPlanAccess();
  if (!access.hasFreeAccess || !access.reason) {
    return { ok: false, error: "Sign in with a Pro account to use included plans." };
  }
  const design = parseTotePlanDesign(rawDesign);
  if (!design) {
    return {
      ok: false,
      error: `Plans cover up to ${TOTE_PLAN_LIMITS.maxUnits} standard tote units, each up to ${TOTE_PLAN_LIMITS.maxCols} wide × ${TOTE_PLAN_LIMITS.maxRows} tall.`,
    };
  }
  const plan = await generateDIYPlan(design);
  // Pro includes the PDF plan; the 3D guide is bought like anyone else's
  return { ok: true, tier: access.reason === "admin" ? "interactive" : "pdf", design, plan, access: access.reason };
}

/** The customer's design on a lead, for the installer the lead is assigned to (or an admin). */
async function openForLeadInstaller(leadId: string): Promise<OpenTotePlanResult> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, error: "Sign in to your installer account to open this plan." };
  if (!/^[0-9a-f-]{36}$/i.test(leadId)) return { ok: false, error: "Job not found." };
  const db = getServiceClient();
  const [{ data: lead }, { data: profile }] = await Promise.all([
    db.from("leads").select("installer_id, plan_design, plan_design_name").eq("id", leadId).maybeSingle(),
    db.from("profiles").select("is_admin").eq("id", user.id).maybeSingle(),
  ]);
  const isAdmin = profile?.is_admin === true;
  if (!lead || (lead.installer_id !== user.id && !isAdmin)) return { ok: false, error: "Job not found." };
  const design = decodeTotePlanDesign(lead.plan_design as string | null, lead.plan_design_name as string | null);
  if (!design) return { ok: false, error: "This job didn't come from the plans designer, so it has no plan." };
  const plan = await generateDIYPlan(design);
  const asAdmin = isAdmin && lead.installer_id !== user.id;
  // The installer gets the customer's PDF plan; the 3D guide comes with a purchase
  return { ok: true, tier: asAdmin ? "interactive" : "pdf", design, plan, access: asAdmin ? "admin" : "installer" };
}


async function openFromCheckout(sessionId: string): Promise<OpenTotePlanResult> {
  // The webhook usually records the purchase first; either way the row is
  // made once and the email sent once (plan-fulfilment).
  let row = await purchaseBySession(sessionId);
  let email: string;
  let paidCents: number | null = null;
  if (row) {
    email = row.email;
  } else {
    const session = await getStripe().checkout.sessions.retrieve(sessionId);
    paidCents = session.amount_total;
    if (session.payment_status !== "paid" || (session.metadata?.type !== "diy_plan" && session.metadata?.type !== "mini_plan")) {
      return { ok: false, error: "We couldn't confirm that payment." };
    }
    const done = await fulfilPlanSession(session);
    if (!done.ok) return done;
    row = done.row;
    email = done.email;
  }
  // Back from paying, with the session id, shortly after: this is the buyer's
  // device — remember it. Later visits with the id go through the code check.
  if (!isFreshPurchase(row)) return gated(row as PurchaseRow);
  await checkPlanDevice(email, { trusted: true });
  const result = await buildResult(row as PurchaseRow, { emailSentTo: email });
  if (result.ok) await recordOpen(row as PurchaseRow, "checkout");
  if (result.ok) {
    paidCents ??= await checkoutAmount(sessionId);
    if (paidCents !== null) result.paidCents = paidCents;
    const mini = await bundleMiniToken(sessionId);
    if (mini) result.bundleMiniToken = mini;
  }
  return result;
}

/** The mini granted with a bundle checkout, if any (plan-fulfilment). */
async function bundleMiniToken(sessionId: string): Promise<string | null> {
  try {
    const { data } = await getServiceClient().from("public_plan_purchases").select("access_token").eq("stripe_session_id", bundleMiniSessionId(sessionId)).maybeSingle();
    return (data as { access_token: string } | null)?.access_token ?? null;
  } catch {
    return null;
  }
}

/** What the checkout charged (logged when the session was created). */
async function checkoutAmount(sessionId: string): Promise<number | null> {
  try {
    const { data } = await getServiceClient().from("plan_checkout_starts").select("amount_cents").eq("stripe_session_id", sessionId).maybeSingle();
    return typeof data?.amount_cents === "number" ? data.amount_cents : null;
  } catch {
    return null;
  }
}

async function purchaseBySession(sessionId: string): Promise<FulfilledRow | null> {
  const { data } = await getServiceClient()
    .from("public_plan_purchases")
    .select(PLAN_ROW_COLUMNS)
    .eq("stripe_session_id", sessionId)
    .maybeSingle();
  return (data as FulfilledRow | null) ?? null;
}

async function openFromToken(token: string, upgradeSessionId?: string): Promise<OpenTotePlanResult> {
  const row = await findByToken(token);
  if (!row) return { ok: false, error: "This link is invalid or has expired." };
  const device = await checkPlanDevice(row.email);
  if (!device.ok) return needsCode(row, device.emailHint);

  // A PDF → guide upgrade paid before All-Access: record it (the plan
  // opens with full access either way).
  if (upgradeSessionId && row.tier === "pdf") await applyUpgrade(row, upgradeSessionId);
  const result = await buildResult(row);
  if (result.ok) await recordOpen(row, "link");
  return result;
}

/** A buyer opened one of their plans (who, which plan, how). */
async function recordOpen(row: PurchaseRow, via: PlanOpenVia): Promise<void> {
  await recordPlanActivity(row, "open", { detail: via });
}

async function needsCode(row: PurchaseRow, emailHint: string): Promise<OpenTotePlanResult> {
  await recordPlanActivity(row, "open_needs_code");
  return {
    ok: false,
    error: "Confirm it's you to open these plans on this device.",
    verify: { token: row.access_token, emailHint },
  };
}

/**
 * A reload of the Stripe return URL. Only the first load (the buyer's own
 * device, straight from paying) is trusted; after that a session id is
 * just another link.
 */
async function gated(row: PurchaseRow): Promise<OpenTotePlanResult> {
  const device = await checkPlanDevice(row.email);
  if (!device.ok) return needsCode(row, device.emailHint);
  const result = await buildResult(row);
  if (result.ok) await recordOpen(row, "checkout_reload");
  return result;
}

async function applyUpgrade(row: PurchaseRow, upgradeSessionId: string): Promise<void> {
  const session = await getStripe().checkout.sessions.retrieve(upgradeSessionId);
  if (
    session.payment_status !== "paid" ||
    session.metadata?.type !== "diy_plan_upgrade" ||
    session.metadata?.access_token !== row.access_token
  ) {
    return;
  }
  const { error } = await getServiceClient()
    .from("public_plan_purchases")
    .update({
      tier: "interactive",
      upgraded_at: new Date().toISOString(),
      upgrade_stripe_session_id: upgradeSessionId,
    })
    .eq("access_token", row.access_token)
    .eq("tier", "pdf");
  if (error) console.error("[TotePlanAccess] Upgrade update failed:", error);
}

// ═══════════════════════════════════════════════════════════════════════════
// All-Access: more plans, included
// ═══════════════════════════════════════════════════════════════════════════

export type AllAccessResult =
  | { ok: true; emailHint: string }
  | { ok: false; error: string; notOwned?: boolean; verify?: { token: string; emailHint: string } };

function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  return domain ? `${user.slice(0, 2)}•••@${domain}` : "your email";
}

/**
 * The purchase behind an access link that unlocks `planId` (All-Access, or
 * Mini Tote Rack Plans) on this device. The link may be for the other
 * product: the same email's purchase of `planId` counts. `notOwned` = a
 * real plan link whose email hasn't bought `planId`.
 */
async function allAccessRow(
  token: string,
  planId: string = TOTE_PLAN_ID,
): Promise<{ row: PurchaseRow } | { error: string; notOwned?: boolean; verify?: { token: string; emailHint: string } }> {
  const link = await findByToken(token);
  if (!link || !isTotePlanProduct(link.plan_id)) return { error: "This link isn't for a tote organizer plan." };
  const device = await checkPlanDevice(link.email);
  if (!device.ok) {
    return {
      error: "Confirm it's you to use your plans on this device.",
      verify: { token: link.access_token, emailHint: device.emailHint },
    };
  }
  if (link.plan_id === planId) return { row: link };
  const { data } = await getServiceClient()
    .from("public_plan_purchases")
    .select(PURCHASE_COLUMNS)
    .eq("email", link.email)
    .eq("plan_id", planId)
    .order("purchased_at", { ascending: true })
    .limit(1);
  const owned = ((data as PurchaseRow[] | null) ?? [])[0];
  if (!owned) {
    return {
      error: planId === TOTE_PLAN_MINI.id ? "Your plans don't include Mini Tote Rack Plans yet." : "Your plans don't include the 27-gallon tote racks yet.",
      notOwned: true,
    };
  }
  return { row: owned };
}

/**
 * Does this link unlock free plans for this product? (The designer asks
 * before showing "Generate — included".) `product: "mini"` asks about Mini
 * Tote Rack Plans; `bigOwner` then says whether the link's email owns the
 * 27-gal All-Access plans (the mini owner price).
 */
export async function checkAllAccess(token: string, product?: "mini"): Promise<AllAccessResult> {
  try {
    const found = await allAccessRow(token, product === "mini" ? TOTE_PLAN_MINI.id : TOTE_PLAN_ID);
    if ("error" in found) return { ok: false, ...found };
    return { ok: true, emailHint: maskEmail(found.row.email) };
  } catch (err) {
    console.error("[TotePlanAccess] checkAllAccess:", err);
    return { ok: false, error: "We couldn't check your plans. Please try again." };
  }
}

export type IncludedPlanResult =
  | { ok: true; token: string }
  | { ok: false; error: string; verify?: { token: string; emailHint: string } };

/**
 * "Build another plan": a plan for a new design, at no charge, for anyone
 * whose link is a tote plan purchase. The new plan is its own row (own
 * access link, same email), so it shows up in My Builds and opens like any
 * other. Asking twice for the same design returns the plan already made.
 */
export async function createIncludedPlan(token: string, rawDesign: unknown): Promise<IncludedPlanResult> {
  try {
    await enforceActionRateLimit({
      action: "tote-plan-included",
      limit: 30,
      window: "1 h",
      identify: "user-or-ip",
    });
  } catch (err) {
    if (err instanceof RateLimitError) return { ok: false, error: err.message };
    throw err;
  }

  try {
    const design = parseTotePlanDesign(rawDesign);
    if (!design) {
      return {
        ok: false,
        error: `Plans cover up to ${TOTE_PLAN_LIMITS.maxUnits} standard tote units, each up to ${TOTE_PLAN_LIMITS.maxCols} wide × ${TOTE_PLAN_LIMITS.maxRows} tall.`,
      };
    }
    // A mini design needs Mini Tote Rack Plans; anything else needs All-Access.
    const planId = planIdForDesign(design);
    const found = await allAccessRow(token, planId);
    if ("error" in found) return { ok: false, error: found.error, ...(found.verify ? { verify: found.verify } : {}) };
    const { row } = found;
    const db = getServiceClient();

    // Same design already in their plans? Open that one.
    const wanted = encodeTotePlanDesign(design);
    const { data: owned } = await db
      .from("public_plan_purchases")
      .select("access_token, build_config")
      .eq("email", row.email)
      .eq("plan_id", planId);
    for (const o of (owned ?? []) as { access_token: string; build_config: unknown }[]) {
      const d = parseTotePlanDesign(o.build_config);
      if (d && encodeTotePlanDesign(d) === wanted) return { ok: true, token: o.access_token };
    }

    const { data: inserted, error } = await db
      .from("public_plan_purchases")
      .insert({
        email: row.email,
        plan_id: planId,
        tier: TOTE_PLAN_ALL_ACCESS_TIER,
        build_config: design,
        // NOT NULL and unique; included plans have no Stripe session.
        stripe_session_id: `included_${crypto.randomUUID()}`,
        customer_name: row.customer_name,
        // Nothing to email: it opens right away and lives in My Builds.
        email_sent: true,
        included_from: row.included_from ?? row.access_token,
      })
      .select("access_token")
      .single();
    if (error || !inserted) {
      console.error("[TotePlanAccess] Included plan insert failed:", error);
      return { ok: false, error: "We couldn't create that plan. Please try again." };
    }
    await recordPlanActivity(
      { access_token: inserted.access_token as string, email: row.email, plan_id: planId },
      "included_plan",
      { detail: design.name ?? `${design.units.length} unit${design.units.length === 1 ? "" : "s"}` },
    );
    return { ok: true, token: inserted.access_token as string };
  } catch (err) {
    console.error("[TotePlanAccess] createIncludedPlan:", err);
    return { ok: false, error: "We couldn't create that plan. Please try again." };
  }
}

/**
 * Attach each module type's 3D build guide, computed here on the server, now
 * that access is confirmed. The browser renders it as given: the build rules
 * behind it never ship to the client (lib/server/guide-scene.ts).
 */
function withGuideScenes<T extends Extract<OpenTotePlanResult, { ok: true }>>(result: T): T {
  if (!result.plan.moduleTypes?.length) return result;
  return {
    ...result,
    plan: {
      ...result.plan,
      moduleTypes: result.plan.moduleTypes.map((t) => ({
        ...t,
        guide: buildGuideScene({
          cols: t.cols,
          rows: t.rows,
          toteType: t.toteType,
          hasWheels: t.hasWheels,
          hasTop: t.hasTop,
          sideways: t.sideways,
          rails: "2x4",
        }),
      })),
    },
  };
}
