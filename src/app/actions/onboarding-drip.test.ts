import { beforeEach, expect, it, vi } from "vitest";

const DAY = 86400_000;
const calls: unknown[][] = [];
const updates: unknown[] = [];
let rows: Record<string, unknown>[] = [];
let sendOk = true;
const sent: [string, string][] = [];

vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "lt", "or", "lte", "not"]) q[m] = (...a: unknown[]) => (calls.push([m, ...a]), q);
      q.eq = () => (table === "leads" ? Object.assign(Promise.resolve({ count: 0, error: null }), q) : q);
      q.limit = async () => ({ data: rows, error: null });
      q.update = (u: unknown) => ({ eq: async () => (updates.push(u), { error: null }) });
      return q;
    },
  }),
}));
vi.mock("@/lib/emails/installerSeries", () => ({
  sendSeriesEmail: async (step: string, to: string) => (sent.push([step, to]), sendOk ? { success: true } : { success: false, error: "down" }),
}));

import { processOnboardingDrip } from "./onboarding-drip";

const who = (step: number, days: number) => ({ id: "p1", email: "pat@example.com", first_name: "Pat", onboarding_step: step, created_at: new Date(Date.now() - days * DAY - 1000).toISOString() });

beforeEach(() => {
  for (const a of [calls, updates, sent]) a.length = 0;
  sendOk = true;
});

it("only reaches installers who haven't unsubscribed", async () => {
  rows = [];
  await processOnboardingDrip();
  expect(calls).toContainEqual(["or", "slug.not.is.null,service_zip.not.is.null"]);
  expect(calls).toContainEqual(["or", "weekly_digest_opted_out.is.null,weekly_digest_opted_out.eq.false"]);
});

it("sends the next email once its day comes, one per run", async () => {
  for (const [step, days, email] of [[1, 2, "page"], [0, 9, "page"], [2, 4, "post"], [3, 7, "quote"]] as const) {
    rows = [who(step, days)];
    sent.length = 0;
    await processOnboardingDrip();
    expect(sent).toEqual([[email, "pat@example.com"]]);
  }
  rows = [who(2, 3)];
  sent.length = 0;
  await processOnboardingDrip();
  expect(sent).toEqual([]);
});

it("tries again tomorrow when a send fails", async () => {
  rows = [who(1, 2)];
  sendOk = false;
  const r = await processOnboardingDrip();
  expect(r.sent).toBe(0);
  expect(r.errors).toHaveLength(1);
  expect(updates).toEqual([]);
});
