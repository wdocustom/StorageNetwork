"use server";

import { TtlCache } from "@/lib/cache";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the building plans' step wording (server)
//
// The engine works out every step of a shed or coop build from its frame.
// Here Gemini rewords those steps so they read like a carpenter talking you
// through it, with one tip each, and step-writer.ts keeps only rewrites
// that carry exactly the engine's numbers and marks. Anything that fails,
// times out or isn't configured falls back to the engine's own words: the
// plans never wait on, or depend on, the model.
//
// Only for a paid design (loaded here by its token) or an installer's own
// project (checked against the signed-in account): the client can't send a
// design or a prompt of its own.
// ═══════════════════════════════════════════════════════════════════════════

import { createHash } from "node:crypto";
import { generateObject, generateText } from "ai";
import { z } from "zod";
import { getChatModel, getFallbackModel, hasChatProvider } from "@/lib/ai-provider";
import { loadDesign } from "@/lib/server/design-unlock";
import { designerAccount } from "@/lib/server/designer-access";
import { getServiceClient } from "@/lib/supabase-server";
import { parseSpec, type StructureSpec } from "@/lib/structures/spec";
import { buildSteps } from "@/lib/structures/build-steps";
import { frameStructure } from "@/lib/structures/framing";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { projectHeadline } from "@/lib/structures/projects";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { checkAnswer, checkWritings, questionPrompt, stepWriterPrompt, type StepWritings } from "@/lib/structures/step-writer";
import { structurePlansData } from "@/lib/server/structure-guide";
import type { StructurePlansData } from "@/lib/structures/guide-data";

const AnswerSchema = z.object({
  steps: z.array(
    z.object({
      id: z.string(),
      instructions: z.array(z.string()),
      tip: z.string().optional(),
    }),
  ),
});

// Same design, same words: kept a month (in Redis when it's set up, so every
// server shares it), so opening the guide or the plans again doesn't ask again
const CACHE = new TtlCache<StepWritings>(30 * 24 * 60 * 60 * 1000, "structures:step-writing");

/** Whose build the guide is following: a homeowner's paid design (its link token) or an installer's own project */
export type GuideSource = { design: string } | { project: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The design behind a source, only if the caller may build from it: a paid design, or the signed-in installer's own project */
async function specFor(source: GuideSource): Promise<StructureSpec | null> {
  if ("design" in source) {
    const d = await loadDesign(source.design);
    return d?.paid ? d.spec : null;
  }
  if (!UUID_RE.test(source.project)) return null;
  const me = await designerAccount();
  if (!me) return null;
  const { data } = await getServiceClient().from("structure_projects").select("spec").eq("id", source.project).eq("installer_id", me.id).is("archived_at", null).maybeSingle();
  return data ? parseSpec(data.spec) : null;
}

const sourceKey = (source: GuideSource) => ("design" in source ? `d:${source.design}` : `p:${source.project}`);

/** Reworded build steps for a paid design, by step id. Empty when there's nothing better than the engine's text. */
export async function writePlanSteps(source: GuideSource): Promise<StepWritings> {
  try {
    if (!hasChatProvider()) return {};
    const spec = await specFor(source);
    if (!spec) return {};
    const framing = frameStructure(spec);
    const lines = takeoff(spec, framing, buildSurfaces(spec, framing)).lines;
    const steps = buildSteps(spec, framing, lines);
    // Keyed by the steps' own words, so a change to the engine's wording is written afresh
    const key = createHash("sha256")
      .update(JSON.stringify([projectHeadline(spec), steps.map((s) => [s.id, s.title, s.instructions, s.checks])]))
      .digest("hex");
    const hit = await CACHE.get(key);
    if (hit) return hit;

    const models = [getChatModel(), getFallbackModel()].filter((m) => m !== null);
    for (const model of models) {
      try {
        const { object } = await generateObject({
          model,
          schema: AnswerSchema,
          prompt: stepWriterPrompt(projectHeadline(spec), steps),
          temperature: 0.3,
          providerOptions: { google: { thinkingConfig: { thinkingLevel: "low" } } },
          // A write-up takes about 20 s; a call cut off is still billed and isn't cached, so give it room
          abortSignal: AbortSignal.timeout(45_000),
        });
        const kept = checkWritings(steps, object);
        await CACHE.set(key, kept);
        return kept;
      } catch (err) {
        console.warn("[Structures] step writer failed:", err instanceof Error ? err.message : err);
      }
    }
  } catch (err) {
    console.warn("[Structures] step writer skipped:", err instanceof Error ? err.message : err);
  }
  return {};
}

// ── Questions about a step ───────────────────────────────────────────────

/** Questions a design may ask an hour: plenty for a build, not a free chat line */
const ASK_PER_HOUR = 30;
const asked = new Map<string, number[]>();

export type AskResult = { ok: true; answer: string } | { ok: false; error: string };

/**
 * A builder's question about one step of a paid design, answered from that
 * step's own facts. An answer carrying a number the plans don't is never
 * shown: the builder is sent to the plans instead.
 */
export async function askAboutStep(source: GuideSource, stepId: string, question: string): Promise<AskResult> {
  const q = typeof question === "string" ? question.replace(/\s+/g, " ").trim().slice(0, 400) : "";
  if (q.length < 3) return { ok: false, error: "Type a question first." };
  const spec = await specFor(source).catch(() => null);
  if (!spec) return { ok: false, error: "This design isn't open to questions." };
  if (!hasChatProvider()) return { ok: false, error: "Questions aren't available right now. Everything you need is in the step and the plans." };

  const now = Date.now();
  const key = sourceKey(source);
  const recent = (asked.get(key) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= ASK_PER_HOUR) return { ok: false, error: "That's a lot of questions for one hour. Try again a little later." };
  recent.push(now);
  asked.set(key, recent);
  const framing = frameStructure(spec);
  const steps = buildSteps(spec, framing, takeoff(spec, framing, buildSurfaces(spec, framing)).lines);
  const step = steps.find((s) => s.id === stepId);
  if (!step) return { ok: false, error: "That step isn't in this design." };
  const headline = projectHeadline(spec);

  const models = [getChatModel(), getFallbackModel()].filter((m) => m !== null);
  for (const model of models) {
    try {
      const { text } = await generateText({
        model,
        prompt: questionPrompt(headline, step, q),
        temperature: 0.3,
        providerOptions: { google: { thinkingConfig: { thinkingLevel: "low" } } },
        abortSignal: AbortSignal.timeout(20_000),
      });
      const answer = checkAnswer(headline, step, text);
      return answer
        ? { ok: true, answer }
        : { ok: true, answer: "That one needs a measurement this step doesn't give, so check your building plans (the drawing sheet named on this step) or the maker's instructions rather than guess." };
    } catch (err) {
      console.warn("[Structures] step question failed:", err instanceof Error ? err.message : err);
    }
  }
  return { ok: false, error: "Couldn't answer just now. Everything you need is in the step and the plans." };
}

/**
 * What the building plans draw for a paid design or an installer's own
 * project: the steps, cut list and construction drawings, worked out here.
 * Null for anything else; the browser lays the PDF out from this.
 */
export async function getStructurePlansData(source: GuideSource): Promise<StructurePlansData | null> {
  const spec = await specFor(source);
  return spec ? structurePlansData(spec) : null;
}
