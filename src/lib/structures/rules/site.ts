// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — site rules: the gravel pad and the critter skirt
//
// The same Rule<T> statuses as rules/framing.ts. Neither rule sizes a
// structural member: they set quantities on the materials list.
//
// Client-safe: no imports beyond the Rule type.
// ═══════════════════════════════════════════════════════════════════════════

import type { Rule } from "@/lib/structures/rules/framing";

/**
 * Gravel pad under skids: how far it runs past the building on every side,
 * and its compacted depth (inches). 3/4" crushed stone over landscape
 * fabric, held in by a treated 4×4 frame laid flat.
 */
export const GRAVEL_PAD: Rule<{ past: number; depth: number; frame: "4x4" }> = {
  id: "gravel-pad",
  value: { past: 12, depth: 4, frame: "4x4" },
  status: "owner",
  source:
    "Owner's call (December 2026): 12\" past the building on every side, 4\" deep compacted, 3/4\" crushed stone with fabric and a treated frame. It follows what shed makers and gravel suppliers commonly publish; no code or extension source found",
};

/**
 * Critter skirt: 1/2" 19-gauge hardware cloth fastened along the bottom of
 * the floor frame, down to grade, then laid flat outward and pinned. `apron`
 * is how far it runs out along the ground; `lap` how far it laps up the
 * floor frame (inches), as the vent cloth laps onto its framing.
 */
export const CRITTER_SKIRT: Rule<{ apron: number; lap: number; mesh: "1/2-hardware-cloth-19ga" }> = {
  id: "critter-skirt",
  value: { apron: 24, lap: 1, mesh: "1/2-hardware-cloth-19ga" },
  status: "brief",
  source: 'HANDOFF.md §4 Coops: "½″ 19-gauge hardware cloth ... buried apron or skirt (12–24″)"; the generous end of the range',
};
