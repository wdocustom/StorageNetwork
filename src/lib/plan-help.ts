// ═══════════════════════════════════════════════════════════════════════════
// "TEXT A BUILDER" — build help for DIY plan buyers (shared, no server code)
//
// The AI answers first, from the buyer's own plan. It hands the question to
// the owner (a text to his phone) when it isn't sure, when the question is
// about safety or changing the design, or when the buyer asks for a person.
// Tables: plan_help_threads / plan_help_messages (migration 202).
// ═══════════════════════════════════════════════════════════════════════════

import type { CompleteDIYPlan } from "@/app/actions/generate-plan";
import { unitTotalRows } from "@/lib/tote-plans";

export type PlanHelpRole = "buyer" | "ai" | "owner";
export type PlanHelpStatus = "ai" | "waiting_owner" | "owner_replied" | "closed";

export interface PlanHelpMessage {
  id: string;
  role: PlanHelpRole;
  body: string;
  context: string | null;
  createdAt: string;
}

export const PLAN_HELP_MAX_CHARS = 1000;
/** Buyer messages per thread per day, on top of the per-IP rate limit */
export const PLAN_HELP_DAILY_LIMIT = 40;
/** Don't text the owner again for the same thread within this window */
export const PLAN_HELP_ALERT_GAP_MIN = 20;

/** The AI ends its reply with this when a person should take over. */
export const HANDOFF_MARKER = "[[HANDOFF]]";

/** Split the AI's raw reply into the text to show and whether to hand off. */
export function parseAiReply(raw: string): { text: string; handoff: boolean } {
  const handoff = raw.includes(HANDOFF_MARKER);
  const text = raw.split(HANDOFF_MARKER).join("").trim();
  return { text, handoff };
}

/** The buyer asked for a person outright: skip the AI. */
export function wantsPerson(text: string): boolean {
  return /\b(real|actual|human|live)\s+(person|human|builder|someone)\b|\b(talk|speak|text|chat)\s+(to|with)\s+(a\s+|the\s+|someone|somebody|a\s+real|a\s+person|the\s+owner|the\s+builder|you\b)|\bnot\s+(a\s+)?(bot|robot|ai)\b|\bowner\b/i.test(
    text,
  );
}

/** Clean a buyer's message: trim, collapse blank runs, cap the length. */
export function cleanHelpText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, PLAN_HELP_MAX_CHARS);
}

/** Where the buyer is, e.g. "Module A · Build the Ladder Frames" (or null). */
export function cleanHelpContext(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/\s+/g, " ").trim().slice(0, 160);
  return s || null;
}

/**
 * The buyer's plan, as text the AI answers from: sizes, shopping list, cut
 * parts, and every step with its instructions, screws, tools and tips.
 */
export function planContextText(plan: CompleteDIYPlan): string {
  const lines: string[] = [];
  lines.push(`PLAN: ${plan.name}`);
  lines.push(`Summary: ${plan.summary}`);
  lines.push(
    `Overall size: ${plan.dimensions.totalWidth} wide × ${plan.dimensions.totalHeight} tall × ${plan.dimensions.depth} deep; ${plan.toteCount} totes; ${plan.moduleCount} module(s).`,
  );
  for (const u of plan.units) {
    lines.push(
      `Unit ${u.letter}: ${u.label} (${u.cols} across × ${unitTotalRows(u)} high), ${u.toteType} totes${u.sideways ? ", sideways" : ""}${u.hasWheels ? ", on casters" : ""}${u.hasTop ? ", plywood top" : ""}.`,
    );
  }
  lines.push("", "SHOPPING LIST:");
  for (const i of plan.shoppingList) lines.push(`- ${i.qty} × ${i.name}: ${i.detail}`);
  for (const t of plan.moduleTypes) {
    lines.push("", `MODULE TYPE ${t.letter} (build ${t.count}):`);
    lines.push("Cut parts for one module:");
    for (const p of t.parts) lines.push(`- ${p.qty} × ${p.name} at ${p.length} (${p.material})`);
    for (const st of t.steps) {
      lines.push(`Step ${st.stepNumber}: ${st.title}. ${st.instruction}`);
      if (st.materials.length) lines.push(`  Materials: ${st.materials.map((m) => `${m.qty} ${m.name}`).join(", ")}`);
      if (st.tools.length) lines.push(`  Tools: ${st.tools.map((x) => x.name + (x.detail ? ` (${x.detail})` : "")).join(", ")}`);
      if (st.screwType) lines.push(`  Screws: ${st.screwType.label}: ${st.screwType.description}`);
      if (st.proTip) lines.push(`  Tip: ${st.proTip}`);
    }
  }
  for (const u of plan.units) {
    if (!u.assemblySteps.length) continue;
    lines.push("", `UNIT ${u.letter} ASSEMBLY:`);
    for (const st of u.assemblySteps) lines.push(`Step ${st.stepNumber}: ${st.title}. ${st.instruction}`);
  }
  if (plan.plywoodNotes.length) lines.push("", "RIPPING / PLYWOOD NOTES:", ...plan.plywoodNotes.map((n) => `- ${n}`));
  if (plan.safetyNotes.length) lines.push("", "SAFETY:", ...plan.safetyNotes.map((n) => `- ${n}`));
  if (plan.generalNotes.length) lines.push("", "NOTES:", ...plan.generalNotes.map((n) => `- ${n}`));
  return lines.join("\n").slice(0, 24000);
}

export const PLAN_HELP_SYSTEM = `You are the build helper for Storage Network's DIY tote rack plans, answering a customer who bought these plans and is building right now, often on their phone in the garage.

Answer ONLY from the customer's plan below and general, standard carpentry practice. Be short and practical: 1 to 4 sentences, plain words, exact numbers from the plan when they help. Never invent a measurement, part, quantity or screw that isn't in the plan.

End your reply with ${HANDOFF_MARKER} when ANY of these is true (say what you safely can first, or nothing; don't mention a builder or a handoff yourself, the app tells them a builder is on the way):
- you are not sure, or the plan doesn't cover it
- they want to change the design (different size, tote, material or layout) beyond what the plan says
- it's about safety, a structural problem, a broken or failed part, or anchoring something that could tip
- they are upset, or ask for a person, the owner or a builder
- it's about their order, payment, refund or account

Otherwise, don't add the marker.`;
