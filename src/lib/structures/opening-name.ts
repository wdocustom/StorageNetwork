// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — an opening by name, the way a buyer would say it
//
// "the vent on the back wall", or "the second vent on the back wall" when
// the wall has more than one (counted from the wall's left end, seen from
// outside). For checks and labels: an opening's id ("vent-back-2") is the
// design's own key, never shown.
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import type { Opening, OpeningType } from "@/lib/structures/spec";

const NOUN: Record<OpeningType, string> = {
  "door-prehung": "door",
  "door-double": "double door",
  "door-barn-sitebuilt": "barn door",
  rollup: "roll-up door",
  window: "window",
  transom: "transom window",
  "vent-gable": "gable vent",
  "pop-door": "pop door",
  cleanout: "clean-out door",
  "egg-door": "egg door",
  vent: "vent",
};

const ORDINAL = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"];

/** What an opening is called alone: "vent", "pop door" */
export const openingNoun = (type: OpeningType) => NOUN[type] ?? "opening";

/** "the vent on the back wall"; `start` capitalizes it to open a sentence */
export function openingName(openings: readonly Opening[], id: string, start = false): string {
  const o = openings.find((x) => x.id === id);
  if (!o) return start ? "That opening" : "that opening";
  const noun = openingNoun(o.type);
  const alike = openings.filter((x) => x.wall === o.wall && openingNoun(x.type) === noun).sort((a, b) => a.offset - b.offset);
  const i = alike.findIndex((x) => x.id === id);
  const which = alike.length > 1 ? `${ORDINAL[i] ?? `no. ${i + 1}`} ` : "";
  const name = `the ${which}${noun} on the ${o.wall} wall`;
  return start ? name[0].toUpperCase() + name.slice(1) : name;
}
