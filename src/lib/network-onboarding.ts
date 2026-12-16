// ═══════════════════════════════════════════════════════════════════════════
// Network onboarding status: where each invited location is in getting set
// up, for the parent company's dashboard. One list from invite to first
// booking; the first step not done is "what's next".
// ═══════════════════════════════════════════════════════════════════════════

export type OnboardingStepKey = "invited" | "opened" | "joined" | "packages" | "payments" | "totes" | "live" | "booking";

export interface OnboardingStep {
  key: OnboardingStepKey;
  label: string;
  done: boolean;
  /** What it says when done (counts, dates) */
  detail?: string;
}

export interface OnboardingInput {
  /** Still an invite (not joined yet) */
  invite?: { openedAt: string | null };
  /** Joined: its booking site's setup */
  location?: {
    packages: number;
    payments: boolean;
    totes: number;
    live: boolean;
    bookingsEver: number;
  };
}

export const ONBOARDING_LABELS: Record<OnboardingStepKey, string> = {
  invited: "Invited",
  opened: "Opened invite",
  joined: "Joined",
  packages: "Packages set",
  payments: "Payments connected",
  totes: "Totes in tote manager",
  live: "Live",
  booking: "First booking",
};

/** What each step asks of the location, as "next step" text. */
export const ONBOARDING_NEXT: Record<OnboardingStepKey, string> = {
  invited: "Send them their invite link",
  opened: "They haven't opened their invite yet: resend it or give them a call",
  joined: "They opened the invite but haven't set up their site yet",
  packages: "Add their packages and prices",
  payments: "Connect Stripe so customers can pay online",
  totes: "Add their totes to the tote manager and print the QR labels",
  live: "Put their booking site live",
  booking: "Live and waiting for their first booking",
};

export function onboardingSteps(input: OnboardingInput): OnboardingStep[] {
  const l = input.location;
  const joined = !!l;
  const step = (key: OnboardingStepKey, done: boolean, detail?: string): OnboardingStep => ({ key, label: ONBOARDING_LABELS[key], done, detail });
  return [
    step("invited", true),
    step("opened", joined || !!input.invite?.openedAt),
    step("joined", joined),
    step("packages", !!l && l.packages > 0, l && l.packages > 0 ? `${l.packages} ${l.packages === 1 ? "package" : "packages"}` : undefined),
    step("payments", !!l?.payments),
    step("totes", !!l && l.totes > 0, l && l.totes > 0 ? `${l.totes} ${l.totes === 1 ? "tote" : "totes"}` : undefined),
    step("live", !!l?.live),
    step("booking", !!l && l.bookingsEver > 0, l && l.bookingsEver > 0 ? `${l.bookingsEver} ${l.bookingsEver === 1 ? "booking" : "bookings"}` : undefined),
  ];
}

/** The first step not done, or null when it's all done. */
export function nextOnboardingStep(steps: OnboardingStep[]): OnboardingStep | null {
  return steps.find((s) => !s.done) ?? null;
}

/** "3 of 8" */
export function onboardingProgress(steps: OnboardingStep[]): { done: number; total: number } {
  return { done: steps.filter((s) => s.done).length, total: steps.length };
}
