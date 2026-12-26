// Where each outreach prospect stands, in the order it happens. Rules only
// (outreach-steps.test.ts).

import type { ProspectView } from "@/lib/server/tote-prospects";

export const STEPS = ["new", "offered", "yes", "opened", "joined", "closed"] as const;
export type Step = (typeof STEPS)[number];
export type StepCounts = Record<Step, number>;

export const STEP_LABEL: Record<Step, string> = {
  new: "To message",
  offered: "Offered",
  yes: "Said yes",
  opened: "Opened it",
  joined: "Signed up",
  closed: "Closed",
};

export const STEP_ABOUT: Record<Step, string> = {
  new: "We've built their free lead pack, or it's on the way. Grokbot offers it next.",
  offered: "Grokbot has messaged them. No answer yet.",
  yes: "They want the pack but haven't opened it.",
  opened: "They've looked at their pack and haven't signed up yet.",
  joined: "They're on Storage Network now.",
  closed: "Said no, skipped, or the pack didn't build.",
};

type P = Pick<ProspectView, "status" | "pack" | "sent"> & Partial<Pick<ProspectView, "asked">>;

export function stepOf(p: P): Step {
  if (p.pack?.signedUp) return "joined";
  if (p.sent.declined || p.status === "skipped" || p.status === "failed") return "closed";
  if ((p.pack?.views ?? 0) > 0) return "opened";
  if (p.asked || p.sent.saidYes || p.sent.link) return "yes";
  return p.sent.intro ? "offered" : "new";
}

export function stepCounts(list: P[]): StepCounts {
  const out: StepCounts = { new: 0, offered: 0, yes: 0, opened: 0, joined: 0, closed: 0 };
  for (const p of list) out[stepOf(p)]++;
  return out;
}
