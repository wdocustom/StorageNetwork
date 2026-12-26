import { beforeEach, expect, it, vi } from "vitest";

// Admin tools go by who's signed in, not by the id they're handed.

let signedIn: string | null = null;
const writes: string[] = [];
vi.mock("@/lib/auth", () => ({ isSelf: async (id: string) => id === signedIn, getAuthenticatedUser: async () => (signedIn ? { id: signedIn } : null) }));
vi.mock("@/lib/supabase-server", () => {
  const from = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "is", "or", "not", "order", "range", "limit", "ilike"]) q[m] = () => q;
    for (const m of ["insert", "update", "delete", "upsert"]) q[m] = () => (writes.push(`${m} ${table}`), q);
    q.single = q.maybeSingle = async () => ({ data: { is_admin: signedIn === "admin", is_partner: true, is_realtor: true, marketing_credits: 0 }, error: null });
    q.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0 }).then(ok);
    return q;
  };
  return { getServiceClient: () => ({ from, rpc: async () => ({ data: [] }) }) };
});

import { getRealtorAdminDetail, getRealtorDeletionPreflight } from "./admin-realtor-management";
import { terminatePromoterAgreement } from "./admin-promoter-management";
import { deleteUserCompletely, getUserDeletionPreflight } from "./admin-user-management";
import { addMarketingCredits, getAdminReferralBounties, getPartnerDashboard, toggleInstallerSuspension } from "./partner";

const ADMIN = "admin";
const all = () =>
  Promise.all([
    getAdminReferralBounties(),
    toggleInstallerSuspension("x", true),
    addMarketingCredits("x", 5),
    getUserDeletionPreflight("x"),
    deleteUserCompletely("x", "DELETE"),
    getRealtorAdminDetail("x"),
    getRealtorDeletionPreflight("x"),
    terminatePromoterAgreement("x"),
  ]);

beforeEach(() => {
  writes.length = 0;
});

it("refuses everyone but the signed-in admin", async () => {
  for (const who of [null, "someone-else"]) {
    signedIn = who;
    for (const r of await all()) expect(r).toMatchObject({ error: expect.any(String) });
  }
  expect(writes).toEqual([]);
});

it("needs a sign-in for the partner portal", async () => {
  signedIn = null;
  expect((await getPartnerDashboard()).success).toBe(false);
});

it("still works for the admin", async () => {
  signedIn = ADMIN;
  expect((await getAdminReferralBounties()).success).toBe(true);
  expect(await addMarketingCredits("x", 5)).toMatchObject({ success: true });
});
