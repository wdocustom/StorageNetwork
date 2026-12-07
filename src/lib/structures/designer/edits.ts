// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — designer edits
//
// Every change the designer makes to a spec goes through here: pure
// functions from one spec to the next. edit() copies the spec, applies the
// change and re-reads it through the schema, so the designer can never hold
// a spec that wouldn't save (an edit the schema refuses changes nothing).
//
// Openings stay on their wall: a size change or a move keeps each one's
// rough opening inside the wall's ends (OPENING_EDGE), and a new opening
// goes where it has the most room.
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import { roughOpening } from "@/lib/structures/framing/openings";
import { PRESETS, type PresetId } from "@/lib/structures/presets";
import { MIDCO_DOOR_SIZES } from "@/lib/structures/rules/products";
import { StructureSpecSchema, type Opening, type StructureSpec, type WallId } from "@/lib/structures/spec";

/** The opening types the designer offers (the ones Phase 1 frames) */
export const DESIGNER_OPENING_TYPES = ["door-prehung", "door-double", "door-barn-sitebuilt", "window"] as const;
export type DesignerOpeningType = (typeof DESIGNER_OPENING_TYPES)[number];

export const OPENING_NAMES: Record<DesignerOpeningType, string> = {
  "door-prehung": "Prehung door",
  "door-double": "French doors",
  "door-barn-sitebuilt": "Barn doors (build them)",
  window: "Window",
};

/** Rough openings offered for site-built doors, inches: built to fit, so any of these */
export const SITE_DOOR_SIZES = { widths: [36, 48, 60, 72], heights: [72, 76, 78] } as const;

/**
 * Clearance kept between a rough opening and the wall's outside end: a 2×4
 * wall's thickness (where the other wall's end sits) plus a king and a jack
 * and a spare stud. The framing engine has the final say (validate.ts).
 */
export const OPENING_EDGE = 3.5 + 3 * 1.5;

/** Width and depth limits the designer offers, inches (the schema allows more) */
export const SIZE_LIMITS = { width: { min: 48, max: 240 }, depth: { min: 48, max: 480 } } as const;

const DEFAULT_SIZE: Record<DesignerOpeningType, { width: number; height: number; sill: number }> = {
  // A 3/0 × 6/8 prehung (MIDCO p. 19)
  "door-prehung": { width: 35.75, height: 79.25, sill: 0 },
  // A 5/0 × 6/8 French pair
  "door-double": { width: 60, height: 79.25, sill: 0 },
  // A 5 ft × 6 ft 6 in opening for a pair of site-built doors
  "door-barn-sitebuilt": { width: 60, height: 78, sill: 0 },
  // MIDCO 24 × 36 aluminum, the presets' window and sill
  window: { width: 24, height: 36, sill: 46 },
};

/** Copy, change, re-check. Returns the original spec when the result isn't valid. */
export function edit(spec: StructureSpec, change: (draft: StructureSpec) => void): StructureSpec {
  const draft = structuredClone(spec);
  change(draft);
  const parsed = StructureSpecSchema.safeParse(draft);
  return parsed.success ? parsed.data : spec;
}

/** Outside length of a wall line */
export function wallLength(spec: StructureSpec, wall: WallId): number {
  return wall === "front" || wall === "back" ? spec.width : spec.depth;
}

/** Half the rough opening's width, or of the unit when it has no standard rough opening */
function roughHalfWidth(opening: Opening): number {
  const ro = roughOpening({ ...opening, offset: 0 });
  return ro ? (ro.s1 - ro.s0) / 2 : opening.width / 2;
}

/** Where an opening's center may go on its wall: [min, max] inches from the left end */
export function offsetRange(spec: StructureSpec, opening: Opening): [number, number] {
  const length = wallLength(spec, opening.wall);
  const half = roughHalfWidth(opening);
  const min = half + OPENING_EDGE;
  const max = length - half - OPENING_EDGE;
  return min <= max ? [min, max] : [length / 2, length / 2];
}

const clamp = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, v));
const half = (v: number) => Math.round(v * 2) / 2;

/** Keep every opening's center within its wall (after a size change) */
function keepOpeningsOnWalls(draft: StructureSpec) {
  for (const o of draft.openings) o.offset = clamp(o.offset, offsetRange(draft, o));
}

export function applyPreset(spec: StructureSpec, id: PresetId): StructureSpec {
  // Keep the buyer's site and finishes: they don't belong to the preset
  return edit(PRESETS[id], (d) => {
    d.site = structuredClone(spec.site);
    d.finishes = structuredClone(spec.finishes);
  });
}

export function setSize(spec: StructureSpec, size: { width?: number; depth?: number; wallHeight?: number }): StructureSpec {
  return edit(spec, (d) => {
    if (size.width !== undefined) d.width = clamp(size.width, [SIZE_LIMITS.width.min, SIZE_LIMITS.width.max]);
    if (size.depth !== undefined) d.depth = clamp(size.depth, [SIZE_LIMITS.depth.min, SIZE_LIMITS.depth.max]);
    if (size.wallHeight !== undefined) d.wallHeight = size.wallHeight;
    keepOpeningsOnWalls(d);
  });
}

/** A fresh id for a new opening of this type: "door", "door-2", "window-3" */
function newOpeningId(spec: StructureSpec, type: DesignerOpeningType): string {
  const base = type === "window" ? "window" : "door";
  const taken = new Set(spec.openings.map((o) => o.id));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}

/**
 * The center, in 1/2" steps, that leaves the most room between this
 * opening's rough opening and the others on the wall; the middle of an
 * empty wall.
 */
export function bestOffset(spec: StructureSpec, opening: Opening): number {
  const [min, max] = offsetRange(spec, opening);
  const others = spec.openings.filter((o) => o.wall === opening.wall && o.id !== opening.id);
  const length = wallLength(spec, opening.wall);
  if (others.length === 0) return clamp(half(length / 2), [min, max]);
  const myHalf = roughHalfWidth(opening);
  let best = clamp(length / 2, [min, max]);
  let bestRoom = -Infinity;
  for (let s = Math.ceil(min * 2) / 2; s <= max + 1e-9; s += 0.5) {
    const room = Math.min(...others.map((o) => Math.abs(o.offset - s) - roughHalfWidth(o) - myHalf));
    // Ties go to the position nearer the middle
    if (room > bestRoom + 1e-9 || (Math.abs(room - bestRoom) < 1e-9 && Math.abs(s - length / 2) < Math.abs(best - length / 2))) {
      bestRoom = room;
      best = s;
    }
  }
  return best;
}

export function addOpening(spec: StructureSpec, type: DesignerOpeningType, wall: WallId): { spec: StructureSpec; id: string } {
  const id = newOpeningId(spec, type);
  const size = DEFAULT_SIZE[type];
  const opening: Opening = { id, type, wall, offset: wallLength(spec, wall) / 2, ...size, header: "auto", swing: "out" };
  opening.offset = bestOffset(spec, opening);
  const next = edit(spec, (d) => {
    d.openings.push(opening);
  });
  return { spec: next, id: next === spec ? "" : id };
}

/** Turn the loft on or off, or change it */
export function setLoft(spec: StructureSpec, loft: StructureSpec["loft"]): StructureSpec {
  return edit(spec, (d) => {
    if (loft) d.loft = { ...loft, depth: clamp(loft.depth, [24, Math.min(240, loft.side === "both" ? d.depth / 2 : d.depth - 24)]) };
    else delete d.loft;
  });
}

/** Add a ramp on a wall (at its first door), change it, or take it off */
export function setRamp(spec: StructureSpec, ramp: StructureSpec["ramp"]): StructureSpec {
  return edit(spec, (d) => {
    if (ramp) d.ramp = ramp;
    else delete d.ramp;
  });
}

export function removeOpening(spec: StructureSpec, id: string): StructureSpec {
  return edit(spec, (d) => {
    d.openings = d.openings.filter((o) => o.id !== id);
  });
}

/**
 * Change an opening. Moving it to another wall finds it the roomiest spot
 * there; a new size or offset is kept on the wall. Changing a door's type
 * keeps its height and picks the nearest width the new kind comes in.
 */
export function updateOpening(spec: StructureSpec, id: string, patch: Partial<Omit<Opening, "id">>): StructureSpec {
  return edit(spec, (d) => {
    const o = d.openings.find((x) => x.id === id);
    if (!o) return;
    const typeChanged = patch.type !== undefined && patch.type !== o.type;
    Object.assign(o, patch);
    if (typeChanged) {
      if (o.type === "window") Object.assign(o, DEFAULT_SIZE.window);
      else if (o.type === "door-barn-sitebuilt") {
        o.width = SITE_DOOR_SIZES.widths.reduce((a, b) => (Math.abs(b - o.width) < Math.abs(a - o.width) ? b : a));
        o.height = SITE_DOOR_SIZES.heights.reduce((a, b) => (Math.abs(b - o.height) < Math.abs(a - o.height) ? b : a));
        o.sill = 0;
        o.swing = "out";
      } else {
        const widths = o.type === "door-double" ? MIDCO_DOOR_SIZES.widths.french : MIDCO_DOOR_SIZES.widths.single;
        o.width = widths.reduce((a, b) => (Math.abs(b - o.width) < Math.abs(a - o.width) ? b : a));
        o.sill = 0;
        if (!MIDCO_DOOR_SIZES.heights.includes(o.height)) o.height = DEFAULT_SIZE[o.type as DesignerOpeningType].height;
      }
    }
    if (patch.wall !== undefined && patch.offset === undefined) o.offset = bestOffset(d, o);
    o.offset = clamp(o.offset, offsetRange(d, o));
  });
}
