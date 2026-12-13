import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getServiceClient: () => ({}) }));

import { sameEmail, whereEmail } from "./plan-buyer";

function recorder() {
  const calls: [string, string, unknown][] = [];
  const q = {
    ilike: (col: string, p: string) => (calls.push(["ilike", col, p]), q),
    in: (col: string, v: string[]) => (calls.push(["in", col, v]), q),
  };
  return { q, calls };
}

describe("matching a buyer's email across purchases", () => {
  it("matches any case, with _ escaped so it isn't a wildcard", () => {
    const { q, calls } = recorder();
    whereEmail(q, "email", " Jo_Ann@Example.com ");
    expect(calls).toEqual([["ilike", "email", "Jo\\_Ann@Example.com"]]);
  });

  it("falls back to exact matches when the email carries a pattern character", () => {
    for (const email of ["%@gmail.com", "a*b@x.com", "a\\b@x.com"]) {
      const { q, calls } = recorder();
      whereEmail(q, "buyer_email", email);
      expect(calls[0][0]).toBe("in");
    }
  });

  it("checks rows exactly, ignoring case and spaces", () => {
    expect(sameEmail("Jo@Example.com", "jo@example.com ")).toBe(true);
    expect(sameEmail("joe@example.com", "jo@example.com")).toBe(false);
    expect(sameEmail(null, "jo@example.com")).toBe(false);
  });
});
