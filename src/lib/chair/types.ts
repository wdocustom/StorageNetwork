// ═══════════════════════════════════════════════════════════════════════════
// LOW BOY ADIRONDACK CHAIR — the build guide and plans as data (client-safe)
//
// The chair is fixed (not configurable), so one model describes it: every
// piece's exact outline and where it sits, the cut plans with their marks,
// the screws, the cut list and the steps. It's worked out on the server
// (lib/server/chair-low-boy.ts) and only sent to a buyer's page, so the plan
// never ships in a public bundle. The 3D guide and the printable plans both
// draw from this one model, so they can't disagree.
//
// Units: inches. World axes: x across the chair (+x is your right when you
// stand in front of the chair facing it), y up, z toward the front of the
// chair. The floor is y = 0 and the chair is centered on x = 0, z = 0.
// ═══════════════════════════════════════════════════════════════════════════

export type V2 = [number, number];
export type V3 = [number, number, number];

/** Cut-list marks, in the order the plan lists them */
export type ChairMark = "A" | "B" | "C" | "D" | "E" | "F";

/** One finished piece of the chair */
export interface ChairPart {
  id: string;
  mark: ChairMark;
  /** "Base (right)" */
  name: string;
  stock: "2×6" | "2×8";
  /**
   * The piece's outline in its own plane (u, v), inches, as a closed polygon
   * (no repeated last point). The piece is `thick` deep along local w.
   */
  outline: V2[];
  thick: number;
  /** Grain direction in (u, v): side faces across it are end grain */
  grain: V2;
  /** Local (u, v, w) inches → world inches: column-major 4×4 (three's Matrix4.fromArray) */
  matrix: number[];
  /** World offset it flies in from when its step adds it */
  explode: V3;
  /** One line for the tap label: `38" × 7-1/2" 2×8, dual-angle ends` */
  cut: string;
}

export type ScrewKind = "pocket" | "deck2" | "deck3" | "lag";

/** One fastener, in world inches */
export interface ChairScrew {
  /** Where the head ends up */
  pos: V3;
  /** Unit vector it drives along (head → tip) */
  dir: V3;
  len: number;
  kind: ScrewKind;
  label: string;
}

/** A labeled point on a cut plan, in board coordinates */
export interface CutMarkPoint {
  at: V2;
  label: string;
}

/** How one piece is marked and cut from its blank, in board coordinates (u along the length, v up from the bottom edge) */
export interface ChairCutPlan {
  mark: ChairMark;
  name: string;
  qty: number;
  stock: "2×6" | "2×8";
  /** The square blank: length × width (after any rip) */
  blank: { len: number; width: number };
  /** Rip the board to this width first (from 5-1/2"), if any */
  rip: number | null;
  /** The finished piece */
  outline: V2[];
  /** Offcuts that fall away, each a closed polygon */
  waste: V2[][];
  marks: CutMarkPoint[];
  /** Cut lines to draw dashed */
  lines: [V2, V2][];
  /** Holes to drill (pilot or pocket), board coordinates */
  holes: { at: V2; kind: "pilot" | "pocket" }[];
  /** How to mark and cut it, in order */
  howTo: string[];
}

/** One board from the store and what's cut from it */
export interface BoardLayout {
  stock: string;
  /** Board length, inches */
  len: number;
  pieces: { mark: ChairMark; name: string; len: number }[];
}

export interface CutListRow {
  mark: ChairMark;
  name: string;
  qty: number;
  stock: string;
  size: string;
  notes: string;
}

export type ChairStepKind = "overview" | "cut" | "assemble" | "finish";

export interface ChairStep {
  id: string;
  kind: ChairStepKind;
  title: string;
  /** Short line under the title */
  summary: string;
  /** The full instructions, in order */
  instructions: string[];
  tools: string[];
  /** What goes into this step: `3 × 2-1/2" pocket-hole screws per side` */
  materials: string[];
  proTip?: string;
  /** Part ids this step adds (assembly) */
  adds: string[];
  /** Screw indices this step drives */
  screws: number[];
  /** The cut plan this step shows (cut steps) */
  cut?: ChairMark;
  /** Where the camera looks from (a direction, world) */
  view: V3;
}

export interface ChairModel {
  v: 1;
  name: string;
  /** Overall size, inches */
  dims: { width: number; depth: number; height: number };
  parts: ChairPart[];
  screws: ChairScrew[];
  cuts: ChairCutPlan[];
  cutList: CutListRow[];
  boards: BoardLayout[];
  shopping: {
    lumber: { qty: number; item: string }[];
    hardware: { qty: string; item: string }[];
    tools: string[];
  };
  steps: ChairStep[];
  /** Notes to show where the plan needs the builder to check fit */
  notes: string[];
}
