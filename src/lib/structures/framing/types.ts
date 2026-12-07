// Shared types for the framing modules.

import type { Nominal } from "@/lib/structures/catalog";
import type { Member, MemberRole } from "@/lib/structures/members";
import type { OpeningType, WallId } from "@/lib/structures/spec";

export interface FramingIssue {
  level: "error" | "warning";
  /** Stable code the UI and tests key on: "rafter-span", "opening-overlap"… */
  code: string;
  message: string;
  /** What it's about: an opening id, a wall id, "roof" */
  ref?: string;
}

export interface FloorInfo {
  joist: Nominal;
  spacing: number;
  /** World axis the joists run along */
  joistsAlong: "x" | "z";
  joistLength: number;
  skidCount: number;
  /** Skid centers across the joists, inches from the floor's center */
  skidCenters: number[];
  /** Largest joist clear span between skids, inside to inside of bearings */
  clearSpan: number;
  /** Table limit for that joist at that spacing, or null when no table covers it */
  maxSpan: number | null;
  /** Height of the top of the subfloor above grade */
  floorTop: number;
}

/** A vertical member of a wall, in wall coordinates (s from the left end seen from outside) */
export interface WallVertical {
  id: string;
  role: MemberRole;
  s0: number;
  s1: number;
}

export interface OpeningFrame {
  id: string;
  type: OpeningType;
  /** Rough opening, wall coordinates; bottom/top above the top of the subfloor */
  ro: { s0: number; s1: number; bottom: number; top: number };
  header: { kind: "bearing" | "flat"; nominal: Nominal; length: number; top: number };
  /** Jack studs at each end */
  jacks: number;
  /** King (full-height) studs at each end */
  kings: number;
  /** King stud to king stud */
  extent: [number, number];
}

export interface WallFrame {
  id: WallId;
  bearing: boolean;
  /** Outside length of the wall line, inches */
  length: number;
  /** Where this wall's own framing starts and ends (gable walls fit between the eave walls) */
  framed: [number, number];
  height: number;
  studLength: number;
  studStock: string;
  /** Every vertical, left to right */
  verticals: WallVertical[];
  openings: OpeningFrame[];
}

export interface RafterCut {
  pitch: number;
  /** Slope angle: set the speed square to this for plumb and seat cuts */
  angleDeg: number;
  nominal: Nominal;
  /** Bottom edge, from the ridge plumb cut to the outside of the wall (the bottom edge meets the plate there) */
  lineLength: number;
  /** Horizontal seat cut: the wall thickness, or less to keep the notch within D/4 */
  seat: number;
  /** Plumb (vertical) height of the birdsmouth heel cut */
  heelCut: number;
  /** Rafter left above the notch, square to its edge */
  remainingDepth: number;
  remainingFraction: number;
  /** Plumb depth of the rafter (its cut end): the ridge must be at least this deep */
  plumbDepth: number;
  /** Horizontal eave overhang and its length along the bottom edge */
  overhang: number;
  tailLength: number;
  /** Board length the rafter is cut from (overall, along its edge) */
  boardLength: number;
  count: number;
}

export interface RoofInfo {
  pitch: number;
  rafter: Nominal;
  spacing: number;
  ridge: Nominal;
  /** Horizontal rafter span, inside face of the wall to the ridge face */
  rafterSpan: number;
  maxSpan: number | null;
  /** Top of the wall plates the rafters sit on */
  plateTop: number;
  /** Top of the ridge board */
  ridgeTop: number;
  rafterZ: number[];
  commonRafter: RafterCut;
  /** 16d (or 10d) common nails per rafter-tie heel joint, Table R802.5.2(1); null without a ground snow load or outside the table */
  heelNails: { common16d: number; common10d: number } | null;
  /** Collar tie pairs, or, where a tie can't sit in the attic's upper third, ridge straps (RIDGE_STRAP) at those pairs */
  collarTies: number;
  ridgeStraps: number;
}

export interface Framed {
  members: Member[];
  issues: FramingIssue[];
}
