// A design as it may be built, shown, shared or printed: whatever its run
// clashes with put right (resolveRunConflicts). Null when a clash can't be
// put right on its own: such a design isn't saved, unlocked or printed.

import { hasRunConflicts, resolveRunConflicts } from "@/lib/structures/designer/edits";
import type { StructureSpec } from "@/lib/structures/spec";

export function settledSpec(spec: StructureSpec): StructureSpec | null {
  const { spec: next } = resolveRunConflicts(spec);
  return hasRunConflicts(next) ? null : next;
}

export const RUN_CONFLICT_ERROR = "The run is built over a door or opening on its wall. Move the run or that opening, then try again.";
