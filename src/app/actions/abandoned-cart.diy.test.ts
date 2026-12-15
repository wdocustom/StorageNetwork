/**
 * DIY plans in the reminder email never undercut an installer's job: only
 * when the lead has no installer, or the customer reached the card form on
 * the pay link and left without paying (Dec 2026, after an installer saw
 * "Prefer to build it yourself?" on their own customer's pay link).
 */
import { vi, describe, it, expect, beforeEach } from "vitest";

type Row = Record<string, unknown>;
let leads: Row[];

// Minimal in-memory query builder for the calls processAbandonedCarts makes.
function table(name: string) {
  const rows = name === "leads" ? leads : [];
  let patch: Row | null = null;
  let limitN = Infinity;
  const filters: ((r: Row) => boolean)[] = [];
  const hits = () => rows.filter((r) => filters.every((f) => f(r)));
  const b: Record<string, unknown> = {
    select: () => b,
    update: (p: Row) => ((patch = p), b),
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
    is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
    lt: (c: string, v: string) => (filters.push((r) => String(r[c]) < v), b),
    gt: (c: string, v: string) => (filters.push((r) => String(r[c]) > v), b),
    ilike: (c: string, v: string) => (filters.push((r) => String(r[c] ?? "").toLowerCase() === v.toLowerCase()), b),
    or: (expr: string) => {
      if (expr.startsWith("abandoned_email_sent")) filters.push((r) => !r.abandoned_email_sent);
      else filters.push((r) => r.deposit_paid === true || r.status === "paid" || r.status === "completed");
      return b;
    },
    order: () => {
      rows.sort((a, z) => String(z.created_at).localeCompare(String(a.created_at)));
      return b;
    },
    limit: (n: number) => ((limitN = n), b),
    single: async () => ({ data: name === "profiles" ? { business_name: "Elite", is_suspended: false } : hits()[0] ?? null }),
    then: (resolve: (v: unknown) => unknown) => {
      if (patch) {
        hits().forEach((r) => Object.assign(r, patch));
        return resolve({ error: null });
      }
      return resolve({ data: hits().slice(0, limitN), error: null });
    },
  };
  return b;
}

vi.mock("@/lib/supabase-server", () => ({ getServiceClient: () => ({ from: table }) }));
vi.mock("@/lib/email", () => ({ sendAbandonedCartEmail: vi.fn(async () => ({ success: true })) }));
vi.mock("@/lib/emails/plansTemplates", () => ({ diyPlansEmailUrl: () => "https://storage-network.app/plans/tote-racks?design=x" }));
vi.mock("@/lib/server/currency-lookup", () => ({ currencyForInstaller: async () => "usd" }));

const { processAbandonedCarts } = await import("./abandoned-cart");
const { sendAbandonedCartEmail } = await import("@/lib/email");
const sent = vi.mocked(sendAbandonedCartEmail);

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const lead = (over: Row): Row => ({
  installer_id: "inst-1",
  status: "pending_payment",
  deposit_paid: false,
  abandoned_email_sent: false,
  customer_name: "Maria",
  estimated_price: 758,
  deposit_amount: 114,
  quote_data: [{ cols: 4, rows: 4 }],
  ...over,
});

beforeEach(() => {
  sent.mockClear();
});

const diyIn = () => sent.mock.calls.map((c) => (c[1] as { diyPlansUrl: string | null }).diyPlansUrl);

describe("processAbandonedCarts — DIY plans only as an exit option", () => {
  it("leaves DIY plans out of an installer's quote the customer never took to payment", async () => {
    leads = [lead({ id: "a", customer_email: "a@example.com", created_at: hoursAgo(20), last_step_reached: "review" })];
    await processAbandonedCarts();
    expect(diyIn()).toEqual([null]);
  });
  it("offers DIY plans once the customer reached the card form and left", async () => {
    leads = [lead({ id: "b", customer_email: "b@example.com", created_at: hoursAgo(20), last_step_reached: "payment" })];
    await processAbandonedCarts();
    expect(diyIn()).toEqual(["https://storage-network.app/plans/tote-racks?design=x"]);
  });
  it("offers DIY plans when there's no installer on the lead", async () => {
    leads = [lead({ id: "c", customer_email: "c@example.com", created_at: hoursAgo(20), installer_id: null, last_step_reached: null })];
    await processAbandonedCarts();
    expect(diyIn()).toEqual(["https://storage-network.app/plans/tote-racks?design=x"]);
  });
});
