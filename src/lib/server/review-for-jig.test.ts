import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/emails/planReviewTemplates", () => ({ sendPlanReviewRequestEmail: vi.fn() }));

import { pickReviewJigRecipients, type ReviewJigPurchase } from "./review-for-jig";
import { TOTE_PLAN_ID, TOTE_PLAN_MINI } from "@/lib/tote-plans";

const p = (over: Partial<ReviewJigPurchase>): ReviewJigPurchase => ({
  email: "a@x.com",
  plan_id: TOTE_PLAN_ID,
  access_token: "tok-a",
  customer_name: "Ann Lee",
  build_config: null,
  purchased_at: "2026-10-01T00:00:00Z",
  stripe_session_id: "cs_live_1",
  included_from: null,
  ...over,
});

describe("pickReviewJigRecipients", () => {
  it("still emails a buyer whose reminder already went out", () => {
    const r = pickReviewJigRecipients(
      [p({ review_request_sent_at: "2026-12-01T00:00:00Z", review_reminder_sent_at: "2026-12-06T00:00:00Z" })],
      new Set(),
      undefined,
      Date.parse("2026-12-16T00:00:00Z"),
    );
    expect(r).toHaveLength(1);
  });

  it("emails each past buyer once, with their newest purchase and the jig offer", () => {
    const r = pickReviewJigRecipients(
      [p({}), p({ email: "A@X.com", access_token: "tok-a2", purchased_at: "2026-11-01T00:00:00Z" }), p({ email: "b@x.com", plan_id: TOTE_PLAN_MINI.id, access_token: "tok-b" })],
      new Set(),
    );
    expect(r.map((x) => [x.email, x.data.accessToken])).toEqual([
      ["a@x.com", "tok-a2"],
      ["b@x.com", "tok-b"],
    ]);
    expect(r[0].data).toMatchObject({ jigOffer: true, campaign: true, customerName: "Ann Lee" });
    expect(r[1].data.designName).toBe("mini tote rack");
  });

  it("skips jig owners / reviewers / opt-outs, free plans, other plans, and buyers after the cutoff", () => {
    const r = pickReviewJigRecipients(
      [
        p({ email: "skip@x.com" }),
        p({ email: "free@x.com", included_from: "tok" }),
        p({ email: "gifted@x.com", stripe_session_id: "included_jig_1" }),
        p({ email: "jig@x.com", plan_id: "ladder-jig" }),
        p({ email: "late@x.com", purchased_at: "2026-12-20T00:00:00Z" }),
        p({ email: "asked@x.com", review_request_sent_at: "2026-12-12T00:00:00Z" }),
      ],
      new Set(["skip@x.com"]),
      undefined,
      Date.parse("2026-12-16T00:00:00Z"),
    );
    expect(r).toEqual([]);
  });
});
