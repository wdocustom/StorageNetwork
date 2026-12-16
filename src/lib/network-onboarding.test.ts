import { describe, expect, it } from "vitest";
import { nextOnboardingStep, onboardingProgress, onboardingSteps } from "./network-onboarding";

describe("onboardingSteps", () => {
  it("an invite nobody opened: next is getting them to open it", () => {
    const s = onboardingSteps({ invite: { openedAt: null } });
    expect(onboardingProgress(s)).toEqual({ done: 1, total: 8 });
    expect(nextOnboardingStep(s)?.key).toBe("opened");
  });

  it("an opened invite: next is joining", () => {
    expect(nextOnboardingStep(onboardingSteps({ invite: { openedAt: "2026-12-10T00:00:00Z" } }))?.key).toBe("joined");
  });

  it("a joined location: walks packages, payments, totes, live, first booking", () => {
    const base = { packages: 0, payments: false, totes: 0, live: false, bookingsEver: 0 };
    expect(nextOnboardingStep(onboardingSteps({ location: base }))?.key).toBe("packages");
    expect(nextOnboardingStep(onboardingSteps({ location: { ...base, packages: 3 } }))?.key).toBe("payments");
    expect(nextOnboardingStep(onboardingSteps({ location: { ...base, packages: 3, payments: true } }))?.key).toBe("totes");
    const s = onboardingSteps({ location: { packages: 3, payments: true, totes: 40, live: true, bookingsEver: 2 } });
    expect(nextOnboardingStep(s)).toBeNull();
    expect(s.find((x) => x.key === "totes")?.detail).toBe("40 totes");
    expect(onboardingProgress(s).done).toBe(8);
  });
});
