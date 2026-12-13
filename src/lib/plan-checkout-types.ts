// ═══════════════════════════════════════════════════════════════════════════
// Stripe checkout types that buy a DIY plan and become a row in
// public_plan_purchases (lib/server/plan-fulfilment). Kept apart from the
// fulfilment code so the webhook can check a session's type without loading it.
//
//   "diy_plan"     a tote plan (All-Access)
//   "mini_plan"    Mini Tote Rack Plans
//   "ladder_jig"   the Ladder Building Jig plans
//   "public_plan"  any fixed plan in PUBLIC_PLANS, named by metadata.plan_id
//                  (/api/plans/checkout): the chair, and every fixed plan
//                  added to the catalog after it
// ═══════════════════════════════════════════════════════════════════════════

export const FULFILLED_PLAN_TYPES: ReadonlySet<string> = new Set(["diy_plan", "ladder_jig", "mini_plan", "public_plan"]);
