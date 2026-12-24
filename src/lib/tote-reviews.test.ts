import { describe, expect, it } from "vitest";
import { toAsk } from "./tote-reviews";

const b = (id: string, o = {}) => ({ id, status: "returned", pickup_date: "2026-12-20", customer_phone: "555", customer_email: "", ...o });

describe("toAsk", () => {
  it("is recent finished rentals without a review, newest first", () => {
    const list = [b("old", { pickup_date: "2026-11-01" }), b("a"), b("done"), b("out", { status: "delivered" }), b("new", { pickup_date: "2026-12-23" }), b("silent", { customer_phone: null })];
    expect(toAsk(list, new Set(["done"]), "2026-12-24").map((x) => x.id)).toEqual(["new", "a"]);
  });
});
