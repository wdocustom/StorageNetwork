// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the design's checks, passed and not
//
// validate.ts reports what's wrong. This lays every check the engine runs
// out as a list, passing ones included, so the buyer sees what was
// checked and what it came to:
//
//   ok     checked, and it holds (with the numbers that show it)
//   read   a warning: worth a read, nothing blocks
//   fix    an error the design can fix (a change in the designer)
//
// Unsourced rules and the unconfirmed design basis are kept apart, as
// `sourcing`: they block a plan too, but they're ours to close, not the
// buyer's to fix.
//
// Each check names the issue codes it covers. An issue no check covers
// still shows, as its own check, so nothing is dropped.
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import type { FramingIssue, FramingResult } from "@/lib/structures/framing";
import { MESH, meshOf } from "@/lib/structures/rules/coop";
import type { StructureSpec } from "@/lib/structures/spec";
import type { ValidationResult } from "@/lib/structures/validate";

export type CheckStatus = "ok" | "read" | "fix";
/** The designer tab where a check's inputs are changed */
export type CheckTab = "size" | "flock" | "run" | "roof" | "openings" | "walls" | "site";
export type CheckGroup = "Structure" | "Coop" | "Run" | "Site";

export interface Check {
  id: string;
  group: CheckGroup;
  title: string;
  status: CheckStatus;
  /** What it came to when it holds; empty when it doesn't (see messages) */
  detail: string;
  /** The issues behind a "read" or "fix" */
  messages: string[];
  tab: CheckTab;
}

export interface ChecksResult {
  checks: Check[];
  counts: Record<CheckStatus, number>;
  /** Rules not yet sourced (and the design basis, until confirmed): they block a plan, and are ours to close */
  sourcing: FramingIssue[];
}

const SOURCING = new Set(["unsourced-rule", "design-basis"]);
const inch = (n: number) => `${Math.round(n * 10) / 10}″`;
const r1 = (n: number) => Math.round(n * 10) / 10;

interface Def {
  id: string;
  group: CheckGroup;
  title: string;
  tab: CheckTab;
  codes: string[];
  applies?: (spec: StructureSpec, f: FramingResult) => boolean;
  ok: (spec: StructureSpec, f: FramingResult) => string;
}

const isCoop = (s: StructureSpec) => s.kind === "coop" && Boolean(s.coop);
const hasRun = (s: StructureSpec, f: FramingResult) => isCoop(s) && f.run !== null;

const DEFS: Def[] = [
  // ── Structure ─────────────────────────────────────────────────────────
  {
    id: "size",
    group: "Structure",
    title: "Size",
    tab: "size",
    codes: ["size-small", "unsupported", "coop-missing", "coop-style"],
    ok: (s) => `${r1(s.width / 12)} × ${r1(s.depth / 12)} ft, a size the engine frames`,
  },
  {
    id: "floor",
    group: "Structure",
    title: "Floor joists",
    tab: "walls",
    codes: ["floor-span", "joist-length", "rim-splice", "skid-splice", "subfloor-span"],
    ok: (_, f) => `${f.floor.joist.replace("x", "×")} at ${f.floor.spacing}″, spanning ${inch(f.floor.clearSpan)}${f.floor.maxSpan ? ` of ${inch(f.floor.maxSpan)} allowed` : ""}`,
  },
  {
    id: "walls",
    group: "Structure",
    title: "Wall height and studs",
    tab: "walls",
    codes: ["wall-height", "stud-spacing", "plate-splice"],
    ok: (s) => `${inch(s.wallHeight)} walls, ${s.walls.stud.replace("x", "×")} studs at ${s.walls.spacing}″`,
  },
  {
    id: "openings",
    group: "Structure",
    title: "Doors, windows and vents fit",
    tab: "openings",
    codes: ["opening-outside", "opening-overlap", "header-fit", "sill-fit", "door-sill", "door-size", "window-size"],
    ok: (_, f) => {
      const n = f.walls.reduce((a, w) => a + w.openings.length, 0);
      return n ? `${n} ${n === 1 ? "opening" : "openings"} framed, none in another's way` : "No openings to frame";
    },
  },
  {
    id: "headers",
    group: "Structure",
    title: "Headers",
    tab: "openings",
    codes: ["header-span"],
    ok: () => "Every header within its span table",
  },
  {
    id: "roof",
    group: "Structure",
    title: "Rafters and roof",
    tab: "roof",
    codes: [
      "rafter-span",
      "rafter-heel",
      "roof-slope",
      "roof-slope-underlayment",
      "ridge-beam",
      "ridge-depth",
      "ridge-splice",
      "ridge-straps",
      "rafter-tie-spacing",
      "tie-splice",
      "heel-nailing",
      "saltbox-pitch",
      "gambrel-eave",
      "gambrel-pitches",
      "gambrel-shape",
      "rake-small",
      "sheathing-span",
    ],
    ok: (s, f) =>
      f.roof
        ? `${f.roof.rafter.replace("x", "×")} rafters at ${f.roof.spacing}″, spanning ${inch(f.roof.rafterSpan)}${f.roof.maxSpan ? ` of ${inch(f.roof.maxSpan)} allowed` : ""}, ${s.roof.pitch}/12`
        : "Roof framed",
  },
  {
    id: "loft",
    group: "Structure",
    title: "Loft",
    tab: "walls",
    codes: ["loft-fit", "loft-span"],
    applies: (s) => Boolean(s.loft),
    ok: () => "Loft joists within their span, under the roof",
  },
  {
    id: "ramp",
    group: "Structure",
    title: "Ramp",
    tab: "walls",
    codes: ["ramp-door", "ramp-height"],
    applies: (s) => Boolean(s.ramp),
    ok: (_, f) => (f.ramp ? `Rises ${inch(f.ramp.rise)} over ${inch(f.ramp.run)} to the door` : "Ramp framed"),
  },
  // ── Site ──────────────────────────────────────────────────────────────
  {
    id: "loads",
    group: "Site",
    title: "Snow and wind",
    tab: "site",
    codes: ["ground-snow", "wind", "wind-assumed"],
    ok: (s) => `${s.site.roofSnowLoadPsf} psf roof snow${s.site.windMph ? `, ${s.site.windMph} mph wind` : ""}`,
  },
  // ── Coop ──────────────────────────────────────────────────────────────
  {
    id: "coop-space",
    group: "Coop",
    title: "Room inside",
    tab: "flock",
    codes: ["coop-space"],
    applies: isCoop,
    ok: (s, f) => (f.coop ? `${r1(f.coop.area)} sq ft for ${s.coop!.birds} birds (${r1(f.coop.needArea.design)} recommended)` : ""),
  },
  {
    id: "nests",
    group: "Coop",
    title: "Nest boxes",
    tab: "flock",
    codes: ["coop-nests", "coop-fit"],
    applies: isCoop,
    ok: (s, f) => (f.coop?.nests ? `${f.coop.nests.count} for ${s.coop!.birds} hens (${f.coop.nests.needed} needed), clear of the corners and openings` : "No nests"),
  },
  {
    id: "roosts",
    group: "Coop",
    title: "Roosts",
    tab: "flock",
    codes: ["roost-length", "roost-fit", "roost-nest-distance"],
    applies: isCoop,
    ok: (_, f) => (f.coop ? `${inch(f.coop.roosts.total)} of bar (${inch(f.coop.roosts.needed)} needed), away from the nests` : ""),
  },
  {
    id: "vents",
    group: "Coop",
    title: "Vents",
    tab: "openings",
    codes: ["coop-vents", "vent-low"],
    applies: isCoop,
    ok: (_, f) => (f.coop ? `${r1(f.coop.ventArea)} of ${r1(f.coop.ventNeeded)} sq ft, above the roosts` : ""),
  },
  {
    id: "mesh",
    group: "Coop",
    title: "Mesh against predators",
    tab: "flock",
    codes: ["mesh-predators"],
    applies: isCoop,
    ok: (s) => `${MESH.value[meshOf(s.coop)].label} on the vents${s.coop?.run ? " and run" : ""}`,
  },
  {
    id: "pop-door",
    group: "Coop",
    title: "Pop door",
    tab: "openings",
    codes: ["pop-door", "coop-opening"],
    applies: isCoop,
    ok: (s, f) => {
      const pop = s.openings.find((o) => o.type === "pop-door");
      return pop ? `On the ${pop.wall} wall${f.coop?.popRamp ? `, a ${inch(f.coop.popRamp.length)} ramp down` : ""}` : "No pop door";
    },
  },
  {
    id: "legs",
    group: "Coop",
    title: "Legs",
    tab: "flock",
    codes: ["leg-height", "leg-brace"],
    applies: (s, f) => isCoop(s) && Boolean(f.coop?.legs),
    ok: (_, f) => `${f.coop!.legs!.posts} legs, ${inch(f.coop!.legs!.height)} tall, braced`,
  },
  {
    id: "moving",
    group: "Coop",
    title: "Moving it",
    tab: "site",
    codes: ["pallet-jack"],
    applies: (s) => s.coop?.style === "portable",
    ok: () => "Runners set for a pallet jack's forks",
  },
  {
    id: "tractor",
    group: "Coop",
    title: "Moving the tractor",
    tab: "run",
    codes: ["tractor-run", "tractor-legs", "tractor-length", "run-under-clearance"],
    applies: (s) => s.coop?.style === "tractor",
    ok: (_, f) =>
      f.run?.tractor
        ? `Two runners ${Math.round((f.run.tractor.runnerLength / 12) * 10) / 10} ft long, bolted to ${f.run.tractor.bolted} legs and posts; handles ${f.run.tractor.handle}″ past the run, wheels at the coop`
        : "",
  },
  // ── Run ───────────────────────────────────────────────────────────────
  {
    id: "run-space",
    group: "Run",
    title: "Room in the run",
    tab: "run",
    codes: ["run-space"],
    applies: hasRun,
    ok: (_, f) => `${Math.round(f.run!.area)} of ${Math.round(f.run!.needed)} sq ft`,
  },
  {
    id: "run-way-in",
    group: "Run",
    title: "Way in from the coop",
    tab: "run",
    codes: ["run-pop-door"],
    applies: hasRun,
    ok: (_, f) => `The pop door opens into it, on the ${f.run!.side} wall`,
  },
  {
    id: "run-clear",
    group: "Run",
    title: "Clear of the coop's doors",
    tab: "run",
    codes: ["run-conflict"],
    applies: hasRun,
    ok: (_, f) => `Nothing on the ${f.run!.side} wall opens into it but the pop door`,
  },
  {
    id: "run-height",
    group: "Run",
    title: "Height and door",
    tab: "run",
    codes: ["run-height", "run-door", "run-door-height"],
    applies: hasRun,
    ok: (_, f) => `${inch(f.run!.height)} tall, under the coop's eaves${f.run!.door ? `; a ${inch(f.run!.door.height)} door` : ""}`,
  },
  {
    id: "run-top",
    group: "Run",
    title: "Covered top",
    tab: "run",
    codes: ["run-open-top"],
    applies: hasRun,
    ok: (s) => (s.coop?.run?.roof === "solid" ? "Metal roof" : s.coop?.run?.roof === "clear" ? "Clear roof" : "Cloth over the top"),
  },
  {
    id: "run-eggs",
    group: "Run",
    title: "Eggs from outside",
    tab: "run",
    codes: ["run-nests"],
    applies: hasRun,
    ok: () => "The nest lids open outside the run",
  },
];

const GROUP_OF_TAB: Record<CheckTab, CheckGroup> = { size: "Structure", walls: "Structure", openings: "Structure", roof: "Structure", site: "Site", flock: "Coop", run: "Run" };
/** Where an issue no check covers goes, by its ref */
function tabForRef(ref: string): CheckTab {
  if (ref === "run") return "run";
  if (ref === "coop") return "flock";
  if (ref === "roof") return "roof";
  if (ref === "foundation" || ref === "site") return "site";
  return "openings";
}

export function designChecks(spec: StructureSpec, framing: FramingResult, validation: ValidationResult): ChecksResult {
  const issues = [...validation.errors, ...validation.warnings];
  const sourcing = issues.filter((i) => SOURCING.has(i.code));
  const rest = issues.filter((i) => !SOURCING.has(i.code));
  const covered = new Set<FramingIssue>();
  const checks: Check[] = [];

  for (const def of DEFS) {
    const mine = rest.filter((i) => def.codes.includes(i.code));
    // A check that doesn't apply still shows when it caught something
    if (def.applies && !def.applies(spec, framing) && mine.length === 0) continue;
    mine.forEach((i) => covered.add(i));
    const status: CheckStatus = mine.some((i) => i.level === "error") ? "fix" : mine.length ? "read" : "ok";
    checks.push({ id: def.id, group: def.group, title: def.title, tab: def.tab, status, detail: status === "ok" ? def.ok(spec, framing) : "", messages: mine.map((i) => i.message) });
  }
  // Anything else, as its own check
  for (const i of rest) {
    if (covered.has(i)) continue;
    const tab = tabForRef(i.ref ?? "");
    checks.push({ id: `other:${i.code}:${i.ref}`, group: GROUP_OF_TAB[tab], title: i.code.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()), tab, status: i.level === "error" ? "fix" : "read", detail: "", messages: [i.message] });
  }

  const counts: Record<CheckStatus, number> = { ok: 0, read: 0, fix: 0 };
  for (const c of checks) counts[c.status]++;
  return { checks, counts, sourcing };
}
