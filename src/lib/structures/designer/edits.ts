// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — designer edits
//
// Every change the designer makes to a spec goes through here: pure
// functions from one spec to the next. edit() copies the spec, applies the
// change and re-reads it through the schema, so the designer can never hold
// a spec that wouldn't save (an edit the schema refuses changes nothing).
//
// Openings stay on their wall: a size change or a move keeps each one's
// framing (its kings and jacks, as the framing engine sizes them) inside
// the corner framing, and a new opening goes where it has the most room.
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import { frameStructure } from "@/lib/structures/framing";
import { NEST_BANK_ID, nestBankWidth, nestCenter, nestsFor, nestsMovable } from "@/lib/structures/framing/coop";
import { NOMINAL_DEPTH, requireStock } from "@/lib/structures/catalog";
import { roughOpening } from "@/lib/structures/framing/openings";
import { PRESETS, type PresetId } from "@/lib/structures/presets";
import { runLengthFor, tractorMaxRunLength } from "@/lib/structures/framing/run";
import { COOP_SPACE, NEST_BANK, POP_DOOR, ROOST_HEIGHT, VENT_PER_BIRD } from "@/lib/structures/rules/coop";
import { MIDCO_DOOR_SIZES } from "@/lib/structures/rules/products";
import { StructureSpecSchema, WALL_IDS, type Opening, type StructureSpec, type WallId } from "@/lib/structures/spec";

/** The opening types the designer offers (the ones the engine frames; the coop ones on coops) */
export const DESIGNER_OPENING_TYPES = ["door-prehung", "door-double", "door-barn-sitebuilt", "window", "pop-door", "cleanout", "vent"] as const;
export type DesignerOpeningType = (typeof DESIGNER_OPENING_TYPES)[number];
const COOP_ONLY: DesignerOpeningType[] = ["pop-door", "cleanout", "vent"];

/** What can be added to this design */
export const openingTypesFor = (spec: StructureSpec): DesignerOpeningType[] => DESIGNER_OPENING_TYPES.filter((t) => spec.kind === "coop" || !COOP_ONLY.includes(t));

export const OPENING_NAMES: Record<DesignerOpeningType, string> = {
  "door-prehung": "Prehung door",
  "door-double": "French doors",
  "door-barn-sitebuilt": "Barn doors (build them)",
  window: "Window",
  "pop-door": "Pop door",
  cleanout: "Clean-out door",
  vent: "Vent (hardware cloth)",
};

/** Coop openings are framed to the size given; these are the sizes offered */
export const COOP_OPENING_SIZES: Record<"pop-door" | "cleanout" | "vent", { widths: number[]; heights: number[] }> = {
  "pop-door": { widths: [10, 12, 14], heights: [12, 14, 16] },
  cleanout: { widths: [18, 24, 30, 36], heights: [12, 18, 24] },
  vent: { widths: [12, 16, 24, 32, 36, 40], heights: [6, 8, 12, 16, 24] },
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
/** A coop goes down to 2 ft each way */
export const COOP_SIZE_LIMITS = { width: { min: 24, max: 240 }, depth: { min: 24, max: 480 } } as const;

/** Wall height, subfloor to top of plates, inches: the spec's own range (StructureSpecSchema) */
export const WALL_HEIGHT_LIMITS = { min: 48, max: 144 } as const;

export function sizeLimits(spec: StructureSpec) {
  return spec.kind === "coop" ? COOP_SIZE_LIMITS : SIZE_LIMITS;
}

/**
 * Shell sizes offered for a coop, feet, width × length (outside of
 * framing): the list from the owner's coop checklist. Anything else is a
 * custom size.
 */
export const COOP_SHELL_SIZES: [number, number][] = [
  [2, 3], [3, 4], [4, 4], [4, 6], [4, 8], [5, 6], [5, 8], [6, 6], [6, 8],
  [6, 10], [6, 12], [7, 10], [7, 12], [8, 8], [8, 10], [8, 12], [8, 14], [8, 16],
];

const DEFAULT_SIZE: Record<DesignerOpeningType, { width: number; height: number; sill: number }> = {
  // A 3/0 × 6/8 prehung (MIDCO p. 19)
  "door-prehung": { width: 35.75, height: 79.25, sill: 0 },
  // A 5/0 × 6/8 French pair
  "door-double": { width: 60, height: 79.25, sill: 0 },
  // A 5 ft × 6 ft 6 in opening for a pair of site-built doors
  "door-barn-sitebuilt": { width: 60, height: 78, sill: 0 },
  // MIDCO 24 × 36 aluminum, the presets' window and sill
  window: { width: 24, height: 36, sill: 46 },
  // POP_DOOR's size, its rough opening on a rough sill on the bottom plate
  "pop-door": { ...POP_DOOR.value, sill: 3 },
  // Low, for raking bedding out
  cleanout: { width: 24, height: 18, sill: 3 },
  // At roost height, the lowest a vent should start
  vent: { width: 24, height: 12, sill: ROOST_HEIGHT.value },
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

/** The estimate from the rough opening alone: OPENING_EDGE past each side */
function roughRange(spec: StructureSpec, opening: Opening): [number, number] {
  const length = wallLength(spec, opening.wall);
  const half = roughHalfWidth(opening);
  const min = half + OPENING_EDGE;
  const max = length - half - OPENING_EDGE;
  return min <= max ? [min, max] : [length / 2, length / 2];
}

/**
 * Where an opening's center may go on its wall: [min, max] inches from the
 * left end. The framing engine sizes the opening's jacks and
 * kings (a wide door's header can take two jacks and two kings a side) and
 * the corner framing it must clear, so the opening is framed alone at the
 * middle of the wall and the range read from that. Where it can't be
 * framed there, the rough-opening estimate stands.
 */
export function offsetRange(spec: StructureSpec, opening: Opening): [number, number] {
  const rough = roughRange(spec, opening);
  const mid = wallLength(spec, opening.wall) / 2;
  // Alone: no other openings, and an inside nest box, so the nest bank's own opening can't clash with it
  const coop = spec.coop ? { ...spec.coop, nests: { ...spec.coop.nests, access: "interior" as const } } : undefined;
  const alone: StructureSpec = { ...spec, openings: [{ ...opening, offset: mid }], loft: undefined, ramp: undefined, coop };
  return framedRange(alone, opening.wall, opening.id, mid) ?? rough;
}

/** Frame `alone` and read where the opening `id`, framed at `mid`, may go on its wall; null if it wasn't framed */
function framedRange(alone: StructureSpec, wallId: WallId, id: string, mid: number): [number, number] | null {
  const wall = frameStructure(alone).walls.find((w) => w.id === wallId);
  const f = wall?.openings.find((o) => o.id === id);
  if (!wall || !f) return null;
  const min = wall.clear[0] + (mid - f.extent[0]);
  const max = wall.clear[1] - (f.extent[1] - mid);
  return min <= max ? [min, max] : [mid, mid];
}

// ── Nests ───────────────────────────────────────────────────────────────

/**
 * Where the nest bank's center may go on its wall, in 1/2" steps. A coop too small to
 * place its nests has the middle only. Outside nests hang over a framed
 * opening, so their range is read from the framing like a door's; a box
 * inside keeps its end panels clear of the corners.
 */
export function nestRange(spec: StructureSpec): [number, number] {
  const coop = spec.coop;
  if (!coop) return [0, 0];
  const length = wallLength(spec, coop.nests.side);
  const mid = length / 2;
  if (!nestsMovable(spec) || coop.nests.count === 0) return [mid, mid];
  const half = nestBankWidth(coop) / 2;
  if (coop.nests.access === "interior") {
    const edge = NOMINAL_DEPTH[spec.walls.stud] + requireStock(NEST_BANK.value.panel).thickness + half;
    return onGrid(edge <= length - edge ? [edge, length - edge] : [mid, mid], mid);
  }
  const alone: StructureSpec = { ...spec, openings: [], loft: undefined, ramp: undefined, coop: { ...coop, nests: { ...coop.nests, offset: mid } } };
  return onGrid(framedRange(alone, coop.nests.side, NEST_BANK_ID, mid) ?? [mid, mid], mid);
}

/** A range's ends moved inward onto the 1/2" grid the nests are placed on */
function onGrid([lo, hi]: [number, number], mid: number): [number, number] {
  const a = Math.ceil(lo * 2 - 1e-9) / 2;
  const b = Math.floor(hi * 2 + 1e-9) / 2;
  return a <= b ? [a, b] : [mid, mid];
}

/** Keep the nests' placement valid: none on a coop too small to place them, else on the wall */
function keepNestsOnWall(d: StructureSpec) {
  const nests = d.coop?.nests;
  if (!nests || nests.offset === undefined) return;
  if (!nestsMovable(d)) delete nests.offset;
  else {
    // On the 1/2" grid, and inside the range after rounding
    const [lo, hi] = nestRange(d);
    const v = half(nests.offset);
    nests.offset = v > hi ? Math.max(lo, Math.floor(hi * 2) / 2) : v < lo ? Math.min(hi, Math.ceil(lo * 2) / 2) : v;
  }
}

/**
 * Outside nests that now land on a door, window or vent of their wall (more
 * nests, bigger birds, another wall) slide to the nearest clear spot along
 * it, when there is one; with none they stay, and the checks say so.
 */
function clearNestsOfOpenings(spec: StructureSpec): StructureSpec {
  const coop = spec.coop;
  if (!coop || coop.nests.count === 0 || coop.nests.access !== "exterior-lid" || !nestsMovable(spec)) return spec;
  const side = coop.nests.side;
  const others = frameStructure({ ...spec, coop: { ...coop, nests: { ...coop.nests, count: 0 } } }).walls.find((w) => w.id === side)?.openings ?? [];
  if (!others.length) return spec;
  // The bank's framing either side of its center, read at the middle of the wall
  const mid = wallLength(spec, side) / 2;
  const alone: StructureSpec = { ...spec, openings: [], loft: undefined, ramp: undefined, coop: { ...coop, nests: { ...coop.nests, offset: mid } } };
  const bank = frameStructure(alone).walls.find((w) => w.id === side)?.openings.find((o) => o.id === NEST_BANK_ID);
  if (!bank) return spec;
  const left = mid - bank.extent[0];
  const right = bank.extent[1] - mid;
  const clear = (c: number) => others.every((o) => c + right <= o.extent[0] + 1e-6 || c - left >= o.extent[1] - 1e-6);
  const now = nestCenter(spec);
  if (clear(now)) return spec;
  const [lo, hi] = nestRange(spec);
  let best: number | null = null;
  for (let c = lo; c <= hi + 1e-9; c += 0.5) if (clear(c) && (best === null || Math.abs(c - now) < Math.abs(best - now))) best = c;
  return best === null ? spec : edit(spec, (d) => void (d.coop!.nests.offset = best!));
}

/**
 * Put the nests on a wall and, on a coop large enough, at a center along
 * it (in 1/2" steps, kept within nestRange). No offset: centered.
 */
export function placeNests(spec: StructureSpec, place: { side?: WallId; offset?: number | null }): StructureSpec {
  return edit(spec, (d) => {
    const nests = d.coop?.nests;
    if (!nests) return;
    if (place.side !== undefined && place.side !== nests.side) {
      nests.side = place.side;
      if (place.offset === undefined) delete nests.offset;
    }
    if (place.offset === null) delete nests.offset;
    else if (place.offset !== undefined) nests.offset = place.offset;
    keepNestsOnWall(d);
  });
}

const clamp = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, v));
const half = (v: number) => Math.round(v * 2) / 2;

/** Keep every opening's center within its wall (after a size change) */
/**
 * On a wall where openings run into each other, space them out evenly, in
 * the order they stand, between the corners' clear stretch. Each opening's
 * framed width is read from the framing, as offsetRange does. A wall too
 * short for them all is left as is, for the checks to report.
 */
function spreadClashing(draft: StructureSpec) {
  const clashing = new Set(
    frameStructure(draft)
      .issues.filter((i) => i.code === "opening-overlap")
      .map((i) => draft.openings.find((o) => o.id === i.ref)?.wall)
      .filter((w): w is WallId => w !== undefined),
  );
  for (const wallId of clashing) {
    const on = draft.openings.filter((o) => o.wall === wallId).sort((a, b) => a.offset - b.offset);
    const mid = wallLength(draft, wallId) / 2;
    const coop = draft.coop ? { ...draft.coop, nests: { ...draft.coop.nests, access: "interior" as const } } : undefined;
    const sized = on.map((o) => {
      const alone: StructureSpec = { ...draft, openings: [{ ...o, offset: mid }], loft: undefined, ramp: undefined, coop };
      const wall = frameStructure(alone).walls.find((w) => w.id === wallId);
      const f = wall?.openings.find((x) => x.id === o.id);
      return f && wall ? { o, before: mid - f.extent[0], after: f.extent[1] - mid, clear: wall.clear } : null;
    });
    if (sized.some((x) => x === null)) continue;
    const parts = sized as NonNullable<(typeof sized)[number]>[];
    const [c0, c1] = parts[0].clear;
    const gap = (c1 - c0 - parts.reduce((a, p) => a + p.before + p.after, 0)) / (parts.length + 1);
    if (gap < 0) continue;
    let at = c0;
    for (const p of parts) {
      at += gap;
      p.o.offset = Math.floor((at + p.before) * 2) / 2;
      at += p.before + p.after;
    }
  }
}

function keepOpeningsOnWalls(draft: StructureSpec) {
  for (const o of draft.openings) o.offset = clamp(o.offset, offsetRange(draft, o));
  keepNestsOnWall(draft);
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
    const lim = sizeLimits(d);
    if (size.width !== undefined) d.width = clamp(size.width, [lim.width.min, lim.width.max]);
    if (size.depth !== undefined) d.depth = clamp(size.depth, [lim.depth.min, lim.depth.max]);
    // Clamped like width and depth: out of range, the spec check would reject the whole edit and the box would snap back
    if (size.wallHeight !== undefined) d.wallHeight = clamp(size.wallHeight, [WALL_HEIGHT_LIMITS.min, WALL_HEIGHT_LIMITS.max]);
    keepOpeningsOnWalls(d);
  });
}

/** A fresh id for a new opening of this type: "door", "door-2", "window-3" */
function newOpeningId(spec: StructureSpec, type: DesignerOpeningType): string {
  const base = type === "window" || type === "pop-door" || type === "cleanout" || type === "vent" ? type : "door";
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
      if (o.type === "window" || o.type === "pop-door" || o.type === "cleanout" || o.type === "vent") Object.assign(o, DEFAULT_SIZE[o.type]);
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

// ── Coops ───────────────────────────────────────────────────────────────

/** Switch between a shed and a coop: each starts from its middle preset */
export function setKind(spec: StructureSpec, kind: StructureSpec["kind"]): StructureSpec {
  if (spec.kind === kind) return spec;
  return applyPreset(spec, kind === "coop" ? "coop-8x8" : "shed-10x12");
}

// ── Run ─────────────────────────────────────────────────────────────────

type Run = NonNullable<NonNullable<StructureSpec["coop"]>["run"]>;
/** A run's starting height at its far side: headroom for its door (RUN_FRAME.door) under the top rail and joists */
const RUN_START_HEIGHT = 84;
/** A tractor's run starts low: it's pushed across the grass, and nobody walks in */
const TRACTOR_RUN_HEIGHT = 48;

/** The tallest run the coop allows on this side with this roof, from the framing */
export function runMaxHeight(spec: StructureSpec, run: Pick<Run, "side" | "roof" | "length">): number {
  if (!spec.coop) return 0;
  const probe = { ...spec, coop: { ...spec.coop, run: { side: run.side, roof: run.roof, length: run.length, height: 24, apron: "buried" as const, door: false } } };
  return Math.floor(frameStructure(probe).run?.maxHeight ?? 0);
}

/**
 * Add a run: on the pop door's wall, long enough for the flock
 * (RUN_SPACE), as tall as the coop allows up to RUN_START_HEIGHT, with a
 * cloth top, a buried apron and a door; then anything on that wall it
 * clashes with is put right (resolveRunConflicts).
 */
export function addRun(spec: StructureSpec): StructureSpec {
  if (!spec.coop || spec.coop.run) return spec;
  const side = spec.openings.find((o) => o.type === "pop-door")?.wall ?? spec.coop.nests.side;
  // A tractor's run is low, with no people door, and no longer than its runners carry; its coop stands over the run, so the ground under it counts
  const tractor = spec.coop.style === "tractor";
  const length = tractor ? Math.max(24, Math.min(runLengthFor(spec, side, true), tractorMaxRunLength(spec, side))) : runLengthFor(spec, side, false);
  const height = Math.max(24, Math.min(tractor ? TRACTOR_RUN_HEIGHT : RUN_START_HEIGHT, runMaxHeight(spec, { side, roof: "cloth", length })));
  const added = edit(spec, (d) => {
    d.coop!.run = { side, length, height, roof: "cloth", apron: "buried", door: !tractor, ...(tractor ? { under: true } : {}) };
  });
  // Kept clear of the coop's doors, lids, windows and pop door on that wall
  return resolveRunConflicts(added).spec;
}

/** Change the run; its height comes down to what the coop allows */
export function setRun(spec: StructureSpec, patch: Partial<Run>): StructureSpec {
  const run = spec.coop?.run;
  if (!run) return spec;
  const next = { ...run, ...patch };
  // Only a tractor's coop stands over its run
  if (spec.coop?.style !== "tractor") delete next.under;
  next.length = clamp(next.length, [24, 480]);
  const max = runMaxHeight(spec, next);
  next.height = clamp(next.height, [24, Math.max(24, Math.min(120, max))]);
  return edit(spec, (d) => {
    d.coop!.run = next;
  });
}

export function removeRun(spec: StructureSpec): StructureSpec {
  // A tractor keeps its run: it's half of what moves
  if (!spec.coop?.run || spec.coop.style === "tractor") return spec;
  return edit(spec, (d) => {
    delete d.coop!.run;
  });
}

/** Flock bands the starter offers; a band is sized for its top count */
export const FLOCK_BANDS = [
  { label: "2–4", hens: 4 },
  { label: "5–6", hens: 6 },
  { label: "7–10", hens: 10 },
  { label: "11–15", hens: 15 },
  { label: "16–20", hens: 20 },
  { label: "21–30", hens: 30 },
] as const;

/** Coop styles the starter offers: a hutch on legs, one you walk into, or a tractor you move across the grass */
export type CoopStartStyle = "raised" | "walk-in" | "tractor";

/**
 * A new coop for a flock: the style's preset (its doors, vents and nest
 * wall), then sized by sizeForFlock to COOP_SPACE's recommended room and
 * a nest for every HENS_PER_NEST birds. The site and finishes are kept.
 */
export function startCoop(spec: StructureSpec, start: { hens: number; style: CoopStartStyle; birdSize?: Coop["birdSize"] }): StructureSpec {
  const base = applyPreset(spec, start.style === "walk-in" ? "coop-8x8" : "coop-4x8");
  const sized = sizeForFlock(setCoop(base, { birds: Math.round(clamp(start.hens, [1, 100])), birdSize: start.birdSize ?? "standard", ...(start.style === "tractor" ? { style: "tractor" as const } : {}) }));
  // A bank of nests too long to frame a header over (past IRC Table
  // R602.7(1)) goes inside, where it stands on the floor and needs none
  const tooLong = frameStructure(sized).issues.some((i) => i.code === "header-span" && i.ref === "nest-bank");
  const done = tooLong ? setCoop(sized, { nests: { ...sized.coop!.nests, access: "interior" } }) : sized;
  // With a run on the pop door's wall, sized for the flock (a tractor's, laid out again for the coop's final size)
  return addRun(start.style === "tractor" ? edit(done, (d) => void delete d.coop!.run) : done);
}

/** Whether a coop's floor gives its flock COOP_SPACE's recommended room (the "design" value) */
export function coopRoomy(spec: StructureSpec): boolean {
  const coop = spec.coop;
  if (!coop) return true;
  const t = spec.walls.stud === "2x6" ? 5.5 : 3.5;
  return (spec.width - 2 * t) * (spec.depth - 2 * t) >= coop.birds * COOP_SPACE[coop.birdSize].value.design * 144 - 1e-6;
}

type Coop = NonNullable<StructureSpec["coop"]>;

/**
 * Change the flock or the fittings. A raised coop stands on legs (24" if it
 * had none); a walk-in sits on skids on gravel, like a shed; a portable
 * coop on two 4×4 runners.
 */
export function setCoop(spec: StructureSpec, patch: Partial<Coop>): StructureSpec {
  const next = edit(spec, (d) => {
    if (!d.coop) return;
    const was = d.coop.style;
    const wasSide = d.coop.nests.side;
    Object.assign(d.coop, patch);
    // Nests moved to another wall start centered there
    if (d.coop.nests.side !== wasSide) delete d.coop.nests.offset;
    if (d.coop.style !== was) {
      if (d.coop.style === "raised" || d.coop.style === "tractor") {
        d.foundation = { ...d.foundation, type: "legs", skid: "4x4", skidCount: "auto", critterSkirt: undefined, existing: undefined };
        if (d.coop.legHeight === 0) d.coop.legHeight = 24;
      } else if (d.coop.style === "walk-in") {
        d.foundation = { ...d.foundation, type: "gravel-skids", skid: "4x6", skidCount: "auto" };
        d.coop.legHeight = 0;
      } else if (d.coop.style === "portable") {
        // Two runners, so a pallet jack's forks fit between them
        d.foundation = { ...d.foundation, type: "skids", skid: "4x4", skidCount: 2 };
        d.coop.legHeight = 0;
      }
    }
    // A new count, size or access changes the bank's width and range
    keepNestsOnWall(d);
  });
  const nestsChanged = JSON.stringify(spec.coop?.nests) !== JSON.stringify(next.coop?.nests) || spec.coop?.birdSize !== next.coop?.birdSize;
  let out = next;
  if (next.coop?.style === "tractor" && spec.coop?.style !== "tractor") {
    // A tractor moves with its run: one that becomes a tractor gets a tractor's run (low, on its runners), keeping its side and top
    const was = next.coop.run;
    const fresh = addRun(edit(next, (d) => void delete d.coop!.run));
    out = was ? setRun(fresh, { side: was.side, roof: was.roof }) : fresh;
  } else if (spec.coop?.style === "tractor" && next.coop && next.coop.style !== "tractor" && next.coop.run) {
    // And one that stops being a tractor gets a run sized for its flock again, not the tractor's short one
    const was = next.coop.run;
    out = setRun(addRun(edit(next, (d) => void delete d.coop!.run)), { side: was.side, roof: was.roof });
  }
  return nestsChanged ? clearNestsOfOpenings(out) : out;
}

/** Footprints "size for my flock" picks from, smallest first: low ones for raised coops, walk-in ones from 8 ft wide */
const FLOCK_FOOTPRINTS = {
  raised: [
    [48, 48],
    [48, 72],
    [48, 96],
    [72, 96],
    [96, 96],
  ],
  "walk-in": [
    [96, 96],
    [96, 120],
    [96, 144],
    [120, 144],
    [144, 168],
    [144, 192],
    [168, 240],
    [192, 288],
    [240, 336],
  ],
} as const;

/**
 * The smallest footprint (keeping the coop's style) whose inside floor gives
 * the flock COOP_SPACE's recommended room, and a nest for every
 * HENS_PER_NEST birds. Openings are kept on their walls.
 */
export function sizeForFlock(spec: StructureSpec): StructureSpec {
  const coop = spec.coop;
  if (!coop) return spec;
  const t = spec.walls.stud === "2x6" ? 5.5 : 3.5;
  const need = coop.birds * COOP_SPACE[coop.birdSize].value.design * 144;
  const list = FLOCK_FOOTPRINTS[coop.style === "walk-in" ? "walk-in" : "raised"];
  const fit = list.find(([w, dd]) => (w - 2 * t) * (dd - 2 * t) >= need - 1e-6) ?? list[list.length - 1];
  return edit(spec, (d) => {
    // Openings keep their place along a wall that grows or shrinks, in
    // proportion: clamped one by one, a shrinking wall slid them into each
    // other (a 4×8's pop door onto its vent at 4×6)
    const along = { front: fit[0] / d.width, back: fit[0] / d.width, left: fit[1] / d.depth, right: fit[1] / d.depth };
    for (const o of d.openings) o.offset = Math.round(o.offset * along[o.wall] * 2) / 2;
    if (d.coop!.nests.offset !== undefined) d.coop!.nests.offset = Math.round(d.coop!.nests.offset * along[d.coop!.nests.side] * 2) / 2;
    d.width = fit[0];
    d.depth = fit[1];
    d.coop!.nests.count = nestsFor(coop.birds);
    // Vents more than this flock needs (VENT_PER_BIRD) come down to it, each
    // in proportion, which frees wall for the rest. Short of it, they stay:
    // wider ones may not fit, and the check says to add one
    const vents = d.openings.filter((o) => o.type === "vent");
    const area = vents.reduce((a, o) => a + (o.width * o.height) / 144, 0);
    const k = area > 0 ? (coop.birds * VENT_PER_BIRD.value) / area : 1;
    if (k < 1) {
      for (const v of vents) v.width = Math.ceil(clamp(v.width * k, [12, 48]));
    }
    keepOpeningsOnWalls(d);
    spreadClashing(d);
  });
}

/**
 * Change one wall's own siding or color (an accent wall). A value the same
 * as the building's is no accent; a wall with nothing of its own is dropped.
 */
export function setWallFinish(spec: StructureSpec, wall: WallId, patch: { siding?: StructureSpec["walls"]["siding"]; color?: string }): StructureSpec {
  return edit(spec, (s) => {
    const next = { ...s.finishes.perWall?.[wall], ...patch };
    if (next.siding === s.walls.siding) delete next.siding;
    if (next.color === s.finishes.sidingColor) delete next.color;
    for (const k of Object.keys(next) as (keyof typeof next)[]) if (next[k] === undefined) delete next[k];
    const all = { ...s.finishes.perWall, [wall]: Object.keys(next).length ? next : undefined };
    for (const w of WALL_IDS) if (!all[w]) delete all[w];
    s.finishes.perWall = Object.keys(all).length ? all : undefined;
  });
}

// ── Run conflicts ───────────────────────────────────────────────────────

const OPPOSITE: Record<WallId, WallId> = { front: "back", back: "front", left: "right", right: "left" };
const WALL_NAME: Record<WallId, string> = { front: "front", back: "back", left: "left", right: "right" };
const OPENING_TEXT: Record<string, string> = { "door-prehung": "door", "door-double": "double door", "door-barn-sitebuilt": "barn door", cleanout: "clean-out door", window: "window", vent: "vent", "pop-door": "pop door" };

const conflictsOf = (spec: StructureSpec) => frameStructure(spec).run?.conflicts ?? [];
/** Errors other than the run's clashes: a fix mustn't add any */
const otherErrors = (spec: StructureSpec) =>
  frameStructure(spec)
    .issues.filter((i) => i.level === "error" && i.code !== "run-conflict")
    .map((i) => `${i.code}:${i.ref}`);

/**
 * Put right whatever the run clashes with on its wall (framing/run.ts,
 * runConflicts), one clash at a time, so no design with one is ever shown,
 * shared or printed:
 *   pop door above the top rail   the run goes up to clear it
 *   top rail across a window/vent the run goes down under it, or up over it
 *   people door, clean-out        moves to the opposite wall, else another
 *   outside nest lid              the nests move to another wall
 * A fix is kept only if it clears that clash without a new error. What
 * was changed comes back in words, for the designer to say.
 */
export function resolveRunConflicts(spec: StructureSpec): { spec: StructureSpec; fixes: string[] } {
  if (!spec.coop?.run) return { spec, fixes: [] };
  let current = spec;
  const fixes: string[] = [];
  const tried = new Set<string>();
  for (let round = 0; round < 8; round++) {
    const conflicts = conflictsOf(current);
    const c = conflicts.find((x) => !tried.has(x.id));
    if (!c) break;
    tried.add(c.id);
    const run = current.coop!.run!;
    const before = new Set(otherErrors(current));
    const ok = (next: StructureSpec) => next !== current && !conflictsOf(next).some((x) => x.id === c.id) && otherErrors(next).every((e) => before.has(e));
    const candidates: { next: StructureSpec; say: string }[] = [];
    const max = runMaxHeight(current, run);
    if (c.kind === "above" || c.kind === "rail") {
      // Up: the top rail's bottom just over the opening
      const up = Math.ceil(run.height + (c.top - c.railBottom) + 1);
      if (up <= max) candidates.push({ next: setRun(current, { height: up }), say: `Made the run ${up}" tall so its top rail clears the ${OPENING_TEXT[c.type] ?? "opening"}.` });
    }
    if (c.kind === "rail") {
      // Down: the whole run under the window or vent
      const down = Math.floor(run.height - (c.runTop - c.bottom) - 1);
      if (down >= 24) candidates.unshift({ next: setRun(current, { height: down }), say: `Made the run ${down}" tall so it stays under the ${OPENING_TEXT[c.type] ?? "opening"}.` });
    }
    if (c.type === "egg-door") {
      for (const side of [OPPOSITE[run.side], ...WALL_IDS.filter((w) => w !== run.side && w !== OPPOSITE[run.side])]) {
        candidates.push({ next: placeNests(current, { side }), say: `Moved the nest boxes to the ${WALL_NAME[side]} wall: the run covered their lid.` });
      }
    } else if (c.kind === "door" || c.kind === "covered" || c.kind === "rail") {
      for (const wall of [OPPOSITE[run.side], ...WALL_IDS.filter((w) => w !== run.side && w !== OPPOSITE[run.side])]) {
        candidates.push({ next: updateOpening(current, c.id, { wall }), say: `Moved the ${OPENING_TEXT[c.type] ?? "opening"} to the ${WALL_NAME[wall]} wall: the run was built over it.` });
      }
    }
    const pick = candidates.find((x) => ok(x.next));
    if (pick) {
      current = pick.next;
      fixes.push(pick.say);
      tried.delete(c.id);
    }
  }
  return { spec: current, fixes };
}

/** Whether the run clashes with anything on its wall (such a design can't be shared or printed) */
export const hasRunConflicts = (spec: StructureSpec) => conflictsOf(spec).length > 0;

