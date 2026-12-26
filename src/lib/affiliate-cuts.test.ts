import { expect, it } from "vitest";
import { computeAffiliateCut, placeAmong, tieredMonthlyCents } from "./affiliate-cuts";
import type { AgreementConfig } from "@/types/affiliate";

const tiers = [{ max_active: 50, amount_cents: 3500 }, { max_active: null, amount_cents: 2500 }];
const tiered: AgreementConfig = { type: "tiered", basis: "per_active_recruit_per_month", tiers };
const cut = (config: AgreementConfig, recruitPlace: number, isFirstInvoiceForRecruit = false) => computeAffiliateCut({ config, invoiceAmountCents: 9900, recruitPlace, isFirstInvoiceForRecruit });

it("pays each recruit the rate for their own place", () => {
  expect([1, 50, 51, 200].map((n) => cut(tiered, n).recurringCents)).toEqual([3500, 3500, 2500, 2500]);
});

it("never pays less for bringing in one more", () => {
  expect(tieredMonthlyCents(tiers, 0)).toBe(0);
  expect(tieredMonthlyCents(tiers, 50)).toBe(175_000);
  expect(tieredMonthlyCents(tiers, 51)).toBe(177_500);
});

it("adds up to the same as paying each invoice", () => {
  const each = Array.from({ length: 60 }, (_, i) => cut(tiered, i + 1).recurringCents).reduce((a, b) => a + b, 0);
  expect(each).toBe(tieredMonthlyCents(tiers, 60));
});

it("gives every active recruit a different place, by join date", () => {
  const list = [
    { id: "b", created_at: "2027-01-02T00:00:00+00:00" },
    { id: "a", created_at: "2027-01-02T00:00:00+00:00" },
    { id: "c", created_at: "2027-01-01T00:00:00+00:00" },
  ];
  expect(list.map((me) => placeAmong(me, list.filter((o) => o !== me)))).toEqual([3, 2, 1]);
});

it("leaves flat, percentage and bonus pay alone", () => {
  expect(cut({ type: "flat", flat_amount_cents: 2000, flat_basis: "per_invoice", signup_bonus_cents: 500 }, 80, true)).toMatchObject({ recurringCents: 2000, signupBonusCents: 500 });
  expect(cut({ type: "percentage", percent: 30 }, 80).recurringCents).toBe(2970);
});
