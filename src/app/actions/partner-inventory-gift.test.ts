import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  user: { id: "u1", email: "joe@elite.com" } as { id: string; email?: string } | null,
  profile: { is_partner: true, is_admin: false, email: "joe@elite.com", business_name: "Elite Storage", first_name: null, last_name: null } as Record<string, unknown> | null,
  existing: 0,
  inserted: [] as Record<string, unknown>[],
  emails: [] as { to: string; subject: string }[],
}));

vi.mock("@/lib/auth", () => ({ getAuthenticatedUser: async () => state.user }));
vi.mock("@/lib/server/action-rate-limit", () => ({ enforceActionRateLimit: async () => {}, RateLimitError: class extends Error {} }));
vi.mock("@/lib/url-helper", () => ({ getAppUrl: () => "https://app.test" }));
vi.mock("@/lib/email", () => ({
  emailShell: (_t: string, body: string) => body,
  sendTransactionalEmail: async (m: { to: string; subject: string }) => {
    state.emails.push(m);
    return { success: true };
  },
}));
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: (table: string) => {
      if (table === "profiles") {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.profile }) }) }) };
      }
      return {
        select: () => ({ eq: async () => ({ count: state.existing }) }),
        insert: (rows: Record<string, unknown>[]) => {
          state.inserted = rows;
          return {
            select: async () => ({
              data: rows.map((r, i) => ({ ...r, access_token: `tok${i}`, created_at: "2026-12-01T00:00:00Z" })),
              error: null,
            }),
          };
        },
      };
    },
  }),
}));

import { giveRackInventory } from "./partner-inventory-gift";

const gift = (over: Partial<Parameters<typeof giveRackInventory>[0]> = {}) =>
  giveRackInventory({ customerName: "Pat Doe", customerEmail: "Pat@Example.com", racks: [{ cols: 5, rows: 4 }], ...over });

beforeEach(() => {
  state.user = { id: "u1", email: "joe@elite.com" };
  state.profile = { is_partner: true, is_admin: false, email: "joe@elite.com", business_name: "Elite Storage", first_name: null, last_name: null };
  state.existing = 0;
  state.inserted = [];
  state.emails = [];
});

describe("giveRackInventory", () => {
  it("creates the customer's racks, tagged to the partner, and emails them", async () => {
    const res = await gift();
    expect(res).toMatchObject({ ok: true, emailed: true });
    expect(state.inserted).toEqual([
      expect.objectContaining({
        installer_id: "u1",
        customer_email: "pat@example.com",
        customer_name: "Pat Doe",
        cols: 5,
        rows: 4,
        source: "partner",
        label: "My Storage Rack",
      }),
    ]);
    expect(state.emails).toEqual([expect.objectContaining({ to: "pat@example.com", subject: "Elite Storage set up your tote inventory" })]);
  });

  it("numbers racks after the customer's existing ones", async () => {
    state.existing = 2;
    await gift({ racks: [{ cols: 5, rows: 4 }, { cols: 3, rows: 3 }] });
    expect(state.inserted.map((r) => r.label)).toEqual(["Rack 3", "Rack 4"]);
  });

  it("is for partners and admins only", async () => {
    state.profile = { ...state.profile, is_partner: false };
    expect(await gift()).toMatchObject({ ok: false });
    state.profile = { ...state.profile, is_admin: true };
    expect(await gift()).toMatchObject({ ok: true });
    state.user = null;
    expect(await gift()).toMatchObject({ ok: false });
    expect(state.inserted).toHaveLength(1);
  });

  it("lets partners use their own email, past the per-customer cap", async () => {
    state.existing = 30;
    expect(await gift({ customerEmail: "JOE@elite.com" })).toMatchObject({ ok: true });
    expect(state.inserted).toEqual([expect.objectContaining({ customer_email: "joe@elite.com", label: "Rack 31" })]);
  });

  it("rejects bad input without creating anything", async () => {
    for (const bad of [
      { customerName: " " },
      { customerEmail: "not-an-email" },
      { racks: [] },
      { racks: [{ cols: 0, rows: 4 }] },
      { racks: [{ cols: 5, rows: 11 }] },
      { racks: Array.from({ length: 11 }, () => ({ cols: 1, rows: 1 })) },
    ]) {
      expect(await gift(bad)).toMatchObject({ ok: false });
    }
    state.existing = 30;
    expect(await gift()).toMatchObject({ ok: false });
    expect(state.inserted).toEqual([]);
    expect(state.emails).toEqual([]);
  });
});
