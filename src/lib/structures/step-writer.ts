// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the build steps' wording, checked
//
// The build steps (build-steps.ts) are worked out from the frame: every
// length, count, spacing and mark is the engine's. A writer (Gemini, on the
// server) may reword a step so it reads like a carpenter explaining it, and
// add one tip. It may not change the numbers. This file is the gate: a
// rewrite is kept only if it carries exactly the step's own numbers and
// marks, no more and no fewer; otherwise the engine's wording stands.
// ═══════════════════════════════════════════════════════════════════════════

import "server-only";
import { cutHow, type BuildStep } from "@/lib/structures/build-steps";

export interface StepWording {
  instructions: string[];
  /** One practical tip for the step, or none */
  tip?: string;
}

/** Rewordings by step id. A step not here keeps the engine's text. */
export type StepWritings = Record<string, StepWording>;

const MAX_LINE = 320;
const MAX_TIP = 220;

/**
 * The numbers in a piece of text, normalized so "16 in" and "16"" compare
 * equal: whole numbers, decimals and fractions, each with its unit mark if
 * it has one. 2×4 is two numbers (2 and 4).
 */
export function numbersIn(text: string): string[] {
  const out: string[] = [];
  const re = /(\d+(?:\.\d+)?(?:\/\d+)?)/g;
  for (const m of text.matchAll(re)) out.push(m[1]);
  return out;
}

const counts = (xs: string[]) => {
  const c = new Map<string, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  return c;
};

/** Kinds of fastener a sentence names: a rewrite may not swap one for another, add one or drop one */
const FASTENER_WORDS = ["post cap", "bolt", "screw", "nail", "glue", "staple", "strap", "hanger"];
const fastenersIn = (text: string) => new Set(FASTENER_WORDS.filter((w) => text.toLowerCase().includes(w)));

/** Cut-list marks named in text: a capital letter or two standing alone */
function marksIn(text: string, known: Set<string>): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/\b([A-Z]{1,2})\b/g)) if (known.has(m[1])) out.add(m[1]);
  return out;
}

/**
 * Keep a rewrite only if it says the same thing with the same numbers:
 * the same number of instructions, every number of the original (with its
 * count) and no number the step doesn't already have anywhere, the same
 * cut-list marks, and nothing overlong. The tip may only use numbers the
 * step already has.
 */
export function checkWording(step: BuildStep, w: unknown): StepWording | null {
  if (!w || typeof w !== "object") return null;
  const { instructions, tip } = w as { instructions?: unknown; tip?: unknown };
  if (!Array.isArray(instructions) || instructions.length !== step.instructions.length) return null;
  const lines = instructions.map((t) => (typeof t === "string" ? t.replace(/\s+/g, " ").trim() : ""));
  if (lines.some((t) => t.length === 0 || t.length > MAX_LINE)) return null;

  // Every number the original instructions use, as often as it uses it
  const before = counts(step.instructions.flatMap(numbersIn));
  const after = counts(lines.flatMap(numbersIn));
  for (const [n, k] of before) if ((after.get(n) ?? 0) < k) return null;
  // Nothing new: any extra number must already be somewhere in the step
  const known = new Set([
    ...numbersIn(step.title),
    ...step.instructions.flatMap(numbersIn),
    ...step.checks.flatMap(numbersIn),
    ...step.parts.flatMap((p) => numbersIn(`${p.qty} ${p.label}`)),
  ]);
  for (const n of after.keys()) if (!known.has(n)) return null;

  const marks = new Set(step.parts.map((p) => p.mark));
  const marksBefore = marksIn(step.instructions.join(" "), marks);
  const marksAfter = marksIn(lines.join(" "), marks);
  if (marksBefore.size !== marksAfter.size || [...marksBefore].some((m) => !marksAfter.has(m))) return null;

  // The same kinds of fastener, line by line: "a post cap" mustn't become "bolts or screws"
  for (const [i, line] of lines.entries()) {
    const a = fastenersIn(step.instructions[i]);
    const b = fastenersIn(line);
    if (a.size !== b.size || [...a].some((w) => !b.has(w))) return null;
  }

  let cleanTip: string | undefined;
  if (typeof tip === "string") {
    const t = tip.replace(/\s+/g, " ").trim();
    const stepFasteners = fastenersIn([...step.instructions, ...step.fastenings.map((f) => `${f.joint} ${f.use}`)].join(" "));
    if (t.length > 0 && t.length <= MAX_TIP && numbersIn(t).every((n) => known.has(n)) && [...fastenersIn(t)].every((w) => stepFasteners.has(w))) cleanTip = t;
  }
  return { instructions: lines, ...(cleanTip ? { tip: cleanTip } : {}) };
}

/** Check a writer's whole answer: what passes is kept, step by step */
export function checkWritings(steps: BuildStep[], answer: unknown): StepWritings {
  const out: StepWritings = {};
  if (!answer || typeof answer !== "object") return out;
  const byId = new Map<string, unknown>();
  const list = (answer as { steps?: unknown }).steps;
  if (Array.isArray(list)) for (const s of list) if (s && typeof s === "object" && typeof (s as { id?: unknown }).id === "string") byId.set((s as { id: string }).id, s);
  for (const step of steps) {
    const ok = checkWording(step, byId.get(step.id));
    if (ok) out[step.id] = ok;
  }
  return out;
}

/** What the writer is asked: the steps as JSON, and the rules checkWording enforces */
export function stepWriterPrompt(headline: string, steps: BuildStep[]): string {
  const body = steps.map((s) => ({
    id: s.id,
    title: s.title,
    instructions: s.instructions,
    checks: s.checks,
    parts: s.parts.map((p) => `${p.mark}: ${p.qty} × ${p.label}`),
  }));
  return [
    `You are an experienced carpenter editing the step-by-step instructions for building a ${headline}, written for a careful first-time builder.`,
    "",
    "For each step, rewrite its instructions so they're clear and easy to follow on site, and add one short practical tip a pro would give for that step (a technique, an order of work, or a mistake to avoid).",
    "",
    "Rules:",
    "- Keep exactly the same number of instructions per step, in the same order, each covering the same action.",
    "- Keep every measurement, count, spacing and size exactly as written, character for character (for example 7' 8-5/8\", 16\" on center, 2×4). Do not convert, round or add any measurement.",
    "- Keep part marks (like AD or K) exactly where they're used. Don't add marks.",
    "- Name the same fasteners each instruction names (nails, screws, bolts, a post cap, glue), no others, and don't replace a specific instruction with a vaguer one such as \"as the plans show\".",
    "- The tip must not contain any number that isn't already in that step.",
    "- Plain American English, second person, short sentences. No headings, no markdown, no emoji.",
    "- Don't mention codes, permits or safety gear unless the step already does.",
    "",
    "Steps (JSON):",
    JSON.stringify(body),
  ].join("\n");
}

// ── Questions about a step ───────────────────────────────────────────────

const MAX_ANSWER = 900;

/** The facts a question about a step is answered from: the step itself and the design's headline */
export function stepFacts(headline: string, step: BuildStep): string {
  return [
    `Design: ${headline}.`,
    `Step: ${step.title}.`,
    `Instructions: ${step.instructions.join(" ")}`,
    step.checks.length ? `Checks: ${step.checks.join(" ")}` : "",
    step.parts.length
      ? `Parts (mark: count × name, length in inches, ends): ${step.parts.map((p) => `${p.mark}: ${p.qty} × ${p.label}, ${Math.round(p.length * 16) / 16}, ${cutHow(p.cut) ?? "square ends"}`).join("; ")}.`
      : "",
    step.fastenings.length ? `Fasteners: ${step.fastenings.map((f) => `${f.joint}: ${f.use}, ${f.where}${f.source === "default" ? " (a common choice, not from a code table)" : ""}`).join("; ")}.` : "",
    step.materials.length ? `Materials: ${step.materials.map((m) => `${m.qty} ${m.label}`).join("; ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** What a builder's question is asked as */
export function questionPrompt(headline: string, step: BuildStep, question: string): string {
  return [
    "You are an experienced carpenter helping a first-time builder on site with one step of their build. Answer their question in plain American English, in at most 120 words, no markdown.",
    "",
    "Use only the facts below for any measurement, count, size or spacing. Never give a measurement, count, fastener size, span or spacing that isn't in the facts: if the answer needs one, say to check the building plans or the maker's instructions. For anything about load, spans, codes or permits, say to check with the local building department. If the question isn't about building this, say you can only help with this build.",
    "",
    "Facts:",
    stepFacts(headline, step),
    "",
    `Question: ${question}`,
  ].join("\n");
}

/**
 * Keep an answer only if every number in it is one the step's facts carry
 * (small counting words aside); otherwise null, and the guide says to check
 * the plans instead of showing a number the engine didn't work out.
 */
export function checkAnswer(headline: string, step: BuildStep, answer: string): string | null {
  const text = answer.replace(/\s+/g, " ").trim();
  if (!text || text.length > MAX_ANSWER) return null;
  const known = new Set(numbersIn(stepFacts(headline, step)));
  for (const n of numbersIn(text)) if (!known.has(n) && !["1", "2", "3"].includes(n)) return null;
  return text;
}
