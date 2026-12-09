// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — a project's build progress, for the customer to follow
//
// The builder marks steps done in the 3D guide; each one is kept on the
// project with when it was marked (structure_projects.build_done, a map of
// step id → ISO time). The customer's project page shows it read-only:
// how far along, phase by phase, and when it last moved.
// ═══════════════════════════════════════════════════════════════════════════

import { buildSteps, PHASE_NAMES, type BuildPhase } from "@/lib/structures/build-steps";
import { frameStructure } from "@/lib/structures/framing";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import type { StructureSpec } from "@/lib/structures/spec";

export type BuildDone = Record<string, string>;

export interface ProgressStep {
  id: string;
  title: string;
  phase: BuildPhase;
}

/** The guide's steps for a design, as the progress names them */
export function progressSteps(spec: StructureSpec): ProgressStep[] {
  const framing = frameStructure(spec);
  const lines = takeoff(spec, framing, buildSurfaces(spec, framing)).lines;
  return buildSteps(spec, framing, lines).map((s) => ({ id: s.id, title: s.title, phase: s.phase }));
}

const STEP_ID = /^[a-z0-9][a-z0-9-]{0,79}$/;

/** A stored map read safely: step ids to valid times, nothing else */
export function readBuildDone(raw: unknown): BuildDone {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: BuildDone = {};
  for (const [id, at] of Object.entries(raw as Record<string, unknown>)) {
    if (STEP_ID.test(id) && typeof at === "string" && !Number.isNaN(Date.parse(at))) out[id] = at;
  }
  return out;
}

/** Mark a step done (keeping when it was first marked) or not done */
export function markStep(done: BuildDone, id: string, on: boolean, now: Date): BuildDone {
  const next = { ...done };
  if (on) next[id] = done[id] ?? now.toISOString();
  else delete next[id];
  return next;
}

export interface PhaseProgress {
  phase: BuildPhase;
  name: string;
  done: number;
  total: number;
}

export interface BuildProgress {
  done: number;
  total: number;
  phases: PhaseProgress[];
  steps: (ProgressStep & { doneAt: string | null })[];
  /** The latest step marked, ISO */
  lastAt: string | null;
}

/** The progress against the design's steps; marks for steps it no longer has are left out */
export function buildProgress(steps: ProgressStep[], done: BuildDone): BuildProgress {
  const phases: PhaseProgress[] = [];
  let lastAt: string | null = null;
  const withDates = steps.map((s) => {
    const doneAt = done[s.id] ?? null;
    let p = phases.find((x) => x.phase === s.phase);
    if (!p) phases.push((p = { phase: s.phase, name: PHASE_NAMES[s.phase], done: 0, total: 0 }));
    p.total++;
    if (doneAt) {
      p.done++;
      if (!lastAt || doneAt > lastAt) lastAt = doneAt;
    }
    return { ...s, doneAt };
  });
  return { done: withDates.filter((s) => s.doneAt).length, total: steps.length, phases, steps: withDates, lastAt };
}
