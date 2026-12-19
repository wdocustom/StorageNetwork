import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SPEC } from "@/lib/structures/spec";

const plans = [
  { access_token: "11111111-1111-4111-8111-111111111111", email: "jo@example.com", plan_id: "tote-organizer", tier: "pdf", build_config: { units: [{ cols: 4, rows: 4, toteType: "HDX", hasWheels: true, hasTop: true }] }, purchased_at: "2026-10-01T00:00:00Z" },
  { access_token: "22222222-2222-4222-8222-222222222222", email: "jo@example.com", plan_id: "adirondack-chair", tier: null, build_config: null, purchased_at: "2026-09-01T00:00:00Z" },
  { access_token: "33333333-3333-4333-8333-333333333333", email: "someone-else@example.com", plan_id: "tote-organizer", tier: "interactive", build_config: { units: [{ cols: 2, rows: 2, toteType: "GM" }] }, purchased_at: "2026-10-02T00:00:00Z" },
];

const DESIGN = "44444444-4444-4444-8444-444444444444";
const UNPAID = "55555555-5555-4555-8555-555555555555";
const CUSTOM = "66666666-6666-4666-8666-666666666666";
const designs = [
  { token: DESIGN, name: "Backyard shed", spec: DEFAULT_SPEC, email: "jo@example.com", status: "paid", paid_at: "2026-11-01T00:00:00Z", created_at: "2026-10-30T00:00:00Z" },
  { token: UNPAID, name: "Maybe a coop", spec: { ...DEFAULT_SPEC, kind: "coop" }, email: "jo@example.com", status: "pending", paid_at: null, created_at: "2026-11-02T00:00:00Z" },
];
const builder = [
  // Older rows kept the case the buyer typed
  { access_token: CUSTOM, buyer_email: "Jo@Example.com", design_name: "Garage wall", purchased_at: "2026-08-01T00:00:00Z" },
];
const tables: Record<string, Record<string, unknown>[]> = {
  public_plan_purchases: plans,
  structure_designs: designs,
  builder_plan_purchases: builder,
};

function query(table: string) {
  const filters: ((r: Record<string, unknown>) => boolean)[] = [];
  const match = () => (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
  const api = {
    select: () => api,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), api),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), api),
    // Case-insensitive equality, with _ escaped: enough of ilike for whereEmail
    ilike: (c: string, p: string) => (filters.push((r) => String(r[c]).toLowerCase() === p.replace(/\\_/g, "_").toLowerCase()), api),
    order: () => api,
    maybeSingle: async () => ({ data: match()[0] ?? null }),
    then: (ok: (v: { data: unknown[]; error: null }) => unknown) => Promise.resolve({ data: match(), error: null }).then(ok),
  };
  return api;
}
const { checkPlanDevice } = vi.hoisted(() => ({
  checkPlanDevice: vi.fn(async (_email: string, _opts?: { noFirstDevice?: boolean }) => ({ ok: true }) as { ok: true } | { ok: false; emailHint: string }),
}));
vi.mock("@/lib/server/plan-device", () => ({ checkPlanDevice }));
vi.mock("@/lib/supabase-server", () => ({ getServiceClient: () => ({ from: (t: string) => query(t) }) }));
const { activity } = vi.hoisted(() => ({ activity: [] as { token: string; event: string; detail?: unknown }[] }));
vi.mock("@/lib/server/plan-activity", () => ({
  recordPlanActivity: async (owner: { access_token: string }, event: string, p: { detail?: unknown } = {}) => {
    activity.push({ token: owner.access_token, event, detail: p.detail });
  },
}));

import { listMyPlans } from "./plan-library";

describe("My Builds", () => {
  it("lists only this buyer's purchases, each opening with its own token", async () => {
    const res = await listMyPlans("22222222-2222-4222-8222-222222222222");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.emailHint).toBe("jo•••@example.com");
    // Every kind of purchase, newest first; unpaid designs aren't purchases
    expect(res.items.map((i) => i.href)).toEqual([
      `/designs/${DESIGN}`,
      "/plans/build?token=11111111-1111-4111-8111-111111111111",
      "/plans/outdoor/adirondack-chair/build?token=22222222-2222-4222-8222-222222222222",
      `/plans/builder/plan?token=${CUSTOM}`,
    ]);
    expect(res.items[0]).toMatchObject({ kind: "shed", title: "Backyard shed", badge: "Shed design" });
    expect(res.items[3]).toMatchObject({ kind: "custom", title: "Garage wall" });
    expect(res.designAnotherHref).toBe("/plans/sheds-and-coops");
    // Past PDF buyers were upgraded to All-Access, so they can build more plans.
    expect(res.items[1]).toMatchObject({ kind: "tote", title: "4×4 Tote Organizer", badge: "All-Access" });
    expect(checkPlanDevice).toHaveBeenLastCalledWith("jo@example.com", { noFirstDevice: false });
    expect(res.buildAnotherHref).toBe("/plans/tote-racks?member=11111111-1111-4111-8111-111111111111");
    expect(res.jigOffer).toEqual({ href: "/plans/tote-racks/ladder-jig?owner=11111111-1111-4111-8111-111111111111", price: 500 });
    // Buyer activity: opening My Builds is recorded against the link used.
    expect(activity.at(-1)).toEqual({ token: "22222222-2222-4222-8222-222222222222", event: "library_open", detail: undefined });
  });

  it("asks for the emailed code on a device the buyer hasn't used", async () => {
    checkPlanDevice.mockResolvedValueOnce({ ok: false, emailHint: "jo•••@example.com" });
    const res = await listMyPlans("22222222-2222-4222-8222-222222222222");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.verify).toEqual({ token: "22222222-2222-4222-8222-222222222222", emailHint: "jo•••@example.com" });
    expect(activity.at(-1)).toMatchObject({ event: "open_needs_code", detail: "library" });
  });

  it("opens from a paid design's link too, without the first-device pass", async () => {
    const before = activity.length;
    const res = await listMyPlans(DESIGN);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.items).toHaveLength(4);
    // A design link is made to be shared: whoever opens it first isn't necessarily the buyer
    expect(checkPlanDevice).toHaveBeenLastCalledWith("jo@example.com", { noFirstDevice: true });
    // Plan activity is for plan links only
    expect(activity.length).toBe(before);
  });

  it("opens from a Custom Builder plan's link", async () => {
    const res = await listMyPlans(CUSTOM);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.items.map((i) => i.kind)).toEqual(["shed", "tote", "chair", "custom"]);
  });

  it("rejects unknown, unpaid or malformed tokens", async () => {
    expect((await listMyPlans(UNPAID)).ok).toBe(false);
    expect((await listMyPlans("99999999-9999-4999-8999-999999999999")).ok).toBe(false);
    expect((await listMyPlans("abc")).ok).toBe(false);
  });
});
