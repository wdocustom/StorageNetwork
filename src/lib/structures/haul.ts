// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — hauling built coops
//
// How big a finished coop is on the road, whether a pallet jack gets under
// it, and how many fit on a trailer deck.
//
//   installed  the same with everything on: the ramp down, the legs on
//   envelope   every framing member and finished surface (siding, roof,
//              trim, the nest bank), less what comes off for the trip: the
//              pop-door ramp and the legs of a raised coop
//   pallet     a jack's forks go in from an end, between the two runners and
//              under the floor joists: the runners must be far enough apart
//              and tall enough for the forks lowered
//   load       coops in a grid on the deck, one layer, every one the same
//              way round; both ways round are tried. Width is the room
//              between the fenders, height the legal height less the deck.
//
// Vehicle and pallet-jack numbers are typical ones read from dealer and
// supplier listings, there to be replaced by the buyer's own measurements.
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

import type { FramingResult } from "@/lib/structures/framing";
import { add, cross, scale, type Vec3 } from "@/lib/structures/geometry";
import { memberVertices } from "@/lib/structures/members";
import type { Slab } from "@/lib/structures/render/surfaces";
import type { StructureSpec } from "@/lib/structures/spec";

export interface HaulVehicle {
  id: string;
  name: string;
  /** Usable deck length, inches */
  deckLength: number;
  /** Clear width for the load: between the fenders on a car hauler */
  deckWidth: number;
  /** Deck above the road */
  deckHeight: number;
  /** Legal height of the loaded vehicle above the road */
  maxHeight: number;
  source: string;
}

export const HAUL_VEHICLES: HaulVehicle[] = [
  {
    id: "car-hauler-7x18",
    name: "7×18 open car hauler",
    deckLength: 216,
    deckWidth: 82,
    deckHeight: 24,
    maxHeight: 162,
    source:
      "Typical 7×18 open car haulers from dealer listings (82–83\" between the fenders, deck about 20–24\" up; the low and high ends taken). 13 ft 6 in loaded height is the common state limit; check yours.",
  },
  {
    id: "car-hauler-7x20",
    name: "7×20 open car hauler",
    deckLength: 240,
    deckWidth: 82,
    deckHeight: 24,
    maxHeight: 162,
    source: "As the 7×18, with a 20 ft deck. Check your trailer.",
  },
];

/** A manual pallet jack's forks: overall width and lowered height (supplier listings: 27" wide, 2–3" lowered; the high end taken) */
export const PALLET_JACK = { forkWidth: 27, loweredHeight: 3, source: "Manual pallet jack listings (Zoro, Lavex): 27\" overall fork width, 2–3\" lowered fork height" };

/** Space left between coops for straps and handling, inches. A starting value; set your own. */
export const LOAD_GAP = 2;

export interface Envelope {
  /** Along X (the roof's slope direction), Z (the building's depth) and up from grade */
  x: number;
  z: number;
  height: number;
}

/** Corners of a slab's solid, in world space */
function slabVertices(s: Slab): Vec3[] {
  const n = cross(s.frame.u, s.frame.v);
  const out: Vec3[] = [];
  for (const [a, b] of s.outline) {
    const p = add(s.frame.origin, add(scale(s.frame.u, a), scale(s.frame.v, b)));
    out.push(add(p, scale(n, s.n0)), add(p, scale(n, s.n1)));
  }
  return out;
}

/** Pieces that come off for the trip */
const TRAVELS_LOOSE = new Set(["pop-ramp", "pop-ramp-cleat", "leg", "leg-brace"]);

/** The coop's size on the road: everything but the ramp and the legs, measured from the bottom of the runners */
export function travelEnvelope(framing: FramingResult, slabs: Slab[]): Envelope {
  return bounds(framing.members.filter((m) => !TRAVELS_LOOSE.has(m.role)), slabs);
}

/** Set up on site: everything, the ramp and legs included, measured from grade */
export function installedEnvelope(framing: FramingResult, slabs: Slab[]): Envelope {
  return bounds(framing.members, slabs);
}

function bounds(members: FramingResult["members"], slabs: Slab[]): Envelope {
  const pts = [...members.flatMap(memberVertices), ...slabs.flatMap(slabVertices)];
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], p[i]);
      max[i] = Math.max(max[i], p[i]);
    }
  }
  return { x: max[0] - min[0], z: max[2] - min[2], height: max[1] - min[1] };
}

export interface PalletCheck {
  ok: boolean;
  /** Clear space between the runners, and under the floor frame */
  gap: number;
  clearance: number;
  message: string | null;
}

/** Can a pallet jack lift it from an end, between the runners? */
export function palletCheck(spec: StructureSpec, framing: FramingResult): PalletCheck {
  const runners = framing.members.filter((m) => m.role === "skid");
  if (spec.foundation.type === "legs") return { ok: false, gap: 0, clearance: 0, message: "On legs: lift it with the legs off, or carry it." };
  const centers = framing.floor.skidCenters;
  // Runners lie flat: their width across the floor, their thickness the room under the joists
  const width = runners[0]?.width ?? 0;
  const clearance = runners[0]?.thickness ?? 0;
  const gap = centers.length >= 2 ? Math.max(...centers.slice(1).map((c, i) => c - centers[i] - width)) : 0;
  const problems: string[] = [];
  if (gap < PALLET_JACK.forkWidth) problems.push(`the widest space between runners is ${Math.round(gap * 10) / 10}", narrower than a jack's ${PALLET_JACK.forkWidth}" forks`);
  if (clearance < PALLET_JACK.loweredHeight) problems.push(`the runners are ${clearance}" tall, under a jack's ${PALLET_JACK.loweredHeight}" lowered forks`);
  return { ok: problems.length === 0, gap, clearance, message: problems.length ? `A pallet jack won't go under it: ${problems.join("; ")}.` : null };
}

export interface LoadPlan {
  /** Coops across the deck and along it */
  across: number;
  along: number;
  count: number;
  /** Which of the coop's horizontal sizes runs across the deck */
  acrossIs: "x" | "z";
  /** Each coop's footprint on the deck (across × along) and its height on the road */
  footprint: [number, number];
  roadHeight: number;
  tooTall: boolean;
}

/** The most coops in one layer on the deck, every one turned the same way */
export function loadPlan(env: Envelope, vehicle: HaulVehicle, gap = LOAD_GAP): LoadPlan {
  const roadHeight = vehicle.deckHeight + env.height;
  const tooTall = roadHeight > vehicle.maxHeight + 1e-6;
  const fit = (room: number, size: number) => (size > room + 1e-6 ? 0 : 1 + Math.floor((room - size) / (size + gap) + 1e-9));
  const plans = (["x", "z"] as const).map((acrossIs) => {
    const a = acrossIs === "x" ? env.x : env.z;
    const b = acrossIs === "x" ? env.z : env.x;
    const across = fit(vehicle.deckWidth, a);
    const along = fit(vehicle.deckLength, b);
    return { across, along, count: tooTall ? 0 : across * along, acrossIs, footprint: [a, b] as [number, number], roadHeight, tooTall };
  });
  return plans.sort((p, q) => q.count - p.count || q.across - p.across)[0];
}
