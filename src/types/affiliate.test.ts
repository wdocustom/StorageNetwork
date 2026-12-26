import { expect, it } from "vitest";
import { formatAgreementConfig } from "./affiliate";

it("reads a tiered deal out in order", () => {
  expect(formatAgreementConfig({ type: "tiered", basis: "per_active_recruit_per_month", tiers: [{ max_active: 25, amount_cents: 3500 }, { max_active: 50, amount_cents: 3000 }, { max_active: null, amount_cents: 2500 }] })).toBe(
    "Tiered: $35/month for your first 25 active recruits; then $30/month for recruit number 26 to 50; then $25/month for recruit number 51 and beyond.",
  );
});
