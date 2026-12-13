// ═══════════════════════════════════════════════════════════════════════════
// Guide scene — what the 3D build guide draws, computed on the server.
//
// The rules that turn a design into a build (frame dimensions, rail heights,
// where every board and screw goes, brace layouts, the step text and
// materials) live in server-only code: lib/server/guide-scene.ts. A buyer's
// browser gets only this finished description for the design they bought, so
// the guide's code holds no build rules to lift.
//
// Types only — safe to import anywhere. Units are inches.
// ═══════════════════════════════════════════════════════════════════════════

export type V3 = [number, number, number];

export type PartGroup =
  | "posts"
  | "rails"
  | "bottomPlates"
  | "topPlates"
  | "casters"
  | "plyTop"
  | "screws"
  | "plateScrews"
  | "casterScrews"
  | "backSupports";

export type PartVisibility = "visible" | "ghosted" | "hidden";

/** Parts that move together in the exploded view and the step reveals. */
export type AnimChannel = "posts" | "rails" | "bp" | "tp" | "plyTop" | "casters";

export interface SceneScrew {
  pos: V3;
  rot: V3;
  /** Inches */
  len: number;
  label: string;
}

export interface ScenePart {
  /** pine: dimensional lumber; plywood: plywood strip; plytop: the worktop; caster: a wheel */
  kind: "pine" | "plywood" | "plytop" | "caster";
  /** Visibility group (step.partStates) */
  group: PartGroup;
  /** Moves with this channel; omitted = stays put */
  ch?: AnimChannel;
  /** Offset in the exploded view */
  exp?: V3;
  pos: V3;
  /** Box size (not for casters) */
  size?: V3;
  /** Rotation about Z (braces) */
  rz?: number;
  label?: string;
  /** Screws through this part, in its own (rotated) frame — shown while the part is fully visible */
  screws?: SceneScrew[];
}

/** Screws placed in the frame's coordinates. */
export interface SceneScrewSet {
  group: PartGroup;
  /** Step ids it shows in ("exploded" = the exploded view); omitted = whenever its group is visible */
  when?: string[];
  screws: SceneScrew[];
}

export interface MaterialLine {
  name: string;
  qty: string;
  detail: string;
}

export interface GuideStep {
  id: string;
  title: string;
  instruction: string;
  materials: MaterialLine[];
  tools: { name: string; detail?: string }[];
  screwType?: { label: string; length: number; description: string };
  proTip?: string;
  partStates: Record<PartGroup, PartVisibility>;
  cameraHint?: string;
  squareCheck?: boolean;
  /** The unit lies on its front for this step */
  laid?: boolean;
  /** Step-specific moves for parts, by channel */
  offsets?: Partial<Record<AnimChannel, V3>>;
}

export interface GuideScene {
  v: 1;
  /** Outside width, frame height (plates + upright), with casters, depth */
  totalW: number;
  frameH: number;
  overallH: number;
  depth: number;
  /** Real plate length (the square-check tapes measure it) */
  plateLen: number;
  /** Caster height when it rolls, else 0 */
  lift: number;
  /** How far the exploded view drops its lowest part (for the floor) */
  explodeDrop: number;
  /** Thickness of the back braces (the square-check tapes lie over them) */
  braceThick: number;
  parts: ScenePart[];
  screwSets: SceneScrewSet[];
  steps: GuideStep[];
}
