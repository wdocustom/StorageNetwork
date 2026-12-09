// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the design in detail
//
// Everything the buyer chose, read back in words, one section per designer
// tab, so they can look the whole design over before buying the plan and
// jump back to the tab that changes any of it. Where the engine sized
// something ("auto" joists and rafters), the summary says what it came to.
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import type { FramingResult } from "@/lib/structures/framing";
import { OPENING_NAMES } from "@/lib/structures/designer/edits";
import { DOOR_COLORS, ROOF_COLORS, SIDING_COLORS, SIDING_LABELS, TRIM_COLORS, WINDOW_COLORS, type Swatch } from "@/lib/structures/render/finishes";
import { FACINGS } from "@/lib/structures/site";
import type { CheckTab } from "@/lib/structures/checks";
import { WALL_IDS, type Opening, type StructureSpec, type WallId } from "@/lib/structures/spec";

export interface SummaryRow {
  label: string;
  value: string;
}

export interface SummarySection {
  id: string;
  title: string;
  /** The designer tab whose controls change this section */
  tab: CheckTab;
  rows: SummaryRow[];
}

const WALL: Record<WallId, string> = { front: "Front", back: "Back", left: "Left", right: "Right" };
const r1 = (n: number) => Math.round(n * 10) / 10;
const nominal = (n: string) => n.replace("x", "×");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** 97.125 → 8′ 1⅛″, 30 → 30″ (whole sixteenths, under 4 ft in inches) */
export function feetInches(inches: number): string {
  const v = Math.round(inches * 16) / 16;
  if (v < 48) return inchesText(v);
  const ft = Math.floor(v / 12);
  const rest = v - ft * 12;
  return rest === 0 ? `${ft}′` : `${ft}′ ${inchesText(rest)}`;
}

const FRACTIONS: Record<number, string> = { 1: "¹⁄₁₆", 2: "⅛", 3: "³⁄₁₆", 4: "¼", 5: "⁵⁄₁₆", 6: "⅜", 7: "⁷⁄₁₆", 8: "½", 9: "⁹⁄₁₆", 10: "⅝", 11: "¹¹⁄₁₆", 12: "¾", 13: "¹³⁄₁₆", 14: "⅞", 15: "¹⁵⁄₁₆" };

function inchesText(v: number): string {
  const whole = Math.floor(v + 1e-9);
  const six = Math.round((v - whole) * 16);
  if (six === 0) return `${whole}″`;
  if (six === 16) return `${whole + 1}″`;
  return `${whole || ""}${FRACTIONS[six]}″`;
}

const swatch = (list: Swatch[], id: string | undefined) => (id ? (list.find((s) => s.id === id)?.label ?? id) : undefined);

const ROOF_STYLE: Record<StructureSpec["roof"]["style"], string> = { gable: "Gable", "lean-to": "Lean-to", gambrel: "Gambrel", saltbox: "Saltbox" };
const COVERING: Record<StructureSpec["roof"]["covering"], string> = { asphalt: "Asphalt shingles", metal: "Metal panels", none: "Sheathing only" };
const SHEATHING: Record<StructureSpec["roof"]["sheathing"], string> = { "osb-7/16": "7/16″ OSB", "ply-1/2": "1/2″ plywood" };
const SUBFLOOR: Record<StructureSpec["floor"]["subfloor"], string> = { "ply-3/4-tg": "3/4″ tongue-and-groove plywood", "ply-5/8": "5/8″ plywood", none: "None" };
const FOUNDATION: Record<StructureSpec["foundation"]["type"], string> = {
  skids: "Skids on the ground",
  "gravel-skids": "Skids on a gravel pad",
  blocks: "Skids on blocks",
  slab: "Concrete slab",
  piers: "Piers",
  legs: "Legs",
};
const STYLE: Record<NonNullable<StructureSpec["coop"]>["style"], string> = { "walk-in": "Walk-in", raised: "Raised", tractor: "Tractor", portable: "Portable, on runners" };
const BIRD: Record<NonNullable<StructureSpec["coop"]>["birdSize"], string> = { standard: "standard", bantam: "bantam", large: "large-breed" };
const MESH: Record<NonNullable<NonNullable<StructureSpec["coop"]>["mesh"]>, string> = {
  "1/2-hardware-cloth": "½″ hardware cloth",
  "1/4-hardware-cloth": "¼″ hardware cloth",
  "chicken-wire": "Chicken wire",
};
const OPENER: Record<NonNullable<NonNullable<StructureSpec["coop"]>["popDoorOpener"]>, string> = { manual: "By hand", cord: "Pull cord", automatic: "Automatic opener" };
const RUN_TOP: Record<NonNullable<NonNullable<StructureSpec["coop"]>["run"]>["roof"], string> = {
  cloth: "Hardware cloth",
  solid: "Metal roof",
  clear: "Clear panels",
  none: "Open",
};
const OTHER_OPENINGS: Partial<Record<Opening["type"], string>> = { rollup: "Roll-up door", transom: "Transom window", "vent-gable": "Gable vent", "egg-door": "Egg door" };

const openingName = (o: Opening) => (OPENING_NAMES as Partial<Record<Opening["type"], string>>)[o.type] ?? OTHER_OPENINGS[o.type] ?? o.type;
const isDoor = (o: Opening) => o.type.startsWith("door") || o.type === "rollup";

function pitchText(spec: StructureSpec): string {
  const r = spec.roof;
  if (r.style === "gambrel" && r.gambrel) return `${r.gambrel.lowerPitch}/12 lower, ${r.gambrel.upperPitch}/12 upper`;
  if (r.style === "saltbox" && r.saltbox) return `${r.pitch}/12 long side, ${r.saltbox.steepPitch}/12 short side`;
  return `${r.pitch}/12`;
}

function sizeSection(spec: StructureSpec, f: FramingResult): SummarySection {
  const coop = spec.kind === "coop";
  const rows: SummaryRow[] = [
    { label: "Building", value: coop ? "Chicken coop" : "Shed" },
    { label: "Footprint", value: `${r1(spec.width / 12)} × ${r1(spec.depth / 12)} ft, ${Math.round((spec.width * spec.depth) / 144)} sq ft` },
    { label: "Walls", value: `${feetInches(spec.wallHeight)}, floor to the top of the plates` },
  ];
  if (f.roof) rows.push({ label: "Height", value: `${feetInches(f.roof.ridgeTop)} from the ground to the top of the roof framing` });
  return { id: "size", title: "Size", tab: "size", rows };
}

function flockSection(spec: StructureSpec, f: FramingResult): SummarySection | null {
  const c = spec.coop;
  if (spec.kind !== "coop" || !c) return null;
  const info = f.coop;
  const rows: SummaryRow[] = [
    { label: "Birds", value: `${plural(c.birds, `${BIRD[c.birdSize]} hen`)}` },
    {
      label: "Style",
      value:
        c.style === "raised"
          ? `Raised, on ${feetInches(c.legHeight)} legs`
          : c.style === "tractor"
            ? `Tractor: on ${feetInches(c.legHeight)} legs, with its run, on runners and wheels`
            : STYLE[c.style],
    },
  ];
  if (info) rows.push({ label: "Room inside", value: `${r1(info.area)} sq ft (${r1(info.needArea.design)} recommended)` });
  const nests = info?.nests;
  rows.push({
    label: "Nest boxes",
    value: c.nests.count
      ? `${c.nests.count} on the ${WALL[c.nests.side].toLowerCase()} wall, eggs from ${c.nests.access === "exterior-lid" ? "an outside lid" : "inside"}${nests ? ` (${nests.needed} needed)` : ""}`
      : "None",
  });
  if (info) rows.push({ label: "Roosts", value: `${plural(info.roosts.rows, "bar")}, ${Math.round(info.roosts.total)}″ in all (${Math.round(info.roosts.needed)}″ needed)` });
  rows.push({ label: "Droppings board", value: c.droppingsBoard ? "Yes, under the roosts" : "No" });
  rows.push({ label: "Mesh", value: MESH[c.mesh ?? "1/2-hardware-cloth"] });
  rows.push({ label: "Pop door", value: OPENER[c.popDoorOpener ?? "manual"] });
  if (info) rows.push({ label: "Vents", value: `${r1(info.ventArea)} sq ft open (${r1(info.ventNeeded)} needed)` });
  return { id: "flock", title: "Flock", tab: "flock", rows };
}

function runSection(spec: StructureSpec, f: FramingResult): SummarySection | null {
  const c = spec.coop;
  if (spec.kind !== "coop" || !c) return null;
  const run = c.run;
  const info = f.run;
  if (!run || !info) return { id: "run", title: "Run", tab: "run", rows: [{ label: "Run", value: "None" }] };
  return {
    id: "run",
    title: "Run",
    tab: "run",
    rows: [
      { label: "Side", value: `${WALL[run.side]} of the coop` },
      { label: "Size", value: `${r1(info.width / 12)} × ${r1(info.length / 12)} ft${info.under ? " out from the coop, and on under it" : ""}, ${Math.round(info.area)} sq ft (${Math.round(info.needed)} recommended)` },
      { label: "Height", value: `${feetInches(info.height)}${info.drop > 0 ? `, rising ${feetInches(info.drop)} toward the coop` : ""}` },
      { label: "Top", value: RUN_TOP[run.roof] },
      info.tractor
        ? { label: "Moving", value: `Two ${feetInches(info.tractor.runnerLength)} runners, handles ${feetInches(info.tractor.handle)} past the run, wheels at the coop; no apron` }
        : { label: "Apron", value: run.apron === "buried" ? "Buried around the run" : "Laid flat on the ground around the run" },
      { label: "Door", value: run.door ? (info.door ? `Yes, ${feetInches(info.door.height)} tall` : "Yes") : "No" },
    ],
  };
}

function roofSection(spec: StructureSpec, f: FramingResult): SummarySection {
  const r = spec.roof;
  const rows: SummaryRow[] = [
    { label: "Style", value: `${ROOF_STYLE[r.style]}, ${pitchText(spec)}` },
    {
      label: "Rafters",
      value: f.roof
        ? `${nominal(f.roof.rafter)} at ${f.roof.spacing}″${r.rafter === "auto" ? ", sized for the span" : ""}`
        : `${r.framing === "trusses" ? "Trusses" : "Rafters"} at ${r.spacing}″`,
    },
    { label: "Overhangs", value: `${feetInches(r.eaveOverhang)} at the eaves, ${feetInches(r.rakeOverhang)} at the rakes` },
    { label: "Sheathing", value: SHEATHING[r.sheathing] },
    { label: "Roofing", value: r.covering === "none" ? COVERING.none : `${COVERING[r.covering]}, ${swatch(ROOF_COLORS, spec.finishes.roofColor)}` },
    { label: "Ridge vent", value: r.ridgeVent ? "Yes" : "No" },
  ];
  return { id: "roof", title: "Roof", tab: "roof", rows };
}

function openingsSection(spec: StructureSpec): SummarySection {
  const rows: SummaryRow[] = [];
  for (const w of WALL_IDS) {
    for (const o of spec.openings.filter((x) => x.wall === w).sort((a, b) => a.offset - b.offset)) {
      const swing = isDoor(o) && o.type !== "door-barn-sitebuilt" && o.type !== "rollup" ? `, ${o.swing === "in" ? "inswing" : "outswing"}` : "";
      rows.push({ label: `${WALL[w]} wall`, value: `${openingName(o)}, ${feetInches(o.width)} × ${feetInches(o.height)}${swing}` });
    }
  }
  if (!rows.length) rows.push({ label: "Openings", value: "None yet" });
  if (spec.kind !== "coop") {
    if (spec.loft) rows.push({ label: "Loft", value: `${feetInches(spec.loft.depth)} deep, ${spec.loft.side === "both" ? "both ends" : `${spec.loft.side} end`}` });
    if (spec.ramp) rows.push({ label: "Ramp", value: `${feetInches(spec.ramp.width)} wide, at the ${spec.ramp.wall} wall` });
  }
  return { id: "openings", title: spec.kind === "coop" ? "Doors, vents and windows" : "Doors and windows", tab: "openings", rows };
}

function wallsSection(spec: StructureSpec, f: FramingResult): SummarySection {
  const fin = spec.finishes;
  const trim = swatch(TRIM_COLORS, fin.trimColor) ?? fin.trimColor;
  const rows: SummaryRow[] = [
    { label: "Siding", value: `${SIDING_LABELS[spec.walls.siding]}, ${swatch(SIDING_COLORS, fin.sidingColor)}` },
  ];
  for (const w of WALL_IDS) {
    const own = fin.perWall?.[w];
    if (!own || (!own.siding && !own.color)) continue;
    const parts = [own.siding && SIDING_LABELS[own.siding], own.color && swatch(SIDING_COLORS, own.color)].filter(Boolean);
    rows.push({ label: `${WALL[w]} wall`, value: parts.join(", ") });
  }
  rows.push({ label: "Trim", value: trim });
  rows.push({ label: "Corner boards", value: `${nominal(fin.cornerBoard ?? "1x4")}, ${swatch(DOOR_COLORS, fin.cornerColor) ?? "same as the trim"}` });
  if (spec.openings.some(isDoor)) rows.push({ label: "Doors", value: swatch(DOOR_COLORS, fin.doorColor) ?? "Same as the trim" });
  if (spec.openings.some((o) => o.type === "window" || o.type === "transom")) rows.push({ label: "Window frames", value: swatch(WINDOW_COLORS, fin.windowColor) ?? "Same as the trim" });
  rows.push({ label: "Studs", value: `${nominal(spec.walls.stud)} at ${spec.walls.spacing}″, ${spec.walls.corners === "california" ? "California corners" : "three-stud corners"}` });
  rows.push({ label: "House wrap", value: spec.walls.housewrap ? "Yes" : "No" });
  rows.push({ label: "Floor joists", value: `${nominal(f.floor.joist)} at ${f.floor.spacing}″${spec.floor.joist === "auto" ? ", sized for the span" : ""}` });
  rows.push({ label: "Floor", value: SUBFLOOR[spec.floor.subfloor] });
  return { id: "walls", title: "Walls and floor", tab: "walls", rows };
}

function siteSection(spec: StructureSpec, f: FramingResult): SummarySection {
  const fd = spec.foundation;
  const onSkids = fd.type === "skids" || fd.type === "gravel-skids" || fd.type === "blocks";
  let foundation = FOUNDATION[fd.type];
  if (onSkids) foundation += `, ${plural(f.floor.skidCount, "skid")} (${nominal(fd.skid)})`;
  if (fd.type === "legs" && f.coop?.legs) foundation = `${plural(f.coop.legs.posts, "leg")} (4×4), ${feetInches(f.coop.legs.height)} tall`;
  const rows: SummaryRow[] = [{ label: "Foundation", value: foundation }];
  if (fd.type === "gravel-skids") rows.push({ label: "Gravel pad", value: fd.existing ? "Already on site" : "On the materials list" });
  if (spec.kind === "coop") rows.push({ label: "Critter skirt", value: fd.critterSkirt ? "Yes" : "No" });
  if (spec.site.facing) rows.push({ label: "Front faces", value: FACINGS.find((x) => x.id === spec.site.facing)?.label ?? spec.site.facing });
  const s = spec.site;
  rows.push({ label: "Snow", value: `${s.groundSnowLoadPsf ?? "—"} psf on the ground, ${s.roofSnowLoadPsf} psf on the roof` });
  if (s.windMph) rows.push({ label: "Wind", value: `${s.windMph} mph${s.exposure ? `, exposure ${s.exposure}` : ""}` });
  return { id: "site", title: "Site", tab: "site", rows };
}

/** The design, section by section, in the designer's tab order */
export function designSummary(spec: StructureSpec, framing: FramingResult): SummarySection[] {
  return [
    sizeSection(spec, framing),
    flockSection(spec, framing),
    runSection(spec, framing),
    roofSection(spec, framing),
    openingsSection(spec),
    wallsSection(spec, framing),
    siteSection(spec, framing),
  ].filter((s): s is SummarySection => s !== null);
}
