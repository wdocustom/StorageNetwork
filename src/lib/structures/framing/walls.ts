// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — wall framing
//
// Four walls on the floor. The left and right walls carry the roof
// (bearing, eave walls) and run the full depth; the front and back are end
// walls that fit between them. Every roof slopes across X, so a lean-to's
// high wall is the right one, framed with taller studs (roof-shape.ts).
//
// Wall coordinates: s runs along the wall from its LEFT end as seen from
// OUTSIDE, measured from the outside corner of the building (so a gable
// wall's own framing starts at s = wall thickness); y is height above the
// top of the subfloor; n is depth into the wall from its outside face.
//
// Layout: studs on `spacing` centers measured from one end of the building
// (the back for side walls, the left for gable walls), the same marks the
// floor joists and rafters use, so studs, joists and rafters stack and
// sheet seams land on studs. Where a mark falls inside an opening it becomes
// cripples; where it falls on corner framing or a king/jack it is dropped.
//
//   • Single bottom plate, cut out at door openings.
//   • Double top plate. Side walls' top plates run through to the corners;
//     gable walls' cap plates lap over them (not over a lean-to's taller
//     high wall), and side walls' caps stop at the gable walls. Plates
//     longer than the longest board are spliced over a stud, cap splices
//     kept PLATE_SPLICE_OFFSET (the 24" lap) from top-plate splices.
//   • Three-stud corners: the side wall's end stud plus a backer stud set at
//     the inside face of the gable wall, and the gable wall's own end stud.
//   • Openings: king + jack studs, a header on the jacks, top cripples on
//     layout up to the plate; windows add a rough sill (doubled from
//     DOUBLE_SILL_OVER) with bottom cripples under it on layout and at both
//     ends. Bearing walls get a doubled header with a 1/2" spacer, sized
//     from IRC Table R602.7(1) with its NJ jack studs; gable walls get a flat
//     2×4 header (R602.7.4) unless the opening sits under the ridge post or
//     is past R602.7.4's limits, which gives it a bearing header. King
//     studs per IRC Table R602.7.5 (rules/headers.ts).
// ═══════════════════════════════════════════════════════════════════════════

import { openingName } from "@/lib/structures/opening-name";
import { NOMINAL_DEPTH, FRAMING_SIZES, longestLength, precutFor, requireStock, type Nominal } from "@/lib/structures/catalog";
import type { Vec3 } from "@/lib/structures/geometry";
import { boxMember, type Assembly, type Member, type MemberRole } from "@/lib/structures/members";
import { DOUBLE_SILL_OVER, HEADER_BUILD, JACKS_PER_SIDE, PLATE_SPLICE_OFFSET } from "@/lib/structures/rules/framing";
import { NONBEARING_FLAT_HEADER, fullHeightStuds, headerCapacity, windColumn, type HeaderCell, type HeaderSize } from "@/lib/structures/rules/headers";
import type { Opening, StructureSpec, WallId } from "@/lib/structures/spec";
import { isDoor, isFramedType, roughOpening } from "@/lib/structures/framing/openings";
import type { FramingIssue, OpeningFrame, WallFrame, WallVertical } from "@/lib/structures/framing/types";
import { ridgeCenter, wallHeights } from "@/lib/structures/framing/roof-shape";
import { NEST_BANK_ID } from "@/lib/structures/framing/coop";

/** How a message names an opening: its id in quotes, or the coop's nest bank by name */
const named = (openings: StructureSpec["openings"], id: string, start = false) => (id === NEST_BANK_ID ? `${start ? "The" : "the"} nest bank` : openingName(openings, id, start));

const PLY = 1.5;
const EPS = 1e-6;
/** How a member's label names the opening it frames */
const OPENING_TAG: Partial<Record<Opening["type"], string>> = { "pop-door": "pop door", cleanout: "clean-out door", "egg-door": "nest bank", vent: "vent" };

interface WallGeom {
  id: WallId;
  bearing: boolean;
  /** Outside length */
  length: number;
  framed: [number, number];
  alongAxis: "x" | "z";
  normalAxis: "x" | "z";
  toWorld: (s: number, y: number, n: number) => Vec3;
  /** Layout mark (inches from the building's layout origin) → s */
  markToS: (mark: number) => number;
  /** s of the ridge line, for gable walls */
  ridgeS: number | null;
}

function wallGeometry(spec: StructureSpec, floorTop: number, t: number): WallGeom[] {
  const W = spec.width;
  const D = spec.depth;
  // Where the end walls carry a ridge post (gable and saltbox)
  const ridgeX = ridgeCenter(spec);
  const gable = ridgeX !== null;
  return [
    {
      id: "front",
      bearing: false,
      length: W,
      framed: [t, W - t],
      alongAxis: "x",
      normalAxis: "z",
      toWorld: (s, y, n) => [-W / 2 + s, floorTop + y, D / 2 - n],
      markToS: (m) => m,
      ridgeS: gable ? W / 2 + ridgeX : null,
    },
    {
      id: "back",
      bearing: false,
      length: W,
      framed: [t, W - t],
      alongAxis: "x",
      normalAxis: "z",
      toWorld: (s, y, n) => [W / 2 - s, floorTop + y, -D / 2 + n],
      markToS: (m) => W - m,
      ridgeS: gable ? W / 2 - ridgeX : null,
    },
    {
      id: "left",
      bearing: true,
      length: D,
      framed: [0, D],
      alongAxis: "z",
      normalAxis: "x",
      toWorld: (s, y, n) => [-W / 2 + n, floorTop + y, -D / 2 + s],
      markToS: (m) => m,
      ridgeS: null,
    },
    {
      id: "right",
      bearing: true,
      length: D,
      framed: [0, D],
      alongAxis: "z",
      normalAxis: "x",
      toWorld: (s, y, n) => [W / 2 - n, floorTop + y, D / 2 - s],
      markToS: (m) => D - m,
      ridgeS: null,
    },
  ];
}

interface Part {
  role: MemberRole;
  label: string;
  stock: string;
  s0: number;
  s1: number;
  y0: number;
  y1: number;
  n0: number;
  n1: number;
  /** Which way its length runs */
  lengthAlong: "s" | "y";
  /** Which way its width runs (the other of the two not along its thickness) */
  widthAlong: "s" | "y" | "n";
}

const overlaps = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > EPS;

/**
 * Split [s0, s1] into pieces no longer than `max`, joints only at `joints`
 * (stud centers) and at least `offset` from every position in `avoid`.
 */
export function spliceRun(s0: number, s1: number, max: number, joints: number[], avoid: number[], offset: number): [number, number][] | null {
  const out: [number, number][] = [];
  let start = s0;
  const sorted = [...joints].sort((a, b) => a - b);
  while (s1 - start > max + EPS) {
    const candidates = sorted.filter((j) => j > start + EPS && j - start <= max + EPS && avoid.every((a) => Math.abs(a - j) >= offset - EPS));
    if (candidates.length === 0) return null;
    const joint = candidates[candidates.length - 1];
    out.push([start, joint]);
    start = joint;
  }
  out.push([start, s1]);
  return out;
}

export function frameWalls(spec: StructureSpec, floorTop: number): { members: Member[]; issues: FramingIssue[]; walls: WallFrame[] } {
  const issues: FramingIssue[] = [];
  const members: Member[] = [];
  const walls: WallFrame[] = [];
  const studNominal: Nominal = spec.walls.stud;
  const t = NOMINAL_DEPTH[studNominal];
  const spacing = spec.walls.spacing;
  const heights = wallHeights(spec);
  const lumber = studNominal; // plates, jacks, cripples, flat headers
  const maxPlate = longestLength(requireStock(lumber));
  const HEADER_SIZES: HeaderSize[] = ["2x6", "2x8", "2x10", "2x12"];
  // Header table inputs. A missing ground snow load sizes against the 50 psf
  // column so there is still a frame to show; validate blocks it.
  const groundSnow = spec.site.groundSnowLoadPsf;
  const wind = windColumn(spec.site.windMph, spec.site.exposure);
  let needsGroundSnow = false;

  for (const g of wallGeometry(spec, floorTop, t)) {
    const assembly = `wall:${g.id}` as Assembly;
    // A lean-to's high wall is framed with taller studs
    const height = heights[g.id];
    const studLength = height - 3 * PLY;
    const plateTopBottom = PLY + studLength; // underside of the top plate
    const studStock = precutFor(studLength, studNominal) ?? studNominal;
    const parts: Part[] = [];
    const [f0, f1] = g.framed;
    const vertical = (role: MemberRole, label: string, s0: number, y0: number, y1: number, stock: string = lumber): Part => ({
      role,
      label,
      stock,
      s0,
      s1: s0 + PLY,
      y0,
      y1,
      n0: 0,
      n1: t,
      lengthAlong: "y",
      widthAlong: "n",
    });
    const full = (role: MemberRole, label: string, s0: number) => vertical(role, label, s0, PLY, plateTopBottom, studStock);

    // ── Corners ───────────────────────────────────────────────────────
    const corner: Part[] = g.bearing
      ? [
          full("corner-stud", "End stud", 0),
          full("corner-stud", "Corner backer stud", t),
          full("corner-stud", "Corner backer stud", g.length - t - PLY),
          full("corner-stud", "End stud", g.length - PLY),
        ]
      : [full("corner-stud", "End stud", f0), full("corner-stud", "End stud", f1 - PLY)];
    parts.push(...corner);
    // Openings must stay clear of the corner framing
    const clear0 = g.bearing ? t + PLY : f0 + PLY;
    const clear1 = g.bearing ? g.length - t - PLY : f1 - PLY;

    // ── Openings ──────────────────────────────────────────────────────
    const placed: { opening: Opening; frame: OpeningFrame }[] = [];
    const doorGaps: [number, number][] = [];
    for (const opening of spec.openings.filter((o) => o.wall === g.id)) {
      const ro = roughOpening(opening);
      if (!ro) {
        // Unframed types are reported by validate.ts; a framed door type here isn't a stock size
        if (isFramedType(opening.type)) {
          const kind = opening.type === "door-double" ? "French (double) door" : "prehung door";
          issues.push({
            level: "error",
            code: "door-size",
            ref: opening.id,
            message: `${openingName(spec.openings, opening.id, true)} (${opening.width}" × ${opening.height}") isn't a standard MIDCO ${kind} size, so its rough opening is unknown.`,
          });
        }
        continue;
      }
      const span = ro.s1 - ro.s0;
      if (ro.top > plateTopBottom - EPS) {
        issues.push({ level: "error", code: "header-fit", ref: opening.id, message: `${openingName(spec.openings, opening.id, true)} is too tall: its rough opening reaches the top plate.` });
        continue;
      }

      // Header. Under the ridge post (judged with one jack and one king) a
      // gable-wall opening carries load.
      const near: [number, number] = [ro.s0 - 2 * PLY, ro.s1 + 2 * PLY];
      let bearing = g.bearing || (g.ridgeS !== null && g.ridgeS >= near[0] - EPS && g.ridgeS <= near[1] + EPS);
      let overFlatLimits = false;
      if (!bearing) {
        // R602.7.4: a flat 2×4 for openings up to 8 ft, nailing surface within 24"
        const gapAbove = plateTopBottom - (ro.top + PLY);
        overFlatLimits = studNominal !== NONBEARING_FLAT_HEADER.size || span > NONBEARING_FLAT_HEADER.maxWidth + EPS || gapAbove > NONBEARING_FLAT_HEADER.maxGapAbove + EPS;
        bearing = overFlatLimits;
      }
      let nominal: Nominal;
      let kind: "bearing" | "flat";
      let jacks: number;
      if (bearing) {
        kind = "bearing";
        if (groundSnow === undefined) needsGroundSnow = true;
        const q = { groundSnowPsf: groundSnow ?? 50, buildingWidth: spec.width };
        // Capacity of a 2-ply header of this size where it sits; null if it doesn't fit under the plate
        const capacity = (size: HeaderSize): HeaderCell | null => {
          const top = ro.top + NOMINAL_DEPTH[size];
          if (top > plateTopBottom + EPS) return null;
          return headerCapacity(2, size, { ...q, crippledAbove: plateTopBottom - top > 1 / 16 });
        };
        const chosen = opening.header === "auto" ? HEADER_SIZES.find((sz) => (capacity(sz)?.span ?? 0) >= span - EPS) : opening.header;
        const cap = chosen ? capacity(chosen) : null;
        if (!chosen || !cap || cap.span < span - EPS) {
          const what = chosen ? `A 2-${chosen} header` : "No 2-ply header that fits";
          issues.push({
            level: "error",
            code: "header-span",
            ref: opening.id,
            message: `${what} over ${openingName(spec.openings, opening.id)} isn't in IRC Table R602.7(1) for a ${Math.round(span * 100) / 100}" opening in this building; it needs an engineered header.`,
          });
        }
        nominal = chosen ?? HEADER_SIZES.filter((sz) => ro.top + NOMINAL_DEPTH[sz] <= plateTopBottom + EPS).pop() ?? "2x6";
        jacks = cap?.nj ?? 2;
      } else {
        kind = "flat";
        nominal = NONBEARING_FLAT_HEADER.size;
        jacks = JACKS_PER_SIDE.value;
      }
      const headerLength = span + 2 * jacks * PLY;
      const headerDepth = kind === "bearing" ? NOMINAL_DEPTH[nominal] : PLY;
      const headerTop = ro.top + headerDepth;
      if (headerTop > plateTopBottom + EPS) {
        issues.push({ level: "error", code: "header-fit", ref: opening.id, message: `A ${nominal} header over ${openingName(spec.openings, opening.id)} doesn't fit under the top plate.` });
        continue;
      }

      // King studs: IRC Table R602.7.5, by the header's clear span
      const kingsTable = fullHeightStuds(span, wind ?? "under-140B-130C");
      if (kingsTable === null) {
        issues.push({ level: "error", code: "header-span", ref: opening.id, message: `${openingName(spec.openings, opening.id, true)} is over 18 ft wide, past IRC Table R602.7.5; it needs an engineered header.` });
      }
      const kings = kingsTable ?? 4;

      const extent: [number, number] = [ro.s0 - (jacks + kings) * PLY, ro.s1 + (jacks + kings) * PLY];
      if (extent[0] < clear0 - EPS || extent[1] > clear1 + EPS) {
        issues.push({ level: "error", code: "opening-outside", ref: opening.id, message: `${named(spec.openings, opening.id, true)} doesn't fit: its framing runs into the corner or past the end of the ${g.id} wall.` });
        continue;
      }
      const clash = placed.find((p) => overlaps(p.frame.extent[0], p.frame.extent[1], extent[0], extent[1]));
      if (clash) {
        issues.push({ level: "error", code: "opening-overlap", ref: opening.id, message: `${named(spec.openings, opening.id, true)} overlaps ${named(spec.openings, clash.opening.id)} (king stud to king stud).` });
        continue;
      }

      // Window sill stack
      const sills = !isDoor(opening.type) ? (ro.s1 - ro.s0 >= DOUBLE_SILL_OVER.value - EPS ? 2 : 1) : 0;
      const sillBottom = ro.bottom - sills * PLY;
      // A rough sill may sit right on the bottom plate (a coop's pop door), with no cripples under it
      if (sills > 0 && sillBottom < PLY - EPS) {
        issues.push({ level: "error", code: "sill-fit", ref: opening.id, message: `${openingName(spec.openings, opening.id, true)} sits too low for a rough sill above the bottom plate.` });
        continue;
      }

      const frame: OpeningFrame = { id: opening.id, type: opening.type, ro, header: { kind, nominal, length: headerLength, top: headerTop }, jacks, kings, extent };
      placed.push({ opening, frame });
      const tag = isDoor(opening.type) ? "door" : (OPENING_TAG[opening.type] ?? "window");

      // Kings and jacks
      for (let k = 0; k < kings; k++) {
        parts.push(full("king-stud", `King stud (${tag})`, extent[0] + k * PLY));
        parts.push(full("king-stud", `King stud (${tag})`, extent[1] - (k + 1) * PLY));
      }
      for (let j = 0; j < jacks; j++) {
        parts.push(vertical("jack-stud", `Jack stud (${tag})`, ro.s0 - (j + 1) * PLY, PLY, ro.top));
        parts.push(vertical("jack-stud", `Jack stud (${tag})`, ro.s1 + j * PLY, PLY, ro.top));
      }
      // Header
      const h0 = ro.s0 - jacks * PLY;
      const h1 = ro.s1 + jacks * PLY;
      if (kind === "bearing") {
        const spacer = requireStock(HEADER_BUILD.value.spacer);
        const label = g.bearing ? `Header (${tag})` : overFlatLimits ? `Header (${tag})` : `Header (${tag}, under the ridge post)`;
        const hStock = nominal;
        parts.push({ role: "header", label, stock: hStock, s0: h0, s1: h1, y0: ro.top, y1: headerTop, n0: 0, n1: PLY, lengthAlong: "s", widthAlong: "y" });
        parts.push({ role: "header-spacer", label: "Header spacer", stock: spacer.id, s0: h0, s1: h1, y0: ro.top, y1: headerTop, n0: PLY, n1: PLY + spacer.thickness, lengthAlong: "s", widthAlong: "y" });
        parts.push({ role: "header", label, stock: hStock, s0: h0, s1: h1, y0: ro.top, y1: headerTop, n0: PLY + spacer.thickness, n1: 2 * PLY + spacer.thickness, lengthAlong: "s", widthAlong: "y" });
      } else {
        parts.push({ role: "header", label: `Header (${tag}, flat)`, stock: lumber, s0: h0, s1: h1, y0: ro.top, y1: headerTop, n0: 0, n1: t, lengthAlong: "s", widthAlong: "n" });
      }
      // Rough sill and its end cripples
      if (sills > 0) {
        for (let i = 0; i < sills; i++) {
          parts.push({ role: "sill", label: "Rough sill", stock: lumber, s0: ro.s0, s1: ro.s1, y0: ro.bottom - (i + 1) * PLY, y1: ro.bottom - i * PLY, n0: 0, n1: t, lengthAlong: "s", widthAlong: "n" });
        }
        if (sillBottom - PLY > 1 / 16) {
          parts.push(vertical("bottom-cripple", "Bottom cripple", ro.s0, PLY, sillBottom));
          parts.push(vertical("bottom-cripple", "Bottom cripple", ro.s1 - PLY, PLY, sillBottom));
        }
      }
      if (isDoor(opening.type)) doorGaps.push([ro.s0, ro.s1]);
    }

    // ── Studs and cripples on layout ──────────────────────────────────
    const solid = () => parts.filter((p) => p.lengthAlong === "y" && p.role !== "top-cripple" && p.role !== "bottom-cripple");
    for (let k = 0; ; k++) {
      const mark = k * spacing;
      if (mark > g.length + EPS) break;
      const c = g.markToS(mark);
      const s0 = c - PLY / 2;
      const s1 = c + PLY / 2;
      if (s0 < f0 - EPS || s1 > f1 + EPS) continue;
      if (solid().some((p) => overlaps(p.s0, p.s1, s0, s1))) continue;
      const inside = placed.find((p) => s0 >= p.frame.ro.s0 - EPS && s1 <= p.frame.ro.s1 + EPS);
      if (inside) {
        const { ro, header } = inside.frame;
        if (plateTopBottom - header.top > 1 / 16) parts.push(vertical("top-cripple", "Top cripple", s0, header.top, plateTopBottom));
        if (!isDoor(inside.opening.type)) {
          const sillBottom = ro.bottom - (ro.s1 - ro.s0 >= DOUBLE_SILL_OVER.value - EPS ? 2 : 1) * PLY;
          const ends = parts.filter((p) => p.role === "bottom-cripple" && overlaps(p.s0, p.s1, s0, s1));
          if (ends.length === 0 && sillBottom - PLY > 1 / 16) parts.push(vertical("bottom-cripple", "Bottom cripple", s0, PLY, sillBottom));
        }
        continue;
      }
      // A mark that lands partly in an opening's framing was dropped above;
      // one between openings is a full stud.
      parts.push(full("stud", "Stud", s0));
    }

    // ── Plates ────────────────────────────────────────────────────────
    const jointsAt = parts.filter((p) => p.role === "stud" || p.role === "corner-stud" || p.role === "king-stud").map((p) => (p.s0 + p.s1) / 2);
    const plate = (role: MemberRole, label: string, a: number, b: number, y0: number, avoid: number[]): number[] => {
      const runs = spliceRun(a, b, maxPlate, jointsAt, avoid, PLATE_SPLICE_OFFSET.value);
      if (!runs) {
        issues.push({ level: "error", code: "plate-splice", ref: g.id, message: `The ${g.id} wall's ${label.toLowerCase()} can't be spliced over a stud within the longest board.` });
        return [];
      }
      for (const [r0, r1] of runs) {
        parts.push({ role, label, stock: lumber, s0: r0, s1: r1, y0, y1: y0 + PLY, n0: 0, n1: t, lengthAlong: "s", widthAlong: "n" });
      }
      return runs.slice(0, -1).map(([, r1]) => r1);
    };
    // Bottom plate, cut out at doors
    const gaps = [...doorGaps].sort((a, b) => a[0] - b[0]);
    let from = f0;
    for (const [a, b] of gaps) {
      plate("bottom-plate", "Bottom plate", from, a, 0, []);
      from = b;
    }
    plate("bottom-plate", "Bottom plate", from, f1, 0, []);
    const topRun: [number, number] = g.bearing ? [0, g.length] : [f0, f1];
    // A gable wall's cap laps over an eave wall's top plate only where that
    // wall's plates are at the same height (a lean-to's high wall is taller:
    // the cap stops at its inside face)
    const [atStart, atEnd] = g.id === "front" ? (["left", "right"] as const) : (["right", "left"] as const);
    const lapStart = heights[atStart] <= height + EPS;
    const lapEnd = heights[atEnd] <= height + EPS;
    const capRun: [number, number] = g.bearing ? [t, g.length - t] : [lapStart ? 0 : f0, lapEnd ? g.length : f1];
    const topSplices = plate("top-plate", "Top plate", topRun[0], topRun[1], plateTopBottom, []);
    plate("cap-plate", "Cap plate", capRun[0], capRun[1], plateTopBottom + PLY, topSplices);

    // ── To members ────────────────────────────────────────────────────
    const order: MemberRole[] = ["bottom-plate", "top-plate", "cap-plate", "corner-stud", "stud", "king-stud", "jack-stud", "header", "header-spacer", "sill", "top-cripple", "bottom-cripple"];
    parts.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role) || a.s0 - b.s0 || a.y0 - b.y0 || a.n0 - b.n0);
    const counters = new Map<MemberRole, number>();
    const verticals: WallVertical[] = [];
    for (const p of parts) {
      const n = (counters.get(p.role) ?? 0) + 1;
      counters.set(p.role, n);
      const id = `${assembly}/${p.role}/${String(n).padStart(2, "0")}`;
      const a = g.toWorld(p.s0, p.y0, p.n0);
      const b = g.toWorld(p.s1, p.y1, p.n1);
      const min: Vec3 = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
      const max: Vec3 = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
      const axisOf = (w: "s" | "y" | "n") => (w === "s" ? g.alongAxis : w === "y" ? "y" : g.normalAxis);
      members.push(boxMember({ id, stock: p.stock, role: p.role, assembly, label: p.label }, min, max, axisOf(p.lengthAlong), axisOf(p.widthAlong)));
      if (p.lengthAlong === "y") verticals.push({ id, role: p.role, s0: p.s0, s1: p.s1 });
    }
    verticals.sort((a, b) => a.s0 - b.s0);

    walls.push({
      id: g.id,
      bearing: g.bearing,
      length: g.length,
      framed: g.framed,
      clear: [clear0, clear1],
      height,
      studLength,
      studStock,
      verticals,
      openings: placed.map((p) => p.frame).sort((a, b) => a.ro.s0 - b.ro.s0),
    });
  }

  const bearingHeaders = walls.some((w) => w.openings.some((o) => o.header.kind === "bearing"));
  if (bearingHeaders && needsGroundSnow) {
    issues.push({ level: "error", code: "ground-snow", ref: "site", message: "The site's ground snow load is needed to size headers (IRC Table R602.7(1))." });
  } else if (bearingHeaders && groundSnow !== undefined && groundSnow > 70) {
    issues.push({ level: "error", code: "ground-snow", ref: "site", message: `Headers for a ${groundSnow} psf ground snow load are past IRC Table R602.7(1) (70 psf); they need an engineered design.` });
  }
  if (wind === null && walls.some((w) => w.openings.length > 0)) {
    issues.push({ level: "error", code: "wind", ref: "site", message: "The design wind speed is past IRC Table R602.7.5 (140 mph Exposure B, 130 mph Exposure C); the wall needs an engineered design." });
  }

  return { members, issues, walls };
}
