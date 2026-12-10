// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the build, in order: the steps the plans and the 3D guide
// walk through
//
// Built from the frame itself, so every framing piece is in exactly one
// step, and a step never asks for a piece before what it's fastened to:
//
//   site        the pad, and the skids or legs
//   floor       rims and joists, then the subfloor
//   walls       each wall framed flat on the deck and stood up: the eave
//               (bearing) walls first, the gable walls between them
//   cap plates  lapped over the corners to tie the walls
//   roof        ridge, rafters and ties; then the gable ends; then the
//               overhangs (fly rafters, ladder blocks)
//   skin        sheathing and roofing, siding and trim
//   openings    doors and windows set in their rough openings
//   extras      loft, ramp, site-built doors, coop fittings, the run
//
// The words are plain and come from the design's own numbers (sizes,
// spacing, counts), never invented. Pure and client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import { formatFeetInches } from "@/lib/builder/units";
import { cutList, type CutRow } from "@/lib/structures/drawings";
import type { FramingResult } from "@/lib/structures/framing";
import type { Member, MemberCut } from "@/lib/structures/members";
import { codeFastening, type StepFastening } from "@/lib/structures/rules/fastening";
import { COOP_LEG_FASTENING } from "@/lib/structures/rules/coop";
import type { TakeoffLine } from "@/lib/structures/pricing/types";
import type { StructureSpec, WallId } from "@/lib/structures/spec";

export type BuildPhase = "site" | "floor" | "walls" | "roof" | "skin" | "openings" | "extras";

/** What each phase is called, in the guide and on the customer's progress */
export const PHASE_NAMES: Record<BuildPhase, string> = {
  site: "Site and foundation",
  floor: "Floor",
  walls: "Walls",
  roof: "Roof framing",
  skin: "Roofing and siding",
  openings: "Doors and windows",
  extras: "Finishing",
};

export interface BuildStep {
  id: string;
  phase: BuildPhase;
  title: string;
  /** What to do, in order */
  instructions: string[];
  /** Checks before moving on: square, plumb, level */
  checks: string[];
  /** The framing pieces this step adds */
  adds: string[];
  /** Those pieces by cut-list mark, with the stock they're cut from and how their ends are cut */
  parts: { mark: string; label: string; qty: number; length: number; stock: string; cut: MemberCut }[];
  /** What fastens each joint the step makes: the IRC table where it covers the joint */
  fastenings: StepFastening[];
  /** The step's pieces include treated lumber: its fasteners must be galvanized or stainless */
  treated: boolean;
  /** Other materials the step uses (sheets, roofing, hardware), as the materials list names them */
  materials: { label: string; qty: number; unit: string }[];
  /** The drawing sheet that shows it: "S1", or a wall ("wall:front") for the plans to resolve */
  sheet?: string;
}

const ft = (n: number) => formatFeetInches(Math.round(n * 16) / 16);

/**
 * How a piece's ends are cut, said the way a carpenter marks it. Two angled
 * ends with different long and short edges lean toward each other (a knee
 * brace, a collar tie); the edges give the lengths to mark.
 */
export function cutHow(cut: MemberCut): string | null {
  if (cut.kind === "square") return null;
  if (cut.kind === "rafter") return cut.pattern === "fly" ? "Cut like the rafter pattern, without the birdsmouth" : "Cut from the rafter pattern: plumb cut and birdsmouth";
  const deg = (d: number) => `${Math.round(d * 10) / 10}°`;
  const edges = Math.abs(cut.longPoint - cut.shortPoint) > 1 / 32 ? `: ${ft(cut.longPoint)} on the long edge, ${ft(cut.shortPoint)} on the short edge` : "";
  if (cut.degrees2 !== undefined && Math.abs(cut.degrees2 - cut.degrees) > 0.05) return `${deg(cut.degrees)} on one end and ${deg(cut.degrees2)} on the other${edges}`;
  if (cut.ends === 2) return `${deg(cut.degrees)} on both ends${edges ? `, angled toward each other${edges}` : ", parallel"}`;
  return `${deg(cut.degrees)} on one end${edges}`;
}
const nominal = (s: string) => s.replace("x", "×");
const WALL_NAMES: Record<WallId, string> = { front: "front", back: "back", left: "left", right: "right" };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const GABLE_ROLES = new Set(["gable-stud", "ridge-post"]);
const OVERHANG_ROLES = new Set(["fly-rafter", "ladder-block"]);

/** A step's material as a builder reads it: "168 sq ft landscape fabric", "4 sheets", "2 bundles" read fine bare */
const MEASURES = new Set(["sq ft", "lin ft", "cu yd"]);
export function materialText(m: { label: string; qty: number; unit: string }): string {
  const qty = m.qty.toLocaleString("en-US");
  if (!MEASURES.has(m.unit)) return `${qty} ${m.label}`;
  const label = /^[A-Z][a-z]/.test(m.label) ? m.label[0].toLowerCase() + m.label.slice(1) : m.label;
  return `${qty} ${m.unit} ${label}`;
}

/** The materials list's non-lumber lines for a group (lumber is in the parts) */
function materialsFor(lines: TakeoffLine[], groups: string[], opts: { boards?: boolean } = {}) {
  return lines.filter((l) => groups.includes(l.group) && l.qty > 0 && (opts.boards || l.unit !== "board")).map((l) => ({ label: l.label, qty: l.qty, unit: l.unit }));
}

export function buildSteps(spec: StructureSpec, framing: FramingResult, lines: TakeoffLine[]): BuildStep[] {
  const rows = cutList(framing.members);
  const markOf = new Map<string, CutRow>();
  for (const r of rows) for (const id of r.ids) markOf.set(id, r);
  const taken = new Set<string>();
  const steps: BuildStep[] = [];

  const add = (step: Omit<BuildStep, "adds" | "parts" | "fastenings" | "treated"> & { fastenings?: StepFastening[] }, members: Member[]) => {
    const fresh = members.filter((m) => !taken.has(m.id));
    for (const m of fresh) taken.add(m.id);
    const parts = new Map<string, BuildStep["parts"][number]>();
    for (const m of fresh) {
      const r = markOf.get(m.id)!;
      const p = parts.get(r.mark);
      if (p) p.qty += 1;
      else parts.set(r.mark, { mark: r.mark, label: r.label, qty: 1, length: r.length, stock: r.stock, cut: r.cut });
    }
    steps.push({ ...step, fastenings: step.fastenings ?? [], treated: fresh.some((m) => m.stock.startsWith("pt-")), adds: fresh.map((m) => m.id), parts: [...parts.values()].sort((a, b) => a.mark.localeCompare(b.mark, "en", { numeric: true }) || a.mark.length - b.mark.length) });
  };
  const of = (pred: (m: Member) => boolean) => framing.members.filter(pred);

  // ── Site and foundation ────────────────────────────────────────────────
  const fl = framing.floor;
  const foundation = of((m) => m.assembly === "foundation");
  const legs = spec.foundation.type === "legs";
  const gravel = spec.foundation.type === "gravel-skids";
  const site = materialsFor(lines, ["site"], { boards: true });
  if (gravel || site.length > 0) {
    add(
      {
        id: "site",
        phase: "site",
        title: gravel ? "Lay the gravel pad" : "Get the site ready",
        instructions: gravel
          ? [
              "Mark out the pad, 12\" past the building all round, and strip the sod and topsoil inside it.",
              "Set the treated frame that holds the stone, level all round; check its diagonals match.",
              "Lay the landscape fabric, then spread the crushed stone 4\" deep and compact it in layers, keeping it level.",
            ]
          : ["Clear and level the ground where it stands, a little past the building all round."],
        checks: ["Level across and along the pad, within 1/4\" over its length."],
        materials: site,
        sheet: "S1",
      },
      gravel ? foundation.filter((m) => m.role !== "skid") : [],
    );
  }
  if (legs) {
    add(
      {
        id: "legs",
        phase: "site",
        title: "Set the legs",
        instructions: [
          `Cut the legs (${plural(foundation.filter((m) => m.role === "leg").length, "leg")}) square, and the knee braces with their ends angled as the parts list shows.`,
          "Fasten a post cap to the top of each leg and seat the runners in them, the legs at the runners' ends and between, where sheet S1 shows them.",
          "Screw the knee braces to each end leg and its runner, on the runner's inside face, then stand the frame up on its legs and level it.",
        ],
        fastenings: [
          { joint: "Legs to runners", use: COOP_LEG_FASTENING.value.legToRunner, alternatives: [], where: COOP_LEG_FASTENING.value.legToRunnerWhere, source: "default" },
          { joint: "Knee braces", use: COOP_LEG_FASTENING.value.brace, alternatives: [], where: COOP_LEG_FASTENING.value.braceWhere, source: "default" },
        ],
        checks: ["Every leg plumb both ways, the frame level across and along."],
        materials: [],
        sheet: "S1",
      },
      foundation,
    );
  } else {
    add(
      {
        id: "skids",
        phase: "site",
        title: "Lay the skids",
        instructions: [
          `Lay the ${plural(fl.skidCount, "skid")} on the ${gravel ? "pad" : "ground"}, parallel, where sheet S1 shows them.`,
          "Level each one along its length and to the others, shimming with solid treated blocking or stone, never wood scraps.",
        ],
        checks: ["The tops of all the skids in one level plane: check with a straight board and a level across them."],
        materials: [],
        sheet: "S1",
      },
      foundation,
    );
  }

  // ── Floor ──────────────────────────────────────────────────────────────
  const diag = Math.hypot(spec.width, spec.depth);
  add(
    {
      id: "floor-frame",
      phase: "floor",
      title: "Build the floor frame",
      instructions: [
        "Nail the rims (the band joists) to the ends of the first and last joists to make a box.",
        `Mark the joist layout on both rims at ${fl.spacing}" on center and nail each ${nominal(fl.joist)} joist in, crown up.`,
        `Set the frame on the ${legs ? "runners" : "skids"} and fasten it down where each joist crosses ${legs ? "a runner" : "a skid"}.`,
      ],
      checks: [`Square: both diagonals ${ft(diag)}. Nudge the frame until they match before fastening it down.`],
      materials: [],
      fastenings: [
        codeFastening("Rims to joist ends", "band-to-joist", { prefer: "16d common" }),
        codeFastening(legs ? "Joists to the runners" : "Joists to the skids", "joist-to-sill", { prefer: "8d common", where: "Toe nail where each joist crosses" }),
      ],
      sheet: "S1",
    },
    of((m) => m.assembly === "floor"),
  );
  add(
    {
      id: "subfloor",
      phase: "floor",
      title: "Lay the subfloor",
      instructions: [
        "Glue and nail the sheets across the joists, starting square at one corner, with the long edges across the joists.",
        "Stagger the end joints by half a sheet from row to row, and break every end on a joist.",
      ],
      checks: ["The sheets' edges flush with the rims; trim any overhang."],
      materials: materialsFor(lines, ["floor"]),
      fastenings: [
        spec.floor.subfloor === "ply-5/8" || spec.floor.subfloor === "ply-3/4-tg"
          ? codeFastening("Subfloor to joists", "panel-19/32-3/4", { where: '6" apart along the sheet edges, 12" apart on the joists between' })
          : codeFastening("Subfloor to joists", "panel-3/8-1/2", { where: '6" apart along the sheet edges and on the joists between' }),
      ],
      sheet: "S1",
    },
    [],
  );

  // ── Walls ──────────────────────────────────────────────────────────────
  const order = [...framing.walls].sort((a, b) => Number(b.bearing) - Number(a.bearing));
  for (const w of order) {
    const members = of((m) => m.assembly === `wall:${w.id}` && !GABLE_ROLES.has(m.role) && m.role !== "cap-plate");
    const ros = w.openings
      .map((o) => `${ft(o.ro.s1 - o.ro.s0)} × ${ft(o.ro.top - o.ro.bottom)} rough opening, ${ft(o.ro.s0)} from the left corner, with a ${nominal(o.header.nominal)} ${o.header.kind === "flat" ? "flat header" : "header"}`)
      .map((t) => `Frame the ${t}: king studs, jacks, header and cripples.`);
    const height = Math.max(...members.filter((m) => m.role === "top-plate").map((m) => m.position[1] + m.thickness / 2), 0) - fl.floorTop;
    add(
      {
        id: `wall-${w.id}`,
        phase: "walls",
        title: `Frame and raise the ${WALL_NAMES[w.id]} wall`,
        instructions: [
          `Lay the bottom and top plates side by side on the deck and mark the stud layout from the ${WALL_NAMES[w.id]} wall's sheet: studs at ${spec.walls.spacing}" on center from the left end, seen from outside.`,
          `Nail the studs (${ft(w.studLength)}) between the plates, two 16d nails through each plate into each stud.`,
          ...ros,
          `Stand the wall up on the ${w.bearing ? "long edge of the deck" : "deck, between the walls already up"}, flush with the outside of the rim, and nail the bottom plate down through the subfloor into the rim and joists.`,
          "Brace it plumb with a diagonal board to a stake or the deck until the next wall is up.",
        ],
        checks: [`Square before it goes up: diagonals ${ft(Math.hypot(w.length, height > 0 ? height : w.height))} both ways.`, "Plumb at both ends once it's standing."],
        materials: [],
        fastenings: [
          codeFastening("Studs to plates", "plate-to-stud", { row: 1, prefer: "16d common", where: "End nail through the plate into each stud" }),
          ...(w.openings.length
            ? [
                codeFastening("King studs to the header ends", "king-to-header", { prefer: "16d common" }),
                codeFastening("Jack studs to king studs", "stud-to-stud", { prefer: "16d common" }),
                ...(w.openings.some((o) => o.header.kind !== "flat") ? [codeFastening("Header pieces together", "built-up-header", { prefer: "16d common" })] : []),
              ]
            : []),
          codeFastening("Bottom plate to the floor", "bottom-plate-to-floor", { prefer: "16d common", where: '16" apart, through the subfloor into the rim and joists' }),
        ],
        sheet: `wall:${w.id}`,
      },
      members,
    );
  }
  const caps = of((m) => m.role === "cap-plate");
  if (caps.length > 0)
    add(
      {
        id: "cap-plates",
        phase: "walls",
        title: "Tie the walls with the cap plates",
        instructions: ["Nail the cap plates on top of the top plates, lapping them over the corners so each corner is locked to the next wall.", "Nail the corner studs together where the walls meet."],
        checks: ["Every wall plumb and the top of the walls square: the diagonals across the top match."],
        materials: [],
        fastenings: [
          codeFastening("Cap plate to top plate", "top-plate-to-top-plate", { prefer: "16d common" }),
          codeFastening("Cap plate laps at the corners", "top-plate-laps", { prefer: "16d common" }),
          codeFastening("Corner studs together", "corner-studs", { row: 1, prefer: "16d common" }),
        ],
      },
      caps,
    );

  // ── Roof ───────────────────────────────────────────────────────────────
  const roof = framing.roof;
  const roofFrame = of((m) => m.assembly === "roof" && !OVERHANG_ROLES.has(m.role));
  if (roof && roofFrame.length > 0) {
    const cut = roof.commonRafter;
    add(
      {
        id: "roof-frame",
        phase: "roof",
        title: roof.style === "gambrel" ? "Build and raise the trusses" : "Raise the ridge and rafters",
        instructions:
          roof.style === "gambrel"
            ? [
                "Lay out one truss full size on the deck from the roof sheet, and screw blocks down along its outline as a jig.",
                "Build every truss in the jig, gussets on both faces, so they all match.",
                `Stand the trusses at ${roof.spacing}" on center along the walls and toe-nail them to the plates; brace them as you go.`,
              ]
            : [
                `Cut one rafter from the roof sheet's pattern: ${cut.angleDeg.toFixed(1)}° plumb cut at the ridge, a birdsmouth with a ${ft(cut.seat)} seat, ${ft(cut.lineLength)} line length. Test it at both ends of the building, then use it to mark the rest (${cut.count} in all).`,
                ...(roof.ridge ? [`Mark the rafter layout at ${roof.spacing}" on center on the ridge board and on the top plates, starting from the same end.`, "Hold the ridge up at its height on temporary posts, then set the first rafter pair at each end to hold it."] : [`Mark the rafter layout at ${roof.spacing}" on center on both walls' top plates.`]),
                "Fill in the rafter pairs, each one nailed at the birdsmouth to the plate and at the top to the ridge.",
                ...(roof.collarTies ? [`Add the ${plural(roof.collarTies, "collar tie")} and the rafter ties where the roof sheet shows them.`] : ["Add the rafter ties where the roof sheet shows them."]),
                ...(roof.ridgeStraps ? [`Strap across the ridge at ${plural(roof.ridgeStraps, "rafter pair")}.`] : []),
              ],
        checks: ["The ridge level and straight from end to end, the rafters plumb.", ...(roof.ridge ? ["The walls haven't spread: the plates are the same distance apart at the ends and the middle."] : [])],
        materials: [],
        fastenings:
          roof.style === "gambrel"
            ? [codeFastening("Trusses to the top plates", "rafter-to-plate", { prefer: "10d common" })]
            : [
                codeFastening("Rafters to the top plates", "rafter-to-plate", { prefer: "10d common", where: "Toe nail at the birdsmouth: 2 on one side, 1 on the other" }),
                ...(roof.ridge ? [codeFastening("Rafters to the ridge", "rafter-to-ridge", { prefer: "10d common" })] : []),
                ...(roof.collarTies ? [codeFastening("Collar ties to rafters", "collar-tie-to-rafter", { prefer: "10d common" })] : []),
              ],
        sheet: "roof",
      },
      roofFrame,
    );
  }
  const gables = of((m) => GABLE_ROLES.has(m.role));
  if (gables.length > 0)
    add(
      {
        id: "gable-ends",
        phase: "roof",
        ...(spec.roof.style === "lean-to"
          ? {
              title: "Frame the side walls up to the roof",
              instructions: [
                "The roof slopes across each side wall, so the studs above the top plate get shorter toward the low wall. Measure each one in place from the top plate to the end rafter; the cut list gives the lengths and the angle for the top cut.",
                "Nail them in on the wall's stud layout, flush with the outside of the wall.",
              ],
            }
          : {
              title: "Frame the gable ends",
              instructions: ["Measure each gable stud in place from the top plate to the end rafter; the cut list gives the lengths and the angle for the top cut.", "Nail them in on the wall's stud layout, flush with the outside of the wall."],
            }),
        checks: ["The end rafters straight, not bowed by a stud cut long."],
        materials: [],
        fastenings: [codeFastening("Studs to the top plate", "plate-to-stud", { prefer: "8d common", where: "Toe nail at the plate" })],
      },
      gables,
    );
  const overhang = of((m) => m.assembly === "roof" && OVERHANG_ROLES.has(m.role));
  if (overhang.length > 0)
    add(
      {
        id: "overhangs",
        phase: "roof",
        title: "Build the rake overhangs",
        instructions: [`Nail the ladder blocks to the end rafters at the rafter spacing, then the fly rafter across their ends: a ${ft(spec.roof.rakeOverhang)} overhang at each gable end.`],
        checks: ["The fly rafters straight and in line with the roof plane."],
        materials: [],
        fastenings: [codeFastening("Ladder blocks to the end rafter, and the fly rafter to the blocks", "blocking-between-rafters", { row: 1, prefer: "16d common" })],
      },
      overhang,
    );

  // ── Skin ───────────────────────────────────────────────────────────────
  const roofing = materialsFor(lines, ["roof"]);
  if (roofing.length > 0)
    add(
      {
        id: "roofing",
        phase: "skin",
        title: "Sheathe and roof it",
        instructions: [
          "Sheathe the roof from the eaves up, long edges across the rafters, staggering the joints and leaving a 1/8\" gap between sheets.",
          ...(spec.roof.covering === "metal"
            ? ["Lay the metal panels from the end away from the wind, lapping each one, screwed through the flats with sealing-washer screws.", "Finish with the ridge cap."]
            : spec.roof.covering === "asphalt"
              ? ["Run drip edge along the eaves, then the underlayment from the eaves up, then drip edge up the rakes over it.", "Lay the starter strip, then the shingles from the eaves up, following the maker's nailing pattern on the bundle.", "Finish with the ridge cap shingles."]
              : []),
        ],
        checks: ["No sheathing joint lines up with the one above it."],
        materials: roofing,
        fastenings: [codeFastening("Roof sheathing to rafters", "panel-3/8-1/2", { row: 1, prefer: "8d common", where: '6" apart along the sheet edges and on the rafters between' })],
      },
      [],
    );
  const siding = materialsFor(lines, ["siding", "trim"], { boards: true });
  if (siding.length > 0)
    add(
      {
        id: "siding",
        phase: "skin",
        title: "Side and trim it",
        instructions: [
          ...(spec.walls.housewrap ? ["Wrap the walls, lapping each course over the one below and taping the seams."] : []),
          "Hang the siding from the bottom up, starting level, with its bottom edge lapped over the rim, nailed on the stud layout.",
          "Cut the siding out around the rough openings as you go.",
          "Add the corner boards, casings, fascia and rake boards.",
        ],
        checks: ["The first course level: everything above it follows it."],
        materials: siding,
      },
      [],
    );

  // ── Openings ───────────────────────────────────────────────────────────
  const units = spec.openings.filter((o) => o.type !== "door-barn-sitebuilt" && o.type !== "vent" && o.type !== "pop-door" && o.type !== "cleanout" && o.type !== "egg-door");
  if (units.length > 0)
    add(
      {
        id: "doors-windows",
        phase: "openings",
        title: "Set the doors and windows",
        instructions: [
          "Set each unit in its rough opening from outside, centered, shimmed level and plumb.",
          "Fasten it through the flange or jamb where its maker says, then check it opens and closes freely before the last fasteners go in.",
          "Flash the head and caulk the flanges to the siding.",
        ],
        checks: ["Every door swings and latches without binding; every window opens."],
        materials: materialsFor(lines, ["doors"]).filter((l) => !/hinge|latch|hasp/i.test(l.label)),
      },
      [],
    );

  // ── Extras ─────────────────────────────────────────────────────────────
  const loft = of((m) => m.assembly === "loft");
  if (loft.length > 0) add({ id: "loft", phase: "extras", title: "Build the loft", instructions: ["Fasten the ledger to the wall studs, then hang the loft joists from it and the wall at the spacing the parts list gives.", "Lay the loft deck across them."], checks: ["The loft joists level."], materials: materialsFor(lines, ["loft"]) }, loft);
  const ramp = of((m) => m.assembly === "ramp");
  if (ramp.length > 0) add({ id: "ramp", phase: "extras", title: "Build the ramp", instructions: ["Cut the tapered wedges from the parts list and fasten them to the ledger on the rim under the door.", "Deck the ramp, with the boards across the slope."], checks: ["The top of the ramp flush with the floor at the door."], materials: materialsFor(lines, ["ramp"], { boards: false }) }, ramp);
  const doors = of((m) => m.assembly.startsWith("door:"));
  if (doors.length > 0)
    add(
      {
        id: "barn-doors",
        phase: "extras",
        title: "Build and hang the doors",
        instructions: ["Lay the rails and stiles out square on the deck, then the facing over them, and add the Z-brace on the back.", "Hang each door on its strap hinges with an even gap all round, and fit the latch."],
        checks: ["The doors meet evenly at the middle and clear the floor."],
        materials: materialsFor(lines, ["doors"]).filter((l) => /hinge|latch|hasp/i.test(l.label)),
      },
      doors,
    );
  const coop = of((m) => m.assembly === "coop");
  if (coop.length > 0)
    add(
      {
        id: "coop",
        phase: "extras",
        title: "Fit out the coop",
        instructions: ["Build the nest boxes and fasten the bank to the wall framing; hinge the lid.", "Fasten the roost cleats and set the roost bars at the heights the parts list gives.", "Fit the droppings board under the roosts, and the pop door and its ramp.", "Screen every vent and gap with the hardware cloth."],
        checks: ["No gap larger than 1/2\" anywhere a predator could get in."],
        materials: materialsFor(lines, ["coop"]),
      },
      coop,
    );
  const run = of((m) => m.assembly === "run");
  if (run.length > 0)
    add(
      {
        id: "run",
        phase: "extras",
        title: spec.coop?.style === "tractor" ? "Build the run and the tractor frame" : "Build the run",
        instructions: [
          spec.coop?.style === "tractor" ? "Lay the runners and bolt the coop's legs and the run's posts to them." : "Set the run's posts in the ground on the layout, plumb, and pack the holes.",
          "Add the rails and, for a roof, its joists.",
          "Hang the hardware cloth, stapled or screwed every few inches, lapped onto the framing and over the apron.",
        ],
        checks: ["Posts plumb and the cloth tight, with no gap at the coop."],
        materials: materialsFor(lines, ["run"], { boards: false }),
      },
      run,
    );

  // Anything the steps above don't name goes in at the end, so nothing is left out
  const rest = framing.members.filter((m) => !taken.has(m.id));
  if (rest.length > 0) add({ id: "finish", phase: "extras", title: "Finish the framing", instructions: ["Fit the remaining pieces from the parts list where the drawings show them."], checks: [], materials: [] }, rest);
  return steps;
}
