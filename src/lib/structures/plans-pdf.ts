// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the construction plans PDF: drawings a builder works from
//
//   Cover   the design in 3D, the sheet index, what to check before building
//   A1      floor plan: walls, openings and where they go, corner to edge
//   S1      foundation and floor framing, from above
//   S2, S3  wall framing elevations, from outside: studs, layout marks,
//           rough openings and headers
//   S4      roof section at a rafter pair, and the rafter cut sheet
//   C1…     cut list: every framing piece, marked, with its length and cut
//   M1…     materials to buy
//
// The drawings are the real frame, projected on the server along with the
// steps and cut list (lib/server/structure-guide.ts) and handed over as
// data for this one design; this file only lays them out, fitted to each
// sheet and dimensioned. Dimensions govern, not the drawing's scale.
// Landscape US Letter, millimeters. Runs in the browser; jsPDF only.
// ═══════════════════════════════════════════════════════════════════════════

import jsPDF from "jspdf";
import { pdfText } from "@/lib/diy-pdf-generator";
import { formatFeetInches } from "@/lib/builder/units";
import { getStructureStock } from "@/lib/structures/catalog";
import { drawQr } from "@/lib/pdf/qr";
import type { StepWritings } from "@/lib/structures/step-writer";
import type { TakeoffLine } from "@/lib/structures/pricing/types";
import type { Drawing, DrawnMember, P2, WallElevation } from "@/lib/structures/drawings";
import type { StructurePlansData } from "@/lib/structures/guide-data";
import type { FramingResult } from "@/lib/structures/framing";
import { dimensionChain, planOpenings, planWalls, wallPoint } from "@/lib/structures/render/plan";
import type { StructureSpec, WallId } from "@/lib/structures/spec";

// ── Sheet layout (mm) ────────────────────────────────────────────────────

const W = 279.4;
const H = 215.9;
const M = 10;
/** Title block, down the right edge */
const TB = 54;
const AREA = { x0: M + 4, y0: M + 14, x1: W - M - TB - 4, y1: H - M - 4 };

type RGB = [number, number, number];
const INK: RGB = [28, 25, 23];
const BODY: RGB = [68, 64, 60];
const MUTED: RGB = [120, 113, 108];
const RULE: RGB = [214, 208, 196];
const DIM: RGB = [29, 78, 216];
const WOOD: RGB = [240, 224, 192];
const TREATED: RGB = [214, 228, 200];
const HEADER: RGB = [226, 200, 156];
const YELLOW: RGB = [250, 204, 21];
const STEP_NEW: RGB = [252, 211, 77];
const STEP_OLD: RGB = [236, 231, 222];

export interface PlansPdfInput {
  name: string;
  headline: string;
  spec: StructureSpec;
  framing: FramingResult;
  /** The steps, cut list and drawings, worked out on the server for this design */
  data: StructurePlansData;
  /** PNG or JPEG data URL of the 3D view, or null */
  image: string | null;
  imageRatio?: number;
  /** The materials list: the takeoff's lines */
  materials: TakeoffLine[];
  /** Group names for the materials list, by takeoff group */
  groupLabels: Record<string, string>;
  /** Rules the design leans on that aren't sourced yet: said plainly on the cover */
  unverified: string[];
  link: string;
  /** The 3D build guide; the design's link plus /build when not given */
  guideLink?: string;
  /** "Dec 9, 2026" */
  date: string;
  /** Checked rewordings of the build steps (step-writer.ts); the engine's words otherwise */
  writing?: StepWritings;
}

/** On every sheet: the plans are licensed for one build, not for copying */
const PLANS_COPYRIGHT = `© ${new Date().getFullYear()} Storage Network · No copying or resale · storage-network.app/legal/terms`;

const ft = (n: number) => pdfText(formatFeetInches(Math.round(n * 16) / 16));
const nominal = (s: string) => s.replace("x", "×");
const stockName = (id: string) => pdfText(getStructureStock(id)?.label ?? id);
const WALL_NAMES: Record<WallId, string> = { front: "Front", back: "Back", left: "Left", right: "Right" };

function font(doc: jsPDF, size: number, color: RGB, style: "normal" | "bold" = "normal") {
  doc.setFont("helvetica", style);
  doc.setFontSize(size);
  doc.setTextColor(...color);
}

// ── Drawing helpers ──────────────────────────────────────────────────────

interface Fit {
  scale: number;
  /** Drawing point to page point */
  at: (p: P2) => P2;
}

/** Fit drawing bounds into a box; `flip`: the drawing's y runs up (page y runs down) */
function fit(min: P2, max: P2, box: { x0: number; y0: number; x1: number; y1: number }, flip: boolean): Fit {
  const w = Math.max(1e-6, max[0] - min[0]);
  const h = Math.max(1e-6, max[1] - min[1]);
  const scale = Math.min((box.x1 - box.x0) / w, (box.y1 - box.y0) / h);
  const ox = box.x0 + (box.x1 - box.x0 - w * scale) / 2;
  const oy = box.y0 + (box.y1 - box.y0 - h * scale) / 2;
  return { scale, at: ([x, y]) => [ox + (x - min[0]) * scale, flip ? oy + (max[1] - y) * scale : oy + (y - min[1]) * scale] };
}

/** Fit at a given scale (or the box's own), centered in the box, drawing y up */
function fitAt(min: P2, max: P2, box: { x0: number; y0: number; x1: number; y1: number }, scale?: number): Fit {
  const own = fit(min, max, box, true);
  if (scale === undefined || scale >= own.scale) return own;
  const ox = box.x0 + (box.x1 - box.x0 - (max[0] - min[0]) * scale) / 2;
  // Sit on the bottom of the box, so the dimensions stay close
  const oy = box.y1 - (max[1] - min[1]) * scale;
  return { scale, at: ([x, y]) => [ox + (x - min[0]) * scale, oy + (max[1] - y) * scale] };
}

function polygon(doc: jsPDF, pts: P2[], style: "S" | "F" | "FD") {
  if (pts.length < 2) return;
  const deltas = pts.slice(1).map((p, i) => [p[0] - pts[i][0], p[1] - pts[i][1]]);
  doc.lines(deltas, pts[0][0], pts[0][1], [1, 1], style, true);
}

const fillFor = (m: DrawnMember): RGB => (m.stock.startsWith("pt-") ? TREATED : m.role === "header" || m.role === "ridge" ? HEADER : WOOD);

function drawMembers(doc: jsPDF, members: DrawnMember[], f: Fit) {
  doc.setLineWidth(0.12);
  doc.setDrawColor(...BODY);
  for (const m of members) {
    doc.setFillColor(...fillFor(m));
    for (const poly of m.polys) polygon(doc, poly.map(f.at), "FD");
  }
}

/**
 * An aligned dimension from a to b (page points), drawn `off` mm out along
 * the unit normal `n`, with extension lines back to the points and the text
 * centered on the dimension line, reading along it.
 */
function dim(doc: jsPDF, a: P2, b: P2, n: P2, off: number, text: string, size = 6.5) {
  const pa: P2 = [a[0] + n[0] * off, a[1] + n[1] * off];
  const pb: P2 = [b[0] + n[0] * off, b[1] + n[1] * off];
  doc.setDrawColor(...DIM);
  doc.setLineWidth(0.1);
  doc.line(a[0] + n[0] * 1, a[1] + n[1] * 1, pa[0] + n[0] * 1.2, pa[1] + n[1] * 1.2);
  doc.line(b[0] + n[0] * 1, b[1] + n[1] * 1, pb[0] + n[0] * 1.2, pb[1] + n[1] * 1.2);
  doc.line(pa[0], pa[1], pb[0], pb[1]);
  const len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
  if (len < 0.3) return;
  const d: P2 = [(pb[0] - pa[0]) / len, (pb[1] - pa[1]) / len];
  // Architect's ticks: short slashes at 45 degrees
  for (const p of [pa, pb]) {
    const t: P2 = [(d[0] + n[0]) * 0.9, (d[1] + n[1]) * 0.9];
    doc.line(p[0] - t[0], p[1] - t[1], p[0] + t[0], p[1] + t[1]);
  }
  font(doc, size, DIM);
  // Read left to right, or bottom to top
  let angle = (Math.atan2(-d[1], d[0]) * 180) / Math.PI;
  let dir = d;
  if (angle > 90.5 || angle < -89.5) {
    angle += angle > 0 ? -180 : 180;
    dir = [-d[0], -d[1]];
  }
  const tw = doc.getTextWidth(text);
  const mid: P2 = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2];
  // Text sits on the side away from the drawing; too long for the span, it moves further out
  const side = tw + 1.5 > len ? 3.6 : 0.9;
  const base: P2 = [mid[0] - dir[0] * (tw / 2) + n[0] * side, mid[1] - dir[1] * (tw / 2) + n[1] * side];
  // The baseline must sit away from the line: on an outward normal pointing up (page -y), the text's bottom is at the base
  const up: P2 = [Math.sin((angle * Math.PI) / 180) * -1, -Math.cos((angle * Math.PI) / 180)];
  const below = up[0] * n[0] + up[1] * n[1] < 0;
  const shift = below ? size * 0.3528 * 0.75 : 0;
  doc.text(text, base[0] - up[0] * shift, base[1] - up[1] * shift, { angle });
}

function label(doc: jsPDF, text: string, at: P2, size = 6.5, color: RGB = INK, align: "left" | "center" = "center") {
  font(doc, size, color);
  doc.text(pdfText(text), at[0], at[1], { align });
}

// ── Sheets ───────────────────────────────────────────────────────────────

interface Sheet {
  code: string;
  title: string;
}

export function generatePlansPdf(input: PlansPdfInput): jsPDF {
  const { spec, framing, data } = input;
  const doc = new jsPDF({ unit: "mm", format: "letter", orientation: "landscape" });
  const sheets: Sheet[] = [];
  const start = (code: string, title: string) => {
    if (sheets.length > 0) doc.addPage("letter", "landscape");
    sheets.push({ code, title });
    font(doc, 13, INK, "bold");
    doc.text(pdfText(title), AREA.x0, M + 8);
  };

  // The 3D build guide: /designs/<token>/build
  const guide = input.guideLink ?? `${input.link.replace(/\/$/, "")}/build`;

  // ── Cover ──────────────────────────────────────────────────────────────
  start("G1", "Cover and notes");
  const half = (AREA.x1 - AREA.x0) * 0.56;
  if (input.image) {
    const ratio = input.imageRatio ?? 0.62;
    const w = Math.min(half, (AREA.y1 - AREA.y0 - 30) / ratio);
    doc.addImage(input.image, input.image.startsWith("data:image/png") ? "PNG" : "JPEG", AREA.x0, AREA.y0, w, w * ratio);
  }
  font(doc, 20, INK, "bold");
  const nx = AREA.x0 + half + 8;
  const nw = AREA.x1 - nx;
  const title = doc.splitTextToSize(pdfText(input.name), nw) as string[];
  doc.text(title, nx, AREA.y0 + 6);
  let y = AREA.y0 + 6 + title.length * 8;
  font(doc, 10.5, BODY);
  doc.text(doc.splitTextToSize(pdfText(input.headline), nw) as string[], nx, y);
  y += 10;

  // ── Floor plan ─────────────────────────────────────────────────────────
  start("A1", "Floor plan");
  const walls = planWalls(spec);
  const openings = planOpenings(spec, framing);
  const t = spec.walls.stud === "2x6" ? 5.5 : 3.5;
  {
    // Room for two rows of dimensions all round
    const pad = 22;
    // Extra room at the bottom for the "Front" label above the sheet note
    const box = { x0: AREA.x0 + pad, y0: AREA.y0 + pad, x1: AREA.x1 - pad, y1: AREA.y1 - pad - 10 };
    const f = fit([-spec.width / 2, -spec.depth / 2], [spec.width / 2, spec.depth / 2], box, false);
    doc.setFillColor(...BODY);
    doc.setDrawColor(...INK);
    doc.setLineWidth(0.15);
    for (const w of walls) {
      const on = openings.filter((o) => o.wall === w.id).sort((a, b) => a.s0 - b.s0);
      // Solid wall between the openings
      let at = 0;
      for (const seg of [...on.map((o) => [o.s0, o.s1] as const), [w.length, w.length] as const]) {
        // Text color is the PDF's fill color too: set the wall's every time
        doc.setFillColor(...BODY);
        doc.setDrawColor(...INK);
        doc.setLineWidth(0.15);
        if (seg[0] > at + 0.01) polygon(doc, [wallPoint(w, at), wallPoint(w, seg[0]), wallPoint(w, seg[0], -t), wallPoint(w, at, -t)].map(f.at), "FD");
        at = Math.max(at, seg[1]);
      }
      // Openings: a door's leaf swings, a window shows its glass
      const nPage: P2 = (() => {
        const a = f.at(wallPoint(w, 0));
        const b = f.at(wallPoint(w, 0, 1));
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      })();
      for (const o of on) {
        const a = f.at(wallPoint(w, o.s0));
        const b = f.at(wallPoint(w, o.s1));
        const ai = f.at(wallPoint(w, o.s0, -t));
        const bi = f.at(wallPoint(w, o.s1, -t));
        doc.setDrawColor(...INK);
        doc.setLineWidth(0.1);
        if (o.type === "window" || o.type === "vent") {
          doc.line((a[0] + ai[0]) / 2, (a[1] + ai[1]) / 2, (b[0] + bi[0]) / 2, (b[1] + bi[1]) / 2);
          doc.line(a[0], a[1], b[0], b[1]);
          doc.line(ai[0], ai[1], bi[0], bi[1]);
        } else {
          doc.setLineDashPattern([0.8, 0.6], 0);
          doc.line(a[0], a[1], b[0], b[1]);
          doc.setLineDashPattern([], 0);
        }
        const mid: P2 = [(ai[0] + bi[0]) / 2 - nPage[0] * 5, (ai[1] + bi[1]) / 2 - nPage[1] * 5];
        const name = spec.openings.find((x) => x.id === o.id);
        label(doc, `${typeName(o.type)}${name ? ` ${Math.round(name.width)}" x ${Math.round(name.height)}"` : ""}`, mid, 6, BODY);
      }
      // Corner to edge, edge to edge, edge to corner
      if (on.length > 0) {
        for (const seg of dimensionChain(w.length, on)) dim(doc, f.at(wallPoint(w, seg.s0)), f.at(wallPoint(w, seg.s1)), nPage, 7, ft(seg.s1 - seg.s0));
      }
      // Overall, outside of framing
      dim(doc, f.at(wallPoint(w, 0)), f.at(wallPoint(w, w.length)), nPage, on.length > 0 ? 15 : 7, ft(w.length), 7.5);
    }
    label(doc, "Front", [f.at([0, 0])[0], f.at([0, spec.depth / 2])[1] + 23], 9, MUTED);
    font(doc, 7.5, MUTED);
    doc.text(pdfText(`Dimensions to the outside of the framing. Openings are dimensioned to their rough openings, from the nearer corner. Walls ${nominal(spec.walls.stud)} at ${spec.walls.spacing}" on center.`), AREA.x0, AREA.y1);
  }

  // ── Floor framing ──────────────────────────────────────────────────────
  start("S1", "Foundation and floor framing");
  {
    const d = data.floor;
    const box = { x0: AREA.x0 + 20, y0: AREA.y0 + 14, x1: AREA.x1 - 20, y1: AREA.y1 - 22 };
    const f = fit(d.min, d.max, box, true);
    drawMembers(doc, d.members, f);
    dim(doc, f.at([d.min[0], d.min[1]]), f.at([d.max[0], d.min[1]]), [0, 1], 8, ft(d.max[0] - d.min[0]), 7.5);
    dim(doc, f.at([d.max[0], d.min[1]]), f.at([d.max[0], d.max[1]]), [1, 0], 8, ft(d.max[1] - d.min[1]), 7.5);
    label(doc, "Front", [(box.x0 + box.x1) / 2, box.y1 + 16], 9, MUTED);
    const fl = framing.floor;
    font(doc, 7.5, BODY);
    doc.text(
      doc.splitTextToSize(
        pdfText(
          `Joists ${nominal(fl.joist)} at ${fl.spacing}" on center, ${ft(fl.joistLength)} long, on ${fl.skidCount} skids. Top of subfloor ${ft(fl.floorTop)} above grade. Treated lumber is shaded green.`,
        ),
        AREA.x1 - AREA.x0,
      ) as string[],
      AREA.x0,
      AREA.y0 + 2,
    );
  }

  // ── Wall framing ───────────────────────────────────────────────────────
  // One wall a sheet, all four at one scale so they compare at a glance
  const elevations = data.walls;
  const wallBox = { x0: AREA.x0 + 16, y0: AREA.y0 + 16, x1: AREA.x1 - 22, y1: AREA.y1 - 24 };
  const wallScale = Math.min(...elevations.map((e) => fit(e.min, e.max, { ...wallBox, y0: wallBox.y0 + 8, y1: wallBox.y1 - 14 }, true).scale));
  // Numbered as the server's sheet codes say, so the 3D guide names the same sheets
  for (const e of elevations) {
    start(e.code, `Wall framing: ${WALL_NAMES[e.wall].toLowerCase()} wall`);
    drawWall(doc, e, wallBox, `${WALL_NAMES[e.wall]} wall, seen from outside`, wallScale);
  }

  // ── Roof ───────────────────────────────────────────────────────────────
  const section = data.roof;
  const roof = framing.roof;
  if (section && roof) {
    start(section.code, "Roof framing");
    const box = { x0: AREA.x0 + 16, y0: AREA.y0 + 4, x1: AREA.x1 - 16, y1: AREA.y0 + (AREA.y1 - AREA.y0) * 0.58 };
    const f = fit(section.min, section.max, box, true);
    drawMembers(doc, section.members, f);
    const left = section.min[0];
    dim(doc, f.at([-spec.width / 2, 0]), f.at([spec.width / 2, 0]), [0, 1], 6, ft(spec.width), 7);
    dim(doc, f.at([left, 0]), f.at([left, roof.plateTop]), [-1, 0], 6, `Plates ${ft(roof.plateTop)}`, 6.5);
    dim(doc, f.at([left, 0]), f.at([left, roof.ridgeTop]), [-1, 0], 12, `Top ${ft(roof.ridgeTop)}`, 6.5);
    label(doc, `Section at a rafter pair, seen from the front. Heights from the ground.`, [(box.x0 + box.x1) / 2, box.y1 + 12], 7, MUTED);

    // Rafter cut sheet
    let ty = box.y1 + 20;
    font(doc, 9, INK, "bold");
    doc.text(roof.style === "gambrel" ? "Truss chord cuts" : "Rafter cuts", AREA.x0, ty);
    ty += 5;
    const cols = ["Pitch", "Angle", "Size", "Line length", "Seat cut", "Heel cut", "Tail", "Cut from", "Count"];
    const cx = cols.map((_, i) => AREA.x0 + i * ((AREA.x1 - AREA.x0) / cols.length));
    font(doc, 7, MUTED, "bold");
    cols.forEach((c, i) => doc.text(c, cx[i], ty));
    ty += 1.5;
    doc.setDrawColor(...RULE);
    doc.line(AREA.x0, ty, AREA.x1, ty);
    ty += 4;
    font(doc, 7.5, INK);
    for (const c of roof.cuts) {
      const row = [`${c.pitch}/12`, `${Math.round(c.angleDeg * 10) / 10}°`, nominal(c.nominal), ft(c.lineLength), ft(c.seat), ft(c.heelCut), ft(c.tailLength), ft(c.boardLength), String(c.count)];
      row.forEach((v, i) => doc.text(pdfText(v), cx[i], ty));
      ty += 4.5;
    }
    font(doc, 7, MUTED);
    doc.text(
      doc.splitTextToSize(
        pdfText(
          `Set the speed square to the angle for the plumb cut at the ridge and the birdsmouth. Line length runs along the rafter's bottom edge, ridge plumb cut to the outside of the wall. ${roof.ridge ? `Ridge board ${nominal(roof.ridge)}. ` : ""}${roof.collarTies ? `${roof.collarTies} collar tie pairs. ` : ""}${roof.ridgeStraps ? `${roof.ridgeStraps} ridge straps. ` : ""}`,
        ),
        AREA.x1 - AREA.x0,
      ) as string[],
      AREA.x0,
      ty + 2,
    );
  }

  // ── Build steps ────────────────────────────────────────────────────────
  const steps = data.steps;
  {
    const whole = data.whole;
    const byId = new Map(whole.members.map((m) => [m.id, m]));
    const box = { x0: AREA.x0, y0: AREA.y0 + 4, x1: AREA.x0 + (AREA.x1 - AREA.x0) * 0.56, y1: AREA.y1 - 4 };
    const f = fit(whole.min, whole.max, box, true);
    const tx = box.x1 + 6;
    const tw = AREA.x1 - tx;
    const built = new Set<string>();
    steps.forEach((step, i) => {
      start(`B${i + 1}`, `Step ${i + 1}: ${step.title}`);
      const fresh = new Set(step.adds);
      for (const id of step.adds) built.add(id);
      // Painter's order from the full view: what's built so far, this step's pieces in yellow
      doc.setLineWidth(0.1);
      for (const m of whole.members) {
        if (!built.has(m.id)) continue;
        const isNew = fresh.has(m.id);
        doc.setDrawColor(...(isNew ? INK : MUTED));
        doc.setFillColor(...(isNew ? STEP_NEW : STEP_OLD));
        for (const poly of byId.get(m.id)!.polys) polygon(doc, poly.map(f.at), "FD");
      }
      let ty = AREA.y0 + 2;
      const para = (text: string, size: number, color: RGB, indent = 0, style: "normal" | "bold" = "normal") => {
        font(doc, size, color, style);
        const lines = doc.splitTextToSize(pdfText(text), tw - indent) as string[];
        doc.text(lines, tx + indent, ty);
        ty += lines.length * size * 0.3528 * 1.3 + 1.2;
      };
      const words = input.writing?.[step.id];
      (words?.instructions ?? step.instructions).forEach((t, k) => {
        font(doc, 8, DIM, "bold");
        doc.text(`${k + 1}`, tx, ty);
        para(t, 8, INK, 4);
      });
      const sheet = step.sheet;
      if (sheet) para(`Drawing: sheet ${sheet}`, 7, MUTED);
      // Straight to this step in the 3D guide
      font(doc, 7, DIM);
      doc.textWithLink("See this step in 3D", tx, ty, { url: `${guide}?step=${encodeURIComponent(step.id)}` });
      ty += 7 * 0.3528 * 1.3 + 1.2;
      if (step.checks.length > 0) {
        ty += 1.5;
        para("Check", 8, INK, 0, "bold");
        for (const c of step.checks) para(c, 7.5, BODY, 2);
      }
      if (words?.tip) {
        ty += 1.5;
        para("Tip", 8, INK, 0, "bold");
        para(words.tip, 7.5, BODY, 2);
      }
      if (step.fastenings.length > 0 && ty < AREA.y1 - 12) {
        ty += 1.5;
        para("Fasteners", 8, INK, 0, "bold");
        for (const f of step.fastenings) para(`${f.joint}: ${f.use}, ${f.where.charAt(0).toLowerCase()}${f.where.slice(1)}${f.source === "default" ? " (our default; no code table covers it)" : ""}`, 7.5, BODY, 2);
        if (step.treated) para(data.notes.treated, 7.5, MUTED, 2);
      }
      if (step.parts.length > 0) {
        ty += 1.5;
        para("Parts", 8, INK, 0, "bold");
        for (const [k, p] of step.parts.entries()) {
          if (ty > AREA.y1 - 8 && k < step.parts.length - 1) {
            font(doc, 7.5, MUTED);
            doc.text(pdfText(`and ${step.parts.length - k} more: see the cut list`), tx, ty);
            ty += 3.6;
            break;
          }
          font(doc, 7.5, INK, "bold");
          doc.text(p.mark, tx, ty);
          font(doc, 7.5, BODY);
          doc.text(pdfText(`${p.qty} × ${p.label}, ${formatFeetInches(p.length)}${p.angle ? `, ${p.angle}` : ""}`), tx + 8, ty);
          ty += 3.6;
        }
      }
      if (step.materials.length > 0 && ty < AREA.y1 - 8) {
        ty += 1.5;
        para("Materials", 8, INK, 0, "bold");
        for (const [k, l] of step.materials.entries()) {
          if (ty > AREA.y1 - 8 && k < step.materials.length - 1) {
            para(`and ${step.materials.length - k} more: see the materials list`, 7.5, MUTED, 2);
            break;
          }
          para(l, 7.5, BODY, 2);
        }
      } else if (step.materials.length > 0) {
        para("Materials for this step: see the materials list", 7.5, MUTED);
      }
    });
  }

  // ── Cut list ───────────────────────────────────────────────────────────
  const rows = data.rows;
  {
    const cols = [
      { t: "Mark", w: 12 },
      { t: "Qty", w: 12 },
      { t: "Piece", w: 66 },
      { t: "Stock", w: 44 },
      { t: "Length", w: 26 },
      { t: "Cut", w: 40 },
    ];
    let page = 0;
    let ty = AREA.y1;
    let group = "";
    const header = () => {
      page += 1;
      start(`C${page}`, page === 1 ? "Cut list" : "Cut list, continued");
      ty = AREA.y0 + 2;
      font(doc, 7.5, MUTED, "bold");
      let x = AREA.x0;
      for (const c of cols) {
        doc.text(c.t, x, ty);
        x += c.w;
      }
      ty += 1.5;
      doc.setDrawColor(...RULE);
      doc.line(AREA.x0, ty, AREA.x1, ty);
      ty += 4.5;
      group = "";
    };
    header();
    for (const r of rows) {
      if (ty > AREA.y1 - 6) header();
      if (r.group !== group) {
        group = r.group;
        font(doc, 8, DIM, "bold");
        doc.text(pdfText(r.group), AREA.x0, ty);
        ty += 4.5;
      }
      font(doc, 8, INK);
      const vals = [r.mark, String(r.qty), r.label, stockName(r.stock), ft(r.length), r.cut];
      let x = AREA.x0;
      vals.forEach((v, i) => {
        if (i === 0) font(doc, 8, INK, "bold");
        else font(doc, 8, INK);
        doc.text((doc.splitTextToSize(pdfText(v), cols[i].w - 2) as string[])[0], x, ty);
        x += cols[i].w;
      });
      ty += 4.6;
    }
    font(doc, 7, MUTED);
    doc.text(pdfText(`${rows.reduce((n, r) => n + r.qty, 0)} pieces. Lengths to the nearest 1/16". Angled cuts are off square; rafter patterns are on sheet S4.`), AREA.x0, Math.min(AREA.y1, ty + 3));
  }

  // ── Materials ──────────────────────────────────────────────────────────
  {
    let page = 0;
    let ty = AREA.y1;
    let group = "";
    const header = () => {
      page += 1;
      start(`M${page}`, page === 1 ? "Materials" : "Materials, continued");
      ty = AREA.y0 + 2;
      group = "";
    };
    header();
    for (const l of input.materials) {
      font(doc, 7.5, MUTED);
      const detail = doc.splitTextToSize(pdfText(l.detail), AREA.x1 - AREA.x0 - 90) as string[];
      const h = Math.max(4.6, detail.length * 3.3 + 1.2);
      if (ty + h > AREA.y1 - 2) header();
      if (l.group !== group) {
        group = l.group;
        font(doc, 8, DIM, "bold");
        doc.text(pdfText(input.groupLabels[group] ?? group), AREA.x0, ty);
        ty += 4.5;
      }
      font(doc, 8, INK, "bold");
      doc.text(l.qty.toLocaleString("en-US"), AREA.x0 + 10, ty, { align: "right" });
      font(doc, 8, INK);
      doc.text((doc.splitTextToSize(pdfText(l.label), 74) as string[])[0], AREA.x0 + 13, ty);
      font(doc, 7.5, MUTED);
      doc.text(detail, AREA.x0 + 90, ty);
      ty += h;
    }
  }

  // ── Cover: the index and notes, now the sheets are known ───────────────
  doc.setPage(1);
  font(doc, 9, INK, "bold");
  doc.text("Sheets", nx, y);
  y += 5;
  // Steps, cut list and materials pages read as one range each
  const index: { code: string; title: string }[] = [];
  const RANGES: Record<string, string> = { B: "Build steps", C: "Cut list", M: "Materials" };
  for (const s of sheets) {
    const letter = s.code[0];
    const prev = index[index.length - 1];
    if (RANGES[letter] && prev?.code.startsWith(letter)) prev.code = `${prev.code.split("-")[0]}-${s.code}`;
    else index.push({ code: s.code, title: RANGES[letter] ?? s.title });
  }
  for (const s of index) {
    font(doc, 8, INK, "bold");
    doc.text(s.code, nx, y);
    font(doc, 8, BODY);
    doc.text(pdfText(s.title), nx + 14, y);
    y += 4.2;
  }
  y += 4;
  font(doc, 9, INK, "bold");
  doc.text("Before you build", nx, y);
  y += 5;
  const notes = [
    "Check with your local building department: many places need a permit for an accessory building, and setbacks from property lines apply.",
    "Dimensions govern. The drawings are fitted to each sheet, not to a scale.",
    `Every step in 3D, piece by piece: ${guide}`,
    ...(input.unverified.length > 0 ? [`Not yet checked against a code table or a maker's instructions: ${input.unverified.join(" ")}`] : []),
  ];
  for (const n of notes) {
    font(doc, 7.5, BODY);
    const lines = doc.splitTextToSize(pdfText(n), nw - 4) as string[];
    const room = Math.floor((AREA.y1 - y) / 3.3);
    if (room <= 0) break;
    const shown = lines.length > room ? [...lines.slice(0, room - 1), `${lines[room - 1]}…`] : lines;
    doc.text("•", nx, y);
    doc.text(shown, nx + 3, y);
    y += shown.length * 3.3 + 1.5;
  }

  // ── Title blocks ───────────────────────────────────────────────────────
  sheets.forEach((s, i) => {
    doc.setPage(i + 1);
    doc.setDrawColor(...INK);
    doc.setLineWidth(0.35);
    doc.rect(M, M, W - 2 * M, H - 2 * M);
    const x = W - M - TB;
    doc.line(x, M, x, H - M);
    doc.setFillColor(...YELLOW);
    doc.rect(x, M, TB, 3, "F");
    font(doc, 11, INK, "bold");
    doc.text("Storage Network", x + 4, M + 11);
    font(doc, 7, MUTED);
    doc.text("storage-network.app", x + 4, M + 15);
    let ty = M + 26;
    font(doc, 9, INK, "bold");
    const nm = doc.splitTextToSize(pdfText(input.name), TB - 8) as string[];
    doc.text(nm, x + 4, ty);
    ty += nm.length * 4;
    font(doc, 7, BODY);
    const hl = doc.splitTextToSize(pdfText(input.headline), TB - 8) as string[];
    doc.text(hl, x + 4, ty);
    ty += hl.length * 3.2 + 4;
    font(doc, 7, MUTED);
    doc.text(pdfText(`Drawn ${input.date}`), x + 4, ty);
    // The cover: a code to scan for the 3D guide, for a phone on the job
    if (i === 0) {
      const q = 26;
      const qy = H - M - 34 - q - 12;
      if (qy > ty + 6) {
        drawQr(doc, guide, x + 4, qy, q);
        font(doc, 7.5, INK, "bold");
        doc.text("Scan for the 3D build guide", x + 4, qy + q + 5);
        doc.link(x + 4, qy, q, q, { url: guide });
      }
    }
    // The sheet itself, at the foot
    doc.setLineWidth(0.2);
    doc.line(x, H - M - 34, W - M, H - M - 34);
    font(doc, 8, BODY);
    doc.text(doc.splitTextToSize(pdfText(s.title), TB - 8) as string[], x + 4, H - M - 28);
    font(doc, 22, INK, "bold");
    doc.text(s.code, x + 4, H - M - 8);
    font(doc, 7, MUTED);
    doc.text(`Sheet ${i + 1} of ${sheets.length}`, W - M - 4, H - M - 8, { align: "right" });
    // The license, in the margin of every sheet, with the design it's for
    font(doc, 6, MUTED);
    doc.text(pdfText(`${PLANS_COPYRIGHT} · Licensed for one build of ${input.link.replace(/^https?:\/\//, "")}`), W / 2, H - 4, { align: "center" });
  });
  return doc;
}

const TYPE_NAMES: Record<string, string> = {
  "door-prehung": "Door",
  "door-double": "French doors",
  "door-barn-sitebuilt": "Barn doors",
  rollup: "Roll-up door",
  window: "Window",
  vent: "Vent",
  "pop-door": "Pop door",
  cleanout: "Clean-out",
  "egg-door": "Egg door",
};
const typeName = (t: string) => TYPE_NAMES[t] ?? t.replace(/-/g, " ");

/** One wall's framing elevation, with its layout marks, openings and dimensions */
function drawWall(doc: jsPDF, e: WallElevation, box: { x0: number; y0: number; x1: number; y1: number }, caption: string, scale?: number) {
  // Leave room above for the layout marks and below for two rows of dimensions
  const inner = { x0: box.x0, y0: box.y0 + 8, x1: box.x1, y1: box.y1 - 14 };
  const f = fitAt(e.min, e.max, inner, scale);
  drawMembers(doc, e.members, f);
  font(doc, 8, INK, "bold");
  doc.text(pdfText(caption), box.x0, box.y0);

  // Layout marks: where each stud's left edge goes, measured from the wall's left end
  const marks = e.verticals.filter((v) => v.role === "stud" || v.role === "king-stud" || v.role === "jack-stud" || v.role === "corner-stud");
  const top = f.at([0, e.max[1]])[1];
  font(doc, 4.8, MUTED);
  const seen: number[] = [];
  for (const v of marks) {
    const x = f.at([v.s0, 0])[0];
    if (seen.some((s) => Math.abs(s - x) < 2.2)) continue;
    seen.push(x);
    doc.setDrawColor(...MUTED);
    doc.setLineWidth(0.08);
    doc.line(x, top - 1, x, top - 2.4);
    doc.text(pdfText(formatFeetInches(Math.round(v.s0 * 16) / 16)), x + 0.6, top - 2.8, { angle: 90 });
  }

  // Rough openings: size and header, inside the opening
  for (const o of e.openings) {
    const y0 = e.floorTop + o.ro.bottom;
    const y1 = e.floorTop + o.ro.top;
    const c = f.at([(o.ro.s0 + o.ro.s1) / 2, (y0 + y1) / 2]);
    font(doc, 6, INK, "bold");
    doc.text(pdfText(`RO ${formatFeetInches(o.ro.s1 - o.ro.s0)} x ${formatFeetInches(o.ro.top - o.ro.bottom)}`), c[0], c[1], { align: "center" });
    font(doc, 5.5, BODY);
    doc.text(pdfText(`${o.header.kind === "flat" ? "Flat header" : "Header"} ${nominal(o.header.nominal)}`), c[0], c[1] + 3, { align: "center" });
  }

  // Openings along the bottom, corner to edge; overall below
  const base = f.at([0, e.min[1]])[1];
  const ros = e.openings.map((o) => ({ id: o.id, s0: o.ro.s0, s1: o.ro.s1 }));
  if (ros.length > 0) {
    for (const seg of dimensionChain(e.length, ros)) dim(doc, [f.at([seg.s0, 0])[0], base], [f.at([seg.s1, 0])[0], base], [0, 1], 4, ft(seg.s1 - seg.s0), 6);
  }
  dim(doc, [f.at([0, 0])[0], base], [f.at([e.length, 0])[0], base], [0, 1], ros.length > 0 ? 10 : 4, ft(e.length), 7);

  // Plate height on the right: subfloor to the top of the plates
  const plates = e.members.filter((m) => m.role === "top-plate" || m.role === "cap-plate");
  const plateTop = Math.max(...plates.flatMap((m) => m.polys.flat().map((p) => p[1])));
  if (Number.isFinite(plateTop)) {
    const xr = f.at([e.max[0], 0])[0];
    dim(doc, [xr, f.at([0, e.floorTop])[1]], [xr, f.at([0, plateTop])[1]], [1, 0], 5, ft(plateTop - e.floorTop), 6);
  }
  font(doc, 6, MUTED);
  doc.text(pdfText(`Studs ${stockName(e.studStock)}, cut to ${formatFeetInches(Math.round(e.studLength * 16) / 16)}, at ${e.spacing}" on center. Marks: each stud's left edge from the wall's left end.`), box.x0, box.y1);
}

export type { Drawing };
