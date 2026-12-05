import { describe, expect, it } from "vitest";
import { installerPurchaseUnlocks } from "./installer-digital-purchases";

describe("installerPurchaseUnlocks", () => {
  it("maps each Guides product to the flags its verify step sets", () => {
    expect(installerPurchaseUnlocks("jig_plan")).toEqual({ jig_plan_purchased: true });
    expect(installerPurchaseUnlocks("chair_plan")).toEqual({ chair_plan_purchased: true });
    expect(installerPurchaseUnlocks("chair_bundle")).toEqual({ chair_plan_purchased: true, chair_template_purchased: true });
    expect(installerPurchaseUnlocks("chair_template")).toEqual({ chair_template_purchased: true });
  });
  it("ignores everything else", () => {
    expect(installerPurchaseUnlocks("ladder_jig")).toBeNull(); // retail jig: public_plan_purchases
    expect(installerPurchaseUnlocks("booking")).toBeNull();
    expect(installerPurchaseUnlocks(undefined)).toBeNull();
  });
});
