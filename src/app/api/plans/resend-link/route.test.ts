import { describe, expect, it, vi, beforeEach } from "vitest";
import { DEFAULT_SPEC } from "@/lib/structures/spec";

const PLAN = "11111111-1111-4111-8111-111111111111";
const DESIGN = "44444444-4444-4444-8444-444444444444";
const CUSTOM = "66666666-6666-4666-8666-666666666666";

const tables: Record<string, Record<string, unknown>[]> = {
  public_plan_purchases: [
    { access_token: PLAN, email: "jo@example.com", plan_id: "adirondack-chair", tier: null, build_config: null },
    { access_token: "77777777-7777-4777-8777-777777777777", email: "joe@example.com", plan_id: "adirondack-chair", tier: null, build_config: null },
  ],
  structure_designs: [
    { token: DESIGN, name: "<b>Shed</b>", spec: DEFAULT_SPEC, email: "jo@example.com", status: "paid", paid_at: "2026-11-01T00:00:00Z", created_at: "2026-11-01T00:00:00Z" },
  ],
  builder_plan_purchases: [{ access_token: CUSTOM, buyer_email: "Jo@Example.com", design_name: "Garage wall", purchased_at: "2026-08-01T00:00:00Z" }],
};

function query(table: string) {
  const filters: ((r: Record<string, unknown>) => boolean)[] = [];
  const match = () => (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
  const api = {
    select: () => api,
    update: () => api,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), api),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), api),
    ilike: (c: string, p: string) => (filters.push((r) => String(r[c]).toLowerCase() === p.replace(/\\_/g, "_").toLowerCase()), api),
    order: () => api,
    then: (ok: (v: { data: unknown[]; error: null }) => unknown) => Promise.resolve({ data: match(), error: null }).then(ok),
  };
  return api;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getServiceClient: () => ({ from: (t: string) => query(t) }) }));
const { sent } = vi.hoisted(() => ({ sent: [] as { fn: string; args: unknown[] }[] }));
vi.mock("@/lib/emails/plansTemplates", () => {
  const rec = (fn: string) => async (...args: unknown[]) => (sent.push({ fn, args }), { success: true });
  return {
    sendLadderJigAccessEmail: rec("jig"),
    sendPlanAccessEmail: rec("plan"),
    sendTotePlanAccessEmail: rec("tote"),
    sendPurchaseLinksEmail: rec("links"),
  };
});

import { POST } from "./route";

const post = (body: unknown) => POST(new Request("http://x/api/plans/resend-link", { method: "POST", body: JSON.stringify(body) }) as never);

describe("Resend my link", () => {
  beforeEach(() => void (sent.length = 0));

  it("resends every kind of purchase made with the email, in any case", async () => {
    const res = await post({ email: "JO@example.com" });
    expect(res.status).toBe(200);
    expect(sent.map((s) => s.fn).sort()).toEqual(["links", "plan"]);
    const links = sent.find((s) => s.fn === "links")!;
    expect(links.args[0]).toBe("jo@example.com");
    expect((links.args[1] as { href: string }[]).map((i) => i.href)).toEqual([`/designs/${DESIGN}`, `/plans/builder/plan?token=${CUSTOM}`]);
    expect(links.args[2]).toBe(`/plans/library?token=${DESIGN}`);
    // Only Jo's chair plan, not joe@'s
    expect(sent.find((s) => s.fn === "plan")!.args[2]).toBe(PLAN);
  });

  it("says success whether or not the email bought anything", async () => {
    const res = await post({ email: "nobody@example.com" });
    expect(await res.json()).toEqual({ success: true });
    expect(sent).toHaveLength(0);
  });

  it("a plan-specific resend sends that plan only", async () => {
    await post({ email: "jo@example.com", planId: "adirondack-chair" });
    expect(sent.map((s) => s.fn)).toEqual(["plan"]);
  });
});
