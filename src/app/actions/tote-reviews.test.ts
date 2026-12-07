/**
 * A customer's booking page actions: "ready for pickup" tells the business
 * once and asks for a review once (also when the business marks the totes
 * picked up), and reviews only come from rentals that happened.
 */

import { vi, describe, it, expect, beforeEach } from "vitest";

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
const sent: { kind: string; to?: unknown }[] = [];

/** Just enough of supabase-js over in-memory tables. */
function from(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let patch: Row | null = null;
  let upsertRow: Row | null = null;
  const rows = () => (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
  const apply = () => {
    if (patch) {
      const hit = rows();
      hit.forEach((r) => Object.assign(r, patch));
      return hit;
    }
    if (upsertRow) {
      const existing = (tables[table] ??= []).find((r) => r.booking_id === upsertRow!.booking_id);
      if (existing) Object.assign(existing, upsertRow);
      else tables[table].push({ id: `rev-${tables[table].length + 1}`, shown: true, ...upsertRow });
      return [];
    }
    return rows();
  };
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), chain),
    neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), chain),
    is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), chain),
    order: () => chain,
    limit: () => chain,
    update: (p: Row) => ((patch = p), chain),
    upsert: (r: Row) => ((upsertRow = r), chain),
    maybeSingle: async () => ({ data: apply()[0] ?? null, error: null }),
    single: async () => ({ data: apply()[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => unknown) => resolve({ data: apply(), error: null }),
  };
  return chain;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getServiceClient: () => ({ from }) }));
vi.mock("@/lib/auth", () => ({ getAuthenticatedUser: async () => null }));
vi.mock("@/lib/server/action-rate-limit", () => ({ enforceActionRateLimit: async () => {}, RateLimitError: class extends Error {} }));
vi.mock("@/lib/server/tote-business-emails", () => ({
  emailPickupRequested: async (biz: Row) => void sent.push({ kind: "pickup", to: biz.contact_email }),
  emailReviewRequest: async (_biz: Row, b: Row) => void sent.push({ kind: "review", to: b.customer_email }),
  reviewPageUrl: (slug: string, token: string) => `https://${slug}.storage-network.app/review/${token}`,
}));
vi.mock("@/lib/twilio", () => ({ sendSms: async (to: string, body: string) => (sent.push({ kind: "text", to: `${to}|${body}` }), { success: true }) }));

const { requestTotePickup, submitToteReview, getCustomerBooking } = await import("./tote-reviews");
const { sendReviewRequestOnce } = await import("@/lib/server/tote-reviews");

const TOKEN = "11111111-2222-4333-8444-555555555555";
const booking = () => tables.tote_business_bookings[0];

beforeEach(() => {
  sent.length = 0;
  tables = {
    tote_businesses: [
      { id: "biz-1", plan: "own_brand", name: "Demo Totes", slug: "demo", city: "omaha", logo_url: null, brand_color: "#1F7A4D", contact_email: "owner@example.com", contact_phone: null },
    ],
    tote_business_bookings: [
      {
        id: "bk-1",
        business_id: "biz-1",
        access_token: TOKEN,
        package_name: "Home",
        tote_count: 30,
        duration_days: 7,
        customer_name: "Pat Doe",
        customer_email: "pat@example.com",
        delivery_address: "1 Main St",
        delivery_date: "2026-12-10",
        pickup_date: "2026-12-17",
        status: "delivered",
        payment_status: "paid",
        pickup_requested_at: null,
        review_requested_at: null,
      },
    ],
    tote_business_reviews: [],
  };
});

describe("ready for pickup", () => {
  it("tells the business and asks for a review, once", async () => {
    const a = await requestTotePickup("demo", TOKEN);
    const b = await requestTotePickup("demo", TOKEN);
    expect(a.ok && b.ok).toBe(true);
    expect(booking().pickup_requested_at).toBeTruthy();
    expect(sent).toEqual([
      { kind: "pickup", to: "owner@example.com" },
      { kind: "review", to: "pat@example.com" },
    ]);
  });

  it("waits until the rental is confirmed", async () => {
    booking().status = "requested";
    const res = await requestTotePickup("demo", TOKEN);
    expect(res.ok).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it("only opens on the business's own site", async () => {
    expect(await getCustomerBooking("someone-else", TOKEN)).toBeNull();
    expect((await requestTotePickup("someone-else", TOKEN)).ok).toBe(false);
  });
});

describe("review requests", () => {
  it("goes out once whichever comes first, pickup request or picked up", async () => {
    await requestTotePickup("demo", TOKEN);
    expect(await sendReviewRequestOnce("bk-1")).toBe(false); // business marks it returned later
    expect(sent.filter((s) => s.kind === "review")).toHaveLength(1);
  });

  it("texts the review link too when the customer gave a phone number", async () => {
    booking().customer_phone = "402-555-0199";
    expect(await sendReviewRequestOnce("bk-1")).toBe(true);
    const text = sent.find((s) => s.kind === "text")!.to as string;
    expect(text.startsWith("402-555-0199|Demo Totes: thanks for moving with us")).toBe(true);
    expect(text).toContain(`https://demo.storage-network.app/review/${TOKEN}`);
  });

  it("isn't sent for a cancelled rental", async () => {
    booking().status = "cancelled";
    expect(await sendReviewRequestOnce("bk-1")).toBe(false);
    expect(sent).toHaveLength(0);
  });
});

describe("leaving a review", () => {
  it("saves one review per rental, and edits replace it", async () => {
    expect((await submitToteReview("demo", TOKEN, { rating: 4, name: "Pat D.", body: "Easy" })).ok).toBe(true);
    expect((await submitToteReview("demo", TOKEN, { rating: 5, name: "Pat D.", body: "Easy and on time" })).ok).toBe(true);
    expect(tables.tote_business_reviews).toHaveLength(1);
    expect(tables.tote_business_reviews[0]).toMatchObject({ business_id: "biz-1", rating: 5, body: "Easy and on time" });
  });

  it("keeps only quick tags that fit the rating", async () => {
    await submitToteReview("demo", TOKEN, { rating: 5, name: "Pat D.", tags: ["on_time", "clean", "late", "made_up", "on_time"] });
    expect(tables.tote_business_reviews[0].tags).toEqual(["on_time", "clean"]);
    await submitToteReview("demo", TOKEN, { rating: 2, name: "Pat D.", tags: ["on_time", "late"] });
    expect(tables.tote_business_reviews[0].tags).toEqual(["late"]);
  });

  it("needs a rental that happened and a 1–5 rating", async () => {
    expect((await submitToteReview("demo", TOKEN, { rating: 0, name: "Pat" })).ok).toBe(false);
    booking().status = "confirmed";
    expect((await submitToteReview("demo", TOKEN, { rating: 5, name: "Pat" })).ok).toBe(false);
    expect(tables.tote_business_reviews).toHaveLength(0);
  });
});
