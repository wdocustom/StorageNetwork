// Inventory page: one shopping list for several jobs, and leftover boards
// counted by length.

import { calculateNetPurchaseList, type LumberOffcut, type MaterialInventory, type NetPurchaseResult, type RawJobNeeds } from "@/utils/inventoryManager";

export interface StockJob {
  id: string;
  name: string;
  /** "YYYY-MM-DD", or null before a date is set */
  date: string | null;
  needs: RawJobNeeds;
}

/**
 * What to buy for these jobs together. Each job's own list counts on the
 * whole shelf, so two lists can both use up the same boards; this one can't.
 */
export function shoppingFor(jobs: StockJob[], inventory: MaterialInventory): NetPurchaseResult {
  const sum = (pick: (n: RawJobNeeds) => number | undefined) => jobs.reduce((n, j) => n + (pick(j.needs) ?? 0), 0);
  return calculateNetPurchaseList(
    {
      screws_1_5_8: sum((n) => n.screws_1_5_8),
      screws_3: sum((n) => n.screws_3),
      screws_1: sum((n) => n.screws_1),
      plywood_strips: sum((n) => n.plywood_strips),
      plywood_strips_mini: sum((n) => n.plywood_strips_mini),
      plywood_top_sheets: sum((n) => n.plywood_top_sheets),
      plywood_shelving_sheets: sum((n) => n.plywood_shelving_sheets),
      plywood_addon_sheets: sum((n) => n.plywood_addon_sheets),
      lumber_boards: sum((n) => n.lumber_boards),
      totes: sum((n) => n.totes),
      wheel_kits: sum((n) => n.wheel_kits),
      lumber_part_lengths: jobs.flatMap((j) => j.needs.lumber_part_lengths ?? []),
      rails_2x4_pieces: sum((n) => n.rails_2x4_pieces),
      rails_2x4_boards: sum((n) => n.rails_2x4_boards),
    },
    inventory
  );
}

export interface Leftover {
  length: number;
  count: number;
}

const sixteenth = (n: number) => Math.round(n * 16) / 16;

/** [48, 48, 30] → 48 in ×2, 30 in ×1, longest first */
export function groupLeftovers(offcuts: LumberOffcut[]): Leftover[] {
  const counts = new Map<number, number>();
  for (const o of offcuts) counts.set(sixteenth(o.length), (counts.get(sixteenth(o.length)) ?? 0) + 1);
  return [...counts].map(([length, count]) => ({ length, count })).sort((a, b) => b.length - a.length);
}

export const ungroupLeftovers = (groups: Leftover[]): LumberOffcut[] => groups.flatMap((g) => Array.from({ length: g.count }, () => ({ length: g.length })));
