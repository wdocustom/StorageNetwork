import { beforeEach, expect, it, vi } from "vitest";

const calls: [string, ...unknown[]][] = [];
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: () => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "lt", "neq", "or", "lte"]) q[m] = (...a: unknown[]) => (calls.push([m, ...a]), q);
      q.limit = async () => ({ data: [], error: null });
      return q;
    },
  }),
}));
vi.mock("@/lib/email", () => ({}));

import { processOnboardingDrip } from "./onboarding-drip";

beforeEach(() => void (calls.length = 0));

it("only reaches installers, not tote rental owners without an installer page", async () => {
  await processOnboardingDrip();
  expect(calls).toContainEqual(["or", "slug.not.is.null,service_zip.not.is.null"]);
});
