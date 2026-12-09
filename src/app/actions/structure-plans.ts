"use server";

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
// Only for a paid design, loaded here by its token: the client can't send a
// prompt of its own.
// ═══════════════════════════════════════════════════════════════════════════

import { createHash } from "node:crypto";
import { generateObject } from "ai";
import { z } from "zod";
import { getChatModel, getFallbackModel, hasChatProvider } from "@/lib/ai-provider";
import { loadDesign } from "@/lib/server/design-unlock";
import { buildSteps } from "@/lib/structures/build-steps";
import { frameStructure } from "@/lib/structures/framing";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { projectHeadline } from "@/lib/structures/projects";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import { checkWritings, stepWriterPrompt, type StepWritings } from "@/lib/structures/step-writer";

const AnswerSchema = z.object({
  steps: z.array(
    z.object({
      id: z.string(),
      instructions: z.array(z.string()),
      tip: z.string().optional(),
    }),
  ),
});

// Same design, same words: a download a minute later doesn't ask again
const CACHE = new Map<string, StepWritings>();
const CACHE_MAX = 200;

/** Reworded build steps for a paid design, by step id. Empty when there's nothing better than the engine's text. */
export async function writePlanSteps(token: string): Promise<StepWritings> {
  try {
    const design = await loadDesign(token);
    if (!design?.paid || !hasChatProvider()) return {};
    const spec = design.spec;
    const key = createHash("sha256").update(JSON.stringify(spec)).digest("hex");
    const hit = CACHE.get(key);
    if (hit) return hit;

    const framing = frameStructure(spec);
    const lines = takeoff(spec, framing, buildSurfaces(spec, framing)).lines;
    const steps = buildSteps(spec, framing, lines);

    const models = [getChatModel(), getFallbackModel()].filter((m) => m !== null);
    for (const model of models) {
      try {
        const { object } = await generateObject({
          model,
          schema: AnswerSchema,
          prompt: stepWriterPrompt(projectHeadline(spec), steps),
          temperature: 0.3,
          providerOptions: { google: { thinkingConfig: { thinkingLevel: "low" } } },
          abortSignal: AbortSignal.timeout(25_000),
        });
        const kept = checkWritings(steps, object);
        if (CACHE.size >= CACHE_MAX) CACHE.delete(CACHE.keys().next().value!);
        CACHE.set(key, kept);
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
