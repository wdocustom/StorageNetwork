/**
 * Which jobs can be finished or marked paid.
 *
 * Bugs: "Get paid" could move an already paid job back to waiting on payment,
 * and a payment on an expired quote never closed the job.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const syncInventory = vi.fn();
vi.mock("@/lib/auth", () => ({ getAuthenticatedUser: vi.fn().mockResolvedValue({ id: "me" }) }));
vi.mock("@/app/actions/fee-engine", () => ({ getDepositAmount: vi.fn() }));
vi.mock("@/app/actions/discount-codes", () => ({ validateDiscountCode: vi.fn() }));
vi.mock("@/app/actions/installer-activity", () => ({ logActivityInternal: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/email", () => ({ sendInstallScheduledNotice: vi.fn() }));
vi.mock("@/app/actions/calculate-materials", () => ({ calculateMaterialCostServer: vi.fn() }));
vi.mock("@/app/actions/inventory", () => ({ updateInventoryAfterJob: (...a: unknown[]) => syncInventory(...a), getInstallerInventory: vi.fn() }));

let lead: Record<string, unknown>;
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: () => {
      let patch: Record<string, unknown> | null = null;
      let allowed: string[] | null = null;
      const run = async () => {
        if (allowed && !allowed.includes(lead.status as string)) return { data: null, error: null };
        if (patch) Object.assign(lead, patch);
        return { data: lead, error: null };
      };
      const q: Record<string, unknown> = {
        select: () => q,
        eq: () => q,
        update: (p: Record<string, unknown>) => ((patch = p), q),
        in: (_: string, v: string[]) => ((allowed = v), q),
        single: run,
        maybeSingle: run,
      };
      return q;
    },
  }),
}));

const { completeJob } = await import("./jobs");
const { PAYABLE_STATUSES } = await import("@/lib/lead-money");

describe("completeJob", () => {
  beforeEach(() => {
    lead = { id: "l1", installer_id: "me", status: "open", quote_data: [] };
  });

  it("moves an open job to waiting on payment", async () => {
    expect(await completeJob("l1")).toEqual({ success: true });
    expect(lead.status).toBe("payment_pending");
  });

  it("never reopens a paid or cancelled job", async () => {
    for (const status of ["paid", "cancelled"]) {
      lead.status = status;
      expect((await completeJob("l1")).success).toBe(true);
      expect(lead.status).toBe(status);
    }
  });
});

it("lets an expired quote be paid, but not a cancelled or paid one", () => {
  expect(PAYABLE_STATUSES).toContain("expired");
  for (const s of ["paid", "cancelled", "archived", "waitlisted"]) expect(PAYABLE_STATUSES).not.toContain(s);
});
