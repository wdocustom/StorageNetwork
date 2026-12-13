import "server-only";

import { getServiceClient } from "@/lib/supabase-server";
import type { ActivityOwner } from "@/lib/server/plan-activity";
import { parseSpec } from "@/lib/structures/spec";
import { projectHeadline } from "@/lib/structures/projects";
import { purchasedPlanHref } from "@/lib/builder/store";

// ═══════════════════════════════════════════════════════════════════════════
// DIY PLAN BUYERS — one buyer across every kind of purchase
//
// A guest buyer has no account: every purchase is a link with its own
// token, emailed to them. Purchases live in three tables:
//
//   public_plan_purchases   tote racks, Mini, the ladder jig, the chair
//                           (access_token; /plans/build, /plans/access, jig page)
//   structure_designs       $29 shed and coop designs (token; /designs/<token>)
//   builder_plan_purchases  Custom Builder plans (access_token; /plans/builder/plan)
//
// Any one of a buyer's links says who they are (their email); My Builds
// lists everything bought with that email, each item opening with its own
// link, so a link never grants more than its own purchase does. My Builds
// (app/actions/plan-library) is the list; the resend route emails it.
// ═══════════════════════════════════════════════════════════════════════════

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PurchaseSource = "plan" | "design" | "builder";

export interface PlanBuyer {
  /** As stored on the purchase the link belongs to */
  email: string;
  source: PurchaseSource;
  /** For plan activity, when the link is a public_plan_purchases one (the only kind it records) */
  owner: ActivityOwner | null;
}

/** Who a purchase link belongs to, whichever kind of purchase it is; null for an unknown or unpaid link. */
export async function buyerByToken(token: unknown): Promise<PlanBuyer | null> {
  if (typeof token !== "string" || !UUID_RE.test(token)) return null;
  const db = getServiceClient();

  const { data: plan } = await db.from("public_plan_purchases").select("access_token, email, plan_id").eq("access_token", token).maybeSingle();
  if (plan?.email) return { email: plan.email as string, source: "plan", owner: plan as ActivityOwner };

  // A design is a purchase once paid; before that its link only shows the locked design
  const { data: design } = await db.from("structure_designs").select("email, status").eq("token", token).maybeSingle();
  if (design?.email && design.status === "paid") return { email: design.email as string, source: "design", owner: null };

  const { data: builder } = await db.from("builder_plan_purchases").select("buyer_email").eq("access_token", token).maybeSingle();
  if (builder?.buyer_email) return { email: builder.buyer_email as string, source: "builder", owner: null };

  return null;
}

/** The email as stored and lower-cased: older rows kept the case the buyer typed. */
export function emailVariants(email: string): string[] {
  return [...new Set([email, email.trim().toLowerCase()])];
}

/** One buyer's email, whatever case each row kept it in. */
export function sameEmail(a: unknown, b: string): boolean {
  return typeof a === "string" && a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Filter a query to rows with this email in any case. Purchases keep the
 * email as Stripe or the buyer gave it (Custom Builder plans as typed), so
 * an exact match misses some. ilike treats % _ * as wildcards: _ is escaped,
 * and an email with % * or \ falls back to exact matches. Callers still
 * check every row with sameEmail, so a pattern can never reach another
 * buyer's purchases.
 */
export function whereEmail<Q>(q: Q, col: string, email: string): Q {
  // Typed loosely: Supabase's builder types are too deep to constrain generically
  const f = q as unknown as { ilike(col: string, pattern: string): Q; in(col: string, values: string[]): Q };
  const e = email.trim();
  return /[%*\\]/.test(e) ? f.in(col, emailVariants(e)) : f.ilike(col, e.replace(/_/g, "\\_"));
}

export interface DesignPurchaseRow {
  token: string;
  name: string;
  spec: unknown;
  paid_at: string | null;
  created_at: string;
}

export interface BuilderPurchaseRow {
  access_token: string;
  design_name: string;
  purchased_at: string;
}

/** Paid shed and coop designs and Custom Builder plans bought with this email, newest first. */
export async function otherPurchasesFor(email: string): Promise<{ designs: DesignPurchaseRow[]; builder: BuilderPurchaseRow[] }> {
  const db = getServiceClient();
  const [designs, builder] = await Promise.all([
    whereEmail(db.from("structure_designs").select("token, name, spec, email, paid_at, created_at"), "email", email)
      .eq("status", "paid")
      .order("paid_at", { ascending: false }),
    whereEmail(db.from("builder_plan_purchases").select("access_token, buyer_email, design_name, purchased_at"), "buyer_email", email).order("purchased_at", {
      ascending: false,
    }),
  ]);
  if (designs.error) console.error("[PlanBuyer] designs:", designs.error.message);
  if (builder.error) console.error("[PlanBuyer] builder plans:", builder.error.message);
  return {
    designs: ((designs.data ?? []) as (DesignPurchaseRow & { email: string })[]).filter((r) => sameEmail(r.email, email)),
    builder: ((builder.data ?? []) as (BuilderPurchaseRow & { buyer_email: string })[]).filter((r) => sameEmail(r.buyer_email, email)),
  };
}

export interface OtherPurchaseItem {
  kind: "shed" | "coop" | "custom";
  title: string;
  subtitle: string;
  badge: string;
  purchasedAt: string;
  /** App path, opened with the purchase's own token */
  href: string;
}

/** The designs and Custom Builder plans as My Builds (and the resend email) list them. */
export function otherPurchaseItems(others: { designs: DesignPurchaseRow[]; builder: BuilderPurchaseRow[] }): OtherPurchaseItem[] {
  const designs = others.designs.map((d): OtherPurchaseItem => {
    const spec = parseSpec(d.spec);
    const coop = spec?.kind === "coop";
    return {
      kind: coop ? "coop" : "shed",
      title: d.name,
      subtitle: spec ? `${projectHeadline(spec)} · 3D build guide and plans` : "3D build guide and plans",
      badge: coop ? "Coop design" : "Shed design",
      purchasedAt: d.paid_at ?? d.created_at,
      href: `/designs/${d.token}`,
    };
  });
  const builder = others.builder.map(
    (b): OtherPurchaseItem => ({
      kind: "custom",
      title: b.design_name,
      subtitle: "Custom storage plan",
      badge: "Custom plan",
      purchasedAt: b.purchased_at,
      href: purchasedPlanHref(b.access_token),
    }),
  );
  return [...designs, ...builder];
}
