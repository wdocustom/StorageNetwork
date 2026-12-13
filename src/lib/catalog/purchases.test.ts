import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ALL_ITEMS, offerFor } from "@/lib/catalog";
import { OFFERS } from "@/lib/catalog/offers";
import { FULFILLED_PLAN_TYPES } from "@/lib/plan-checkout-types";
import { PUBLIC_PLANS, getPlanById } from "@/lib/plans-config";
import { DESIGN_CHECKOUT_TYPE } from "@/lib/server/design-unlock";

// ═══════════════════════════════════════════════════════════════════════════
// Every paid offer in the catalog ends in a purchase the server records.
//
// A plan that sells but is never recorded is a buyer who paid and got
// nothing, so adding a plan has to wire up every piece below. Each failure
// says which piece is missing.
// ═══════════════════════════════════════════════════════════════════════════

const ROOT = process.cwd();
const offers = Object.values(OFFERS);

/** Non-test source under src/ */
function sourceFiles(dir = path.join(ROOT, "src")): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}
const SOURCE = sourceFiles().map((f) => readFileSync(f, "utf8"));

describe("every offer is recorded when it sells", () => {
  it("plans go to public_plan_purchases through plan fulfilment (webhook, return page and hourly reconcile)", () => {
    for (const o of offers) {
      if (o.purchase.table !== "public_plan_purchases") continue;
      expect(FULFILLED_PLAN_TYPES.has(o.purchase.checkoutType), `${o.id}: checkout type ${o.purchase.checkoutType} isn't fulfilled`).toBe(true);
    }
  });

  it("shed and coop designs go to structure_designs through the design unlock", () => {
    for (const o of offers) {
      if (o.purchase.table === "structure_designs") expect(o.purchase.checkoutType).toBe(DESIGN_CHECKOUT_TYPE);
    }
  });

  it("some checkout actually sells each offer under its checkout type", () => {
    for (const o of offers) {
      const t = o.purchase.checkoutType;
      const sold = SOURCE.some((src) => src.includes(`type: "${t}"`) || src.includes(`= "${t}"`));
      expect(sold, `${o.id}: no checkout creates a "${t}" session`).toBe(true);
    }
  });

  it("each plan is one plan_id, owned by one offer", () => {
    const ids = offers.flatMap((o) => (o.purchase.table === "public_plan_purchases" ? [o.purchase.planId] : []));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("fixed plans never get a table of their own: they're public_plan_purchases rows", () => {
    for (const item of ALL_ITEMS.filter((i) => i.kind === "fixed")) {
      expect(offerFor(item).purchase.table, item.slug).toBe("public_plan_purchases");
    }
  });
});

describe("fixed plans (public_plan) are complete", () => {
  const fixedOffers = offers.flatMap((o) => (o.purchase.table === "public_plan_purchases" && o.purchase.checkoutType === "public_plan" ? [{ o, planId: o.purchase.planId }] : []));
  const bundled = readFileSync(path.join(ROOT, "src/lib/server/private-files.ts"), "utf8");

  it("each one is a PUBLIC_PLANS entry at the offer's price", () => {
    for (const { o, planId } of fixedOffers) {
      const plan = getPlanById(planId);
      expect(plan, `${o.id}: add "${planId}" to PUBLIC_PLANS in lib/plans-config`).toBeDefined();
      expect(plan!.price, `${o.id}: price differs from PUBLIC_PLANS`).toBe(o.priceCents);
    }
  });

  it("its plan file is in private/ and bundled for the server", () => {
    for (const { planId } of fixedOffers) {
      const file = getPlanById(planId)!.htmlFile;
      expect(existsSync(path.join(ROOT, "private", file)), `private/${file} is missing`).toBe(true);
      expect(bundled.includes(`"${file}"`), `${file}: register it in lib/server/private-files.ts`).toBe(true);
    }
  });

  it("every PUBLIC_PLANS plan is sold through a catalog offer", () => {
    for (const plan of PUBLIC_PLANS) {
      expect(fixedOffers.some((f) => f.planId === plan.id), `${plan.id}: add an offer and a catalog item for it`).toBe(true);
    }
  });
});
