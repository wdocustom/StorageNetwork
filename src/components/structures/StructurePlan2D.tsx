"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the 2D plan
//
// The building seen from above, front at the bottom, drawn from the same
// spec and framing as the 3D view. Doors and windows can be dragged along
// the walls (and onto another wall), moved with the arrow keys, or placed by
// typing where their center goes. Tapping the overall dimensions types a new
// size. Wheel or pinch to zoom, drag the background to pan, Recenter to fit.
// ═══════════════════════════════════════════════════════════════════════════

import StructureWallCard from "@/components/structures/StructureWallCard";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { newGesture, type Designer } from "@/components/structures/useStructureDesigner";
import { formatFeetInches, parseLength } from "@/lib/builder/units";
import { OPENING_NAMES, nestRange, offsetRange, placeNests, setSize, sizeLimits, updateOpening, type DesignerOpeningType } from "@/lib/structures/designer/edits";
import { NEST_BANK_ID, nestBankWidth, nestCenter, nestsMovable } from "@/lib/structures/framing/coop";
import { RUN_GAP, type RunInfo } from "@/lib/structures/framing/run";
import { NEST_PLACEMENT, NEST_SIZE } from "@/lib/structures/rules/coop";
import { membersBounds, type Member, type MemberRole } from "@/lib/structures/members";
import { dimensionChain, nearestWall, planOpenings, planWalls, snapHalf, wallPoint, type P2, type PlanOpening, type PlanWall } from "@/lib/structures/render/plan";
import { bearingDirection } from "@/lib/structures/site";
import { WALL_IDS, type WallId } from "@/lib/structures/spec";

/** What the plan has selected: an opening's id, or the overall size */
export type PlanSelection = string | null;
export const PLAN_SIZE = "@size";
/** The selection for the coop's nest bank */
export const PLAN_NESTS = "@nests";
/** A wall's selection: "@wall:left" */
export const PLAN_WALL = "@wall:";
export const planWallOf = (s: PlanSelection): WallId | null => (s?.startsWith(PLAN_WALL) ? (s.slice(PLAN_WALL.length) as WallId) : null);

const WALL_NAMES: Record<WallId, string> = { front: "Front", back: "Back", left: "Left", right: "Right" };
const DOORS = new Set(["door-prehung", "door-double", "door-barn-sitebuilt", "rollup"]);
const STUD_ROLES = new Set<MemberRole>(["stud", "corner-stud", "king-stud", "jack-stud"]);
const FITTINGS: { label: string; roles: MemberRole[] }[] = [
  { label: "Nest boxes", roles: ["nest-panel", "nest-lid", "nest-lip", "nest-support"] },
  { label: "Roosts", roles: ["roost", "roost-cleat"] },
  { label: "Droppings board", roles: ["droppings-board", "droppings-cleat"] },
];

/**
 * Room left around the building, in screen pixels: for the cards over the
 * top and bottom of the view, and the dimensions outside the front and
 * right walls (and the north arrow beside the right).
 */
const PAD_WIDE = { left: 40, right: 128, top: 84, bottom: 172 };
/** Phones: the size card is hidden in the plan, and the cards are narrower */
const PAD_NARROW = { left: 20, right: 104, top: 68, bottom: 150 };
const ZOOM = { min: 0.5, max: 8 };

export const openingName = (type: string) => OPENING_NAMES[type as DesignerOpeningType] ?? type.replace(/-/g, " ");
/** What the plan writes beside a coop opening: short, to stay clear of the dimensions */
const SHORT_NAMES: Record<string, string> = { "pop-door": "Pop door", cleanout: "Clean-out", vent: "Vent", "egg-door": "Egg door" };

const pt = (p: P2) => `${p[0]},${p[1]}`;
const poly = (ps: P2[]) => ps.map(pt).join(" ");

interface Camera {
  cx: number;
  cy: number;
  /** Screen pixels per inch */
  s: number;
}

type Drag =
  | { kind: "opening"; id: string; gesture: string; grab: number; startX: number; startY: number; moved: boolean }
  | { kind: "pan"; startX: number; startY: number; cam: Camera; moved: boolean }
  | { kind: "pinch"; dist: number; mid: [number, number]; cam: Camera };

export default function StructurePlan2D({
  d,
  selection,
  onSelect,
  showDims,
  showStuds,
}: {
  d: Designer;
  selection: PlanSelection;
  onSelect: (s: PlanSelection) => void;
  showDims: boolean;
  showStuds: boolean;
}) {
  const { spec, framing } = d;
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSizePx] = useState<{ w: number; h: number } | null>(null);
  const [cam, setCam] = useState<Camera | null>(null);
  const pointers = useRef(new Map<number, [number, number]>());
  const drag = useRef<Drag | null>(null);
  const fitScale = useRef(1);

  // ── Size and fit ──────────────────────────────────────────────────────
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSizePx({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSizePx({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const fitKey = (() => {
    const W = spec.width / 2;
    const D = spec.depth / 2;
    const n = spec.kind === "coop" ? spec.coop?.nests : undefined;
    const box = [-W, W, -D, D];
    if (n && n.count > 0 && n.access === "exterior-lid") {
      // Out past the wall by about a nest's depth
      const out = NEST_SIZE[spec.coop!.birdSize].value.depth;
      if (n.side === "left") box[0] -= out;
      else if (n.side === "right") box[1] += out;
      else if (n.side === "back") box[2] -= out;
      else box[3] += out;
    }
    // The run, beside the coop
    const run = spec.kind === "coop" ? spec.coop?.run : undefined;
    if (run) {
      const out = RUN_GAP + run.length;
      if (run.side === "left") box[0] -= out;
      else if (run.side === "right") box[1] += out;
      else if (run.side === "back") box[2] -= out;
      else box[3] += out;
    }
    return box.join(",");
  })();
  const fitBox = useMemo(() => fitKey.split(",").map(Number), [fitKey]);

  const fit = useCallback(() => {
    if (!size || size.w === 0) return;
    const PAD = size.w < 640 ? PAD_NARROW : PAD_WIDE;
    const availW = Math.max(80, size.w - PAD.left - PAD.right);
    const availH = Math.max(80, size.h - PAD.top - PAD.bottom);
    // The building, and nests hung outside it
    const [x0, x1, z0, z1] = fitBox;
    const s = Math.min(availW / (x1 - x0), availH / (z1 - z0));
    fitScale.current = s;
    // Center it in the room left between the pads
    const midX = (PAD.left + size.w - PAD.right) / 2;
    const midY = (PAD.top + size.h - PAD.bottom) / 2;
    setCam({ cx: (x0 + x1) / 2 + (size.w / 2 - midX) / s, cy: (z0 + z1) / 2 + (size.h / 2 - midY) / s, s });
  }, [size, fitBox]);

  useEffect(fit, [fit, d.frameRequest]);

  // ── Geometry ──────────────────────────────────────────────────────────
  const walls = useMemo(() => planWalls(spec), [spec]);
  const openings = useMemo(() => planOpenings(spec, framing), [spec, framing]);
  const thickness = spec.walls.stud === "2x6" ? 5.5 : 3.5;
  const studs = useMemo(() => (showStuds ? framing.members.filter((m) => m.assembly.startsWith("wall:") && STUD_ROLES.has(m.role)) : []), [framing, showStuds]);
  const fittings = useMemo(() => {
    const coop = framing.members.filter((m) => m.assembly === "coop");
    return FITTINGS.map((f) => {
      const members = coop.filter((m) => f.roles.includes(m.role));
      return { label: f.label, members, bounds: membersBounds(members) };
    }).filter((f) => f.bounds);
  }, [framing]);
  const loft = useMemo(() => membersBounds(framing.members.filter((m) => m.assembly === "loft")), [framing]);
  // The nest bank: where it is, whether it can be moved, and the gap it leaves in the wall when it hangs outside
  const nest = useMemo(() => {
    const n = spec.kind === "coop" ? spec.coop?.nests : undefined;
    if (!n || n.count === 0) return null;
    const ro = framing.walls.find((w) => w.id === n.side)?.openings.find((o) => o.id === NEST_BANK_ID)?.ro ?? null;
    // Where the bank goes, from the spec: drawn in red when the framing turned it down (it clashes), so it can be moved back
    const w = planWalls(spec).find((x) => x.id === n.side)!;
    const center = nestCenter(spec);
    const half = nestBankWidth(spec.coop!) / 2;
    const depth = NEST_SIZE[spec.coop!.birdSize].value.depth;
    const t = spec.walls.stud === "2x6" ? 5.5 : 3.5;
    const [o0, o1] = n.access === "exterior-lid" ? [depth - t, 0] : [-t, -t - depth];
    const corners = [wallPoint(w, center - half, o0), wallPoint(w, center + half, o0), wallPoint(w, center + half, o1), wallPoint(w, center - half, o1)];
    const xs = corners.map((c) => c[0]);
    const zs = corners.map((c) => c[1]);
    const where = { min: [Math.min(...xs), 0, Math.min(...zs)], max: [Math.max(...xs), 0, Math.max(...zs)] } as { min: [number, number, number]; max: [number, number, number] };
    const framed = framing.members.some((m) => m.assembly === "coop" && m.role.startsWith("nest"));
    return { wall: n.side, offset: center, movable: nestsMovable(spec), count: n.count, ro, where, framed };
  }, [spec, framing]);
  const ramp = useMemo(() => membersBounds(framing.members.filter((m) => m.assembly === "ramp")), [framing]);

  // ── Screen ↔ plan ─────────────────────────────────────────────────────
  const toPlan = useCallback(
    (clientX: number, clientY: number): P2 => {
      const r = svg.current!.getBoundingClientRect();
      const c = cam!;
      return [c.cx + (clientX - r.left - r.width / 2) / c.s, c.cy + (clientY - r.top - r.height / 2) / c.s];
    },
    [cam],
  );

  const zoomAt = useCallback((c: Camera, factor: number, clientX: number, clientY: number): Camera => {
    const r = svg.current!.getBoundingClientRect();
    const s = Math.min(fitScale.current * ZOOM.max, Math.max(fitScale.current * ZOOM.min, c.s * factor));
    const px = clientX - r.left - r.width / 2;
    const py = clientY - r.top - r.height / 2;
    // Keep the point under the pointer where it is
    return { s, cx: c.cx + px / c.s - px / s, cy: c.cy + py / c.s - py / s };
  }, []);

  // Wheel zoom: a native listener, so the page doesn't scroll
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setCam((c) => (c ? zoomAt(c, Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY) : c));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt, cam !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Moving openings ───────────────────────────────────────────────────
  const moveOpening = useCallback(
    (id: string, wall: WallId, offset: number, gesture: string) => {
      d.change((cur) => {
        if (id === PLAN_NESTS) {
          const n = cur.coop?.nests;
          if (!n || !nestsMovable(cur)) return cur;
          const next = placeNests(cur, { side: wall, offset: snapHalf(offset) });
          return next.coop!.nests.side === n.side && next.coop!.nests.offset === n.offset ? cur : next;
        }
        const o = cur.openings.find((x) => x.id === id);
        if (!o) return cur;
        const [lo, hi] = offsetRange(cur, { ...o, wall });
        const clamped = Math.min(hi, Math.max(lo, snapHalf(offset)));
        if (o.wall === wall && o.offset === clamped) return cur;
        return updateOpening(cur, id, { wall, offset: clamped });
      }, gesture);
    },
    [d],
  );

  const onOpeningDown = (e: ReactPointerEvent, o: PlanOpening) => {
    if (e.button !== 0 || !cam) return;
    e.stopPropagation();
    svg.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
    const at = nearestWall(spec, toPlan(e.clientX, e.clientY));
    drag.current = { kind: "opening", id: o.id, gesture: newGesture(), grab: at.wall === o.wall ? o.offset - at.s : 0, startX: e.clientX, startY: e.clientY, moved: false };
    onSelect(o.id);
  };

  const onNestDown = (e: ReactPointerEvent) => {
    if (e.button !== 0 || !cam || !nest) return;
    e.stopPropagation();
    onSelect(PLAN_NESTS);
    // Nests on a small coop stay put: a tap selects them, nothing more
    if (!nest.movable) return;
    svg.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
    const at = nearestWall(spec, toPlan(e.clientX, e.clientY));
    drag.current = { kind: "opening", id: PLAN_NESTS, gesture: newGesture(), grab: at.wall === nest.wall ? nest.offset - at.s : 0, startX: e.clientX, startY: e.clientY, moved: false };
  };

  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!cam) return;
    svg.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
    const ps = [...pointers.current.values()];
    if (ps.length >= 2) {
      const [a, b] = ps;
      drag.current = { kind: "pinch", dist: Math.hypot(a[0] - b[0], a[1] - b[1]), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], cam };
    } else {
      drag.current = { kind: "pan", startX: e.clientX, startY: e.clientY, cam, moved: false };
    }
  };

  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
    const g = drag.current;
    if (!g || !cam) return;
    if (g.kind === "opening") {
      if (!g.moved && Math.hypot(e.clientX - g.startX, e.clientY - g.startY) < 4) return;
      g.moved = true;
      const at = nearestWall(spec, toPlan(e.clientX, e.clientY));
      moveOpening(g.id, at.wall, at.s + g.grab, g.gesture);
    } else if (g.kind === "pan") {
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      if (!g.moved && Math.hypot(dx, dy) < 4) return;
      g.moved = true;
      setCam({ ...g.cam, cx: g.cam.cx - dx / g.cam.s, cy: g.cam.cy - dy / g.cam.s });
    } else if (g.kind === "pinch") {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b) return;
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const zoomed = zoomAt(g.cam, dist / g.dist, g.mid[0], g.mid[1]);
      setCam({ ...zoomed, cx: zoomed.cx - (mid[0] - g.mid[0]) / zoomed.s, cy: zoomed.cy - (mid[1] - g.mid[1]) / zoomed.s });
    }
  };

  const onUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    const g = drag.current;
    // A tap on a wall picks it; on the background, clears the selection
    if (g?.kind === "pan" && !g.moved && pointers.current.size === 0) {
      const at = cam ? nearestWall(spec, toPlan(e.clientX, e.clientY)) : null;
      onSelect(at && cam && at.distance <= thickness + 14 / cam.s ? `${PLAN_WALL}${at.wall}` : null);
    }
    if (pointers.current.size === 0) drag.current = null;
    else if (g?.kind === "pinch" && cam) {
      // One finger left down: carry on panning from here
      const [p] = [...pointers.current.values()];
      drag.current = { kind: "pan", startX: p[0], startY: p[1], cam, moved: true };
    }
  };

  const onOpeningKey = (e: ReactKeyboardEvent, o: Pick<PlanOpening, "id" | "wall" | "offset">, movable = true) => {
    const dirs: Record<string, P2> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(o.id);
      return;
    }
    const v = dirs[e.key];
    if (!v || !movable) return;
    const w = walls.find((x) => x.id === o.wall)!;
    const along = v[0] * w.along[0] + v[1] * w.along[1];
    if (along === 0) return;
    e.preventDefault();
    moveOpening(o.id, o.wall, o.offset + along * (e.shiftKey ? 12 : 1), newGesture());
  };

  if (!size || !cam) return <div ref={box} className="absolute inset-0 bg-[#f7f4ee]" />;

  const px = (n: number) => n / cam.s;
  const viewBox = [cam.cx - size.w / 2 / cam.s, cam.cy - size.h / 2 / cam.s, size.w / cam.s, size.h / cam.s].join(" ");
  const font = px(12);
  const W = spec.width;
  const D = spec.depth;
  const wallOf = (id: WallId) => walls.find((w) => w.id === id)!;
  const facing = spec.site.facing;
  const nestBounds = fittings.find((f) => f.label === "Nest boxes")?.bounds ?? nest?.where ?? null;

  return (
    <div ref={box} className="absolute inset-0 bg-[#f7f4ee]">
      <svg
        ref={svg}
        role="application"
        aria-label={`Plan of the ${spec.kind === "coop" ? "coop" : "shed"} from above, front wall at the bottom`}
        viewBox={viewBox}
        className="h-full w-full touch-none select-none"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {/* The run: its outline, posts and door */}
        {framing.run && <RunPlan run={framing.run} posts={framing.members.filter((m) => m.role === "run-post")} w={wallOf(framing.run.side)} font={font} />}

        {/* Floor */}
        <rect x={-W / 2} y={-D / 2} width={W} height={D} fill="#fffdf8" />

        {/* Loft and ramp */}
        {loft && <Footprint b={loft} label="Loft above" font={font} dashed />}
        {ramp && <Footprint b={ramp} label="Ramp" font={font} />}

        {/* Coop fittings; the nest bank can be tapped, and moved on a coop large enough */}
        {fittings.map((f) => {
          const isNest = f.label === "Nest boxes" && nest;
          const b = f.bounds!;
          const sel = isNest && selection === PLAN_NESTS;
          const body = (
            <>
              {f.members.map((m) => (
                <MemberRect key={m.id} m={m} className={sel ? "fill-blue-200/80 stroke-blue-700" : "fill-amber-200/70 stroke-amber-700"} />
              ))}
              <Label at={[(b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2]} font={font} text={isNest ? `${nest.count} nest${nest.count === 1 ? "" : "s"}` : f.label} />
            </>
          );
          return (
            <g key={f.label} pointerEvents="none">
              {body}
            </g>
          );
        })}

        {/* Walls, open at each rough opening */}
        {walls.map((w) => {
          const on: { s0: number; s1: number }[] = openings.filter((o) => o.wall === w.id && !o.unframed);
          if (nest?.ro && nest.wall === w.id) on.push(nest.ro);
          on.sort((a, b) => a.s0 - b.s0);
          const runs: [number, number][] = [];
          let at = 0;
          for (const o of on) {
            if (o.s0 > at) runs.push([at, o.s0]);
            at = Math.max(at, o.s1);
          }
          if (at < w.length) runs.push([at, w.length]);
          return runs.map(([a, b]) => (
            <polygon key={`${w.id}${a}`} points={poly([wallPoint(w, a), wallPoint(w, b), wallPoint(w, b, -thickness), wallPoint(w, a, -thickness)])} className={selection === `${PLAN_WALL}${w.id}` ? "fill-blue-600 stroke-blue-800" : showStuds ? "fill-stone-300/60 stroke-stone-700" : "fill-stone-700 stroke-stone-800"} strokeWidth={1} vectorEffect="non-scaling-stroke" pointerEvents="none" />
          ));
        })}
        {studs.map((m) => (
          <MemberRect key={m.id} m={m} className="fill-[#d6b27c] stroke-stone-700" />
        ))}

        {/* Dimensions: each wall's chain to the opening centers, then overall */}
        {showDims &&
          walls.map((w) => {
            const on = openings.filter((o) => o.wall === w.id);
            // The nests' center joins the chain where they can be placed
            const marks = nest?.movable && nest.wall === w.id ? [...on, { ...on[0], id: PLAN_NESTS, offset: nest.offset }] : on;
            if (marks.length === 0) return null;
            const nameOf = (id: string) => (id === PLAN_NESTS ? "Nest boxes" : openingName(on.find((o) => o.id === id)!.type));
            return dimensionChain(w.length, marks).map((seg, i) => (
              <Dimension
                key={`${w.id}-${i}`}
                a={wallPoint(w, seg.s0, px(26))}
                b={wallPoint(w, seg.s1, px(26))}
                ext={[wallPoint(w, seg.s0, 0), wallPoint(w, seg.s1, 0)]}
                text={formatFeetInches(seg.s1 - seg.s0)}
                font={font}
                active={seg.to !== null && selection === seg.to}
                onClick={seg.to ? () => onSelect(seg.to) : undefined}
                label={seg.to ? `${nameOf(seg.to)}: ${formatFeetInches(seg.s1 - seg.s0)} to the center. Type a new position.` : undefined}
              />
            ));
          })}
        {(["front", "right"] as const).map((id) => {
          const w = wallOf(id);
          const out = px(showDims && (openings.some((o) => o.wall === id) || (nest?.movable && nest.wall === id)) ? 58 : 30);
          return (
            <Dimension
              key={`overall-${id}`}
              a={wallPoint(w, 0, out)}
              b={wallPoint(w, w.length, out)}
              ext={[wallPoint(w, 0, 0), wallPoint(w, w.length, 0)]}
              text={formatFeetInches(w.length)}
              font={font * 1.1}
              strong
              active={selection === PLAN_SIZE}
              onClick={() => onSelect(PLAN_SIZE)}
              label={`${id === "front" ? "Width" : "Depth"} ${formatFeetInches(w.length)}. Type a new size.`}
            />
          );
        })}

        {/* Doors, windows and coop openings: over the dimensions, so they're the ones grabbed */}
        {openings.map((o) => (
          <OpeningMark
            key={o.id}
            o={o}
            w={wallOf(o.wall)}
            t={thickness}
            font={font}
            px={px}
            selected={selection === o.id}
            onPointerDown={(e) => onOpeningDown(e, o)}
            onKeyDown={(e) => onOpeningKey(e, o)}
          />
        ))}

        {/* Nests the framing turned down: where they were put, in red */}
        {nest && !nest.framed && (
          <g pointerEvents="none">
            <rect x={nest.where.min[0]} y={nest.where.min[2]} width={nest.where.max[0] - nest.where.min[0]} height={nest.where.max[2] - nest.where.min[2]} className="fill-red-50 stroke-red-600" strokeWidth={1.5} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
            <Label at={[(nest.where.min[0] + nest.where.max[0]) / 2, (nest.where.min[2] + nest.where.max[2]) / 2]} font={font} text={`${nest.count} nests: no room`} />
          </g>
        )}

        {/* The nest bank's control: over the dimensions, so it's what's grabbed */}
        {nestBounds && nest && (
          <g
            role="button"
            tabIndex={0}
            aria-label={`${nest.count} nest boxes on the ${nest.wall} wall${nest.movable ? `, center ${formatFeetInches(nest.offset)} from the left corner. Arrow keys move them.` : ", centered on the wall."}`}
            aria-pressed={selection === PLAN_NESTS}
            className={`${nest.movable ? "cursor-grab" : "cursor-pointer"} outline-none focus-visible:[&>rect]:stroke-blue-600`}
            onPointerDown={onNestDown}
            onKeyDown={(e) => onOpeningKey(e, { id: PLAN_NESTS, wall: nest.wall, offset: nest.offset }, nest.movable)}
          >
            <rect x={nestBounds.min[0] - px(6)} y={nestBounds.min[2] - px(6)} width={nestBounds.max[0] - nestBounds.min[0] + px(12)} height={nestBounds.max[2] - nestBounds.min[2] + px(12)} rx={px(4)} fill="transparent" stroke="transparent" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          </g>
        )}

        {/* The front, named: which way the plan is turned */}
        {(() => {
          const p = wallPoint(wallOf("front"), W / 2, -thickness - px(12));
          return (
            <text x={p[0]} y={p[1]} fontSize={font * 0.9} textAnchor="middle" dominantBaseline="middle" className="fill-stone-400 font-semibold uppercase" pointerEvents="none">
              Front
            </text>
          );
        })()}

        {/* North */}
        {facing && <NorthArrow at={[W / 2 + px(96), -D / 2 + px(10)]} dir={bearingDirection(facing, 0)} r={px(20)} font={font} />}
      </svg>
    </div>
  );
}

// ── Pieces ──────────────────────────────────────────────────────────────

function MemberRect({ m, className }: { m: Member; className: string }) {
  const b = membersBounds([m])!;
  return <rect x={b.min[0]} y={b.min[2]} width={b.max[0] - b.min[0]} height={b.max[2] - b.min[2]} className={className} strokeWidth={0.75} vectorEffect="non-scaling-stroke" pointerEvents="none" />;
}

function RunPlan({ run, posts, w, font }: { run: RunInfo; posts: Member[]; w: PlanWall; font: number }) {
  const [n0, n1] = run.n;
  const L = run.width;
  const corners = [wallPoint(w, 0, n0), wallPoint(w, L, n0), wallPoint(w, L, n1), wallPoint(w, 0, n1)];
  const ft = (n: number) => Math.round((n / 12) * 10) / 10;
  const mid = wallPoint(w, L / 2, (n0 + n1) / 2);
  return (
    <g pointerEvents="none">
      <polygon points={corners.map((p) => p.join(",")).join(" ")} className="fill-emerald-100/50 stroke-stone-500" strokeWidth={1.5} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />
      {posts.map((m) => {
        const b = membersBounds([m])!;
        return <rect key={m.id} x={b.min[0]} y={b.min[2]} width={b.max[0] - b.min[0]} height={b.max[2] - b.min[2]} className="fill-stone-600" />;
      })}
      {run.door && (
        <line
          x1={wallPoint(w, run.door.s0, n1)[0]}
          y1={wallPoint(w, run.door.s0, n1)[1]}
          x2={wallPoint(w, run.door.s1, n1)[0]}
          y2={wallPoint(w, run.door.s1, n1)[1]}
          className="stroke-amber-600"
          strokeWidth={4}
          vectorEffect="non-scaling-stroke"
        />
      )}
      <Label at={mid} font={font} text={`Run ${ft(run.width)} × ${ft(run.length)} ft`} />
      <Label at={[mid[0], mid[1] + font * 1.3]} font={font * 0.85} text={`${Math.round(run.area)} sq ft`} />
    </g>
  );
}

function Footprint({ b, label, font, dashed }: { b: NonNullable<ReturnType<typeof membersBounds>>; label: string; font: number; dashed?: boolean }) {
  return (
    <g pointerEvents="none">
      <rect x={b.min[0]} y={b.min[2]} width={b.max[0] - b.min[0]} height={b.max[2] - b.min[2]} className="fill-stone-200/50 stroke-stone-500" strokeWidth={1} strokeDasharray={dashed ? "6 4" : undefined} vectorEffect="non-scaling-stroke" />
      <Label at={[(b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2]} font={font} text={label} />
    </g>
  );
}

function Label({ at, font, text }: { at: P2; font: number; text: string }) {
  return (
    <text x={at[0]} y={at[1]} fontSize={font} textAnchor="middle" dominantBaseline="middle" className="fill-stone-600 font-medium" paintOrder="stroke" stroke="#fffdf8" strokeWidth={font / 3}>
      {text}
    </text>
  );
}

function OpeningMark({
  o,
  w,
  t,
  font,
  px,
  selected,
  onPointerDown,
  onKeyDown,
}: {
  o: PlanOpening;
  w: PlanWall;
  t: number;
  font: number;
  px: (n: number) => number;
  selected: boolean;
  onPointerDown: (e: ReactPointerEvent) => void;
  onKeyDown: (e: ReactKeyboardEvent) => void;
}) {
  const ink = selected ? "stroke-blue-700" : o.unframed ? "stroke-red-600" : "stroke-stone-800";
  const width = o.s1 - o.s0;
  const gap = poly([wallPoint(w, o.s0), wallPoint(w, o.s1), wallPoint(w, o.s1, -t), wallPoint(w, o.s0, -t)]);
  const name = openingName(o.type);
  let mark: ReactNode;
  const pair = o.type === "door-double" || o.type === "door-barn-sitebuilt";

  if (DOORS.has(o.type)) {
    // Leaves drawn open 90°, with the arc each one sweeps
    const out = o.swing === "in" ? -1 : 1;
    const face = o.swing === "in" ? -t : 0;
    const leaves: { hinge: number; to: number }[] = pair ? [{ hinge: o.s0, to: o.s0 + width / 2 }, { hinge: o.s1, to: o.s1 - width / 2 }] : [{ hinge: o.s0, to: o.s1 }];
    mark = (
      <>
        <polygon points={gap} className={selected ? "fill-blue-100" : "fill-white"} />
        {leaves.map((l, i) => {
          const len = Math.abs(l.to - l.hinge);
          const h = wallPoint(w, l.hinge, face);
          const tip = wallPoint(w, l.hinge, face + out * len);
          const end = wallPoint(w, l.to, face);
          const cross = (tip[0] - h[0]) * (end[1] - h[1]) - (tip[1] - h[1]) * (end[0] - h[0]);
          return (
            <g key={i}>
              <line x1={h[0]} y1={h[1]} x2={tip[0]} y2={tip[1]} className={ink} strokeWidth={2} vectorEffect="non-scaling-stroke" />
              <path d={`M${pt(tip)} A${len} ${len} 0 0 ${cross > 0 ? 1 : 0} ${pt(end)}`} className={ink} fill="none" strokeWidth={1} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
            </g>
          );
        })}
      </>
    );
  } else if (o.type === "window") {
    const mid = [wallPoint(w, o.s0, -t / 2), wallPoint(w, o.s1, -t / 2)];
    mark = (
      <>
        <polygon points={gap} className={`${selected ? "fill-blue-100" : "fill-sky-50"} ${ink}`} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <line x1={mid[0][0]} y1={mid[0][1]} x2={mid[1][0]} y2={mid[1][1]} className={ink} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </>
    );
  } else {
    // Coop openings and others: the gap, hatched, with a short name inside
    const at = wallPoint(w, (o.s0 + o.s1) / 2, -t - px(10));
    mark = (
      <>
        <polygon points={gap} className={`${selected ? "fill-blue-100" : "fill-amber-50"} ${ink}`} strokeWidth={1} strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />
        <text x={at[0]} y={at[1]} fontSize={font * 0.85} textAnchor="middle" dominantBaseline="middle" className="fill-stone-600" pointerEvents="none">
          {SHORT_NAMES[o.type] ?? name}
        </text>
      </>
    );
  }

  // A generous hit area: the gap plus a band each side of the wall, and a door's whole swing
  const swing = DOORS.has(o.type) ? (pair ? width / 2 : width) : 0;
  // Outside, stop short of the overall dimension so it can still be tapped
  const outside = Math.max(px(14), Math.min(px(44), o.swing === "in" ? 0 : swing));
  const inside = t + Math.max(px(14), o.swing === "in" ? swing : 0);
  const hit = poly([wallPoint(w, o.s0, outside), wallPoint(w, o.s1, outside), wallPoint(w, o.s1, -inside), wallPoint(w, o.s0, -inside)]);
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={`${name} on the ${w.id} wall, center ${formatFeetInches(o.offset)} from the left corner${o.unframed ? ", doesn't fit here" : ""}. Arrow keys move it.`}
      aria-pressed={selected}
      className="cursor-grab outline-none focus-visible:[&>polygon:last-child]:stroke-blue-600"
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    >
      {mark}
      <polygon points={hit} fill="transparent" stroke="transparent" strokeWidth={3} vectorEffect="non-scaling-stroke" />
    </g>
  );
}

function Dimension({
  a,
  b,
  ext,
  text,
  font,
  strong,
  active,
  onClick,
  label,
}: {
  a: P2;
  b: P2;
  ext: [P2, P2];
  text: string;
  font: number;
  strong?: boolean;
  active?: boolean;
  onClick?: () => void;
  label?: string;
}) {
  let angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  // Read from below or from the right, as drawings do
  if (angle > 89.5 || angle < -90.5) angle += 180;
  const mid: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const tick = font * 0.45;
  const color = active ? "stroke-blue-700" : "stroke-stone-500";
  const textW = font * 0.62 * text.length + font;
  const fits = len > textW;
  return (
    <g
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={label}
      className={onClick ? "cursor-pointer outline-none focus-visible:[&_rect]:stroke-blue-600" : undefined}
      onPointerDown={onClick ? (e) => e.stopPropagation() : undefined}
      onClick={onClick}
      onKeyDown={onClick ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onClick()) : undefined}
    >
      {ext.map((p, i) => {
        const q = i === 0 ? a : b;
        return <line key={i} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} className="stroke-stone-300" strokeWidth={1} vectorEffect="non-scaling-stroke" />;
      })}
      <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className={color} strokeWidth={strong ? 1.25 : 1} vectorEffect="non-scaling-stroke" />
      {[a, b].map((p, i) => (
        <line key={i} x1={p[0] - tick} y1={p[1] + tick} x2={p[0] + tick} y2={p[1] - tick} className={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      ))}
      <g transform={`translate(${pt(mid)}) rotate(${angle})`}>
        <rect x={-textW / 2} y={fits ? -font * 0.75 : -font * 2.1} width={textW} height={font * 1.5} rx={font * 0.35} className={active ? "fill-blue-700" : "fill-[#f7f4ee]"} stroke={onClick ? "transparent" : "none"} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <text y={fits ? 0 : -font * 1.35} fontSize={font} textAnchor="middle" dominantBaseline="central" className={`${active ? "fill-white" : strong ? "fill-stone-900" : "fill-stone-700"} ${strong ? "font-bold" : "font-medium"} tabular-nums ${onClick ? "underline decoration-dotted underline-offset-2" : ""}`}>
          {text}
        </text>
      </g>
    </g>
  );
}

function NorthArrow({ at, dir, r, font }: { at: P2; dir: [number, number]; r: number; font: number }) {
  const tip: P2 = [at[0] + dir[0] * r, at[1] + dir[1] * r];
  const tail: P2 = [at[0] - dir[0] * r * 0.6, at[1] - dir[1] * r * 0.6];
  const side: P2 = [-dir[1] * r * 0.35, dir[0] * r * 0.35];
  const n: P2 = [at[0] + dir[0] * (r + font), at[1] + dir[1] * (r + font)];
  return (
    <g pointerEvents="none" aria-hidden>
      <circle cx={at[0]} cy={at[1]} r={r * 1.05} className="fill-white/80 stroke-stone-300" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      <polygon points={poly([tip, [tail[0] + side[0], tail[1] + side[1]], at, [tail[0] - side[0], tail[1] - side[1]]])} className="fill-stone-800" />
      <text x={n[0]} y={n[1]} fontSize={font} textAnchor="middle" dominantBaseline="central" className="fill-stone-800 font-bold">
        N
      </text>
    </g>
  );
}

// ── The editor beside the plan ──────────────────────────────────────────

/** A typed length: kept as typed until Enter or leaving the field */
function LengthField({ label, value, onCommit, hint }: { label: string; value: number; onCommit: (v: number) => void; hint?: string }) {
  const [text, setText] = useState(formatFeetInches(value));
  const [bad, setBad] = useState(false);
  const id = useId();
  useEffect(() => {
    setText(formatFeetInches(value));
    setBad(false);
  }, [value]);
  const commit = () => {
    const v = parseLength(text);
    if (v === null || v < 0) return setBad(true);
    setBad(false);
    onCommit(v);
    setText(formatFeetInches(value));
  };
  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-medium text-stone-700">
        {label}
      </label>
      <input
        id={id}
        value={text}
        inputMode="text"
        autoComplete="off"
        aria-invalid={bad}
        aria-describedby={bad || hint ? `${id}-hint` : undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        className="mt-1 block h-11 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-base tabular-nums aria-[invalid=true]:border-red-600"
      />
      {(bad || hint) && (
        <span id={`${id}-hint`} className={`mt-0.5 block text-[12px] ${bad ? "text-red-700" : "text-stone-500"}`}>
          {bad ? `Type a length, like 4' 6" or 54` : hint}
        </span>
      )}
    </div>
  );
}

export function PlanEditor({
  d,
  selection,
  onSelect,
  showDims,
  setShowDims,
  showStuds,
  setShowStuds,
}: {
  d: Designer;
  selection: PlanSelection;
  onSelect: (s: PlanSelection) => void;
  showDims: boolean;
  setShowDims: (v: boolean) => void;
  showStuds: boolean;
  setShowStuds: (v: boolean) => void;
}) {
  const { spec } = d;
  const uid = useId();
  const opening = selection && selection !== PLAN_SIZE ? spec.openings.find((o) => o.id === selection) : undefined;
  const card = "rounded-xl bg-white/95 p-2.5 text-sm shadow-lg sm:p-3";
  const close = (
    <button type="button" onClick={() => onSelect(null)} aria-label="Done" className="-m-1.5 flex h-10 w-10 flex-none items-center justify-center rounded-lg hover:bg-stone-100">
      <X className="h-4 w-4" />
    </button>
  );

  const wallSel = planWallOf(selection);
  if (wallSel) return <StructureWallCard d={d} wall={wallSel} onClose={() => onSelect(null)} className="w-full sm:w-[min(100%,24rem)]" />;

  if (selection === PLAN_SIZE) {
    const lim = sizeLimits(spec);
    return (
      <div className={`${card} w-full sm:w-[min(100%,22rem)]`}>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <b>Size, outside of framing</b>
          {close}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <LengthField label="Width" value={spec.width} hint={`${formatFeetInches(lim.width.min)} to ${formatFeetInches(lim.width.max)}`} onCommit={(v) => d.change((s) => setSize(s, { width: Math.round(v) }))} />
          <LengthField label="Depth" value={spec.depth} hint={`${formatFeetInches(lim.depth.min)} to ${formatFeetInches(lim.depth.max)}`} onCommit={(v) => d.change((s) => setSize(s, { depth: Math.round(v) }))} />
        </div>
      </div>
    );
  }

  const nests = spec.kind === "coop" ? spec.coop?.nests : undefined;
  if (selection === PLAN_NESTS && nests && nests.count > 0) {
    const movable = nestsMovable(spec);
    const center = nestCenter(spec);
    const [lo, hi] = nestRange(spec);
    const ft = NEST_PLACEMENT.value.minFootprint / 12;
    return (
      <div className={`${card} w-full sm:w-[min(100%,34rem)]`}>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <p className="min-w-0 truncate">
            <b>
              {nests.count} nest box{nests.count === 1 ? "" : "es"}
            </b>
            <span className="text-stone-500"> · eggs from {nests.access === "exterior-lid" ? "a lid outside" : "inside"}</span>
          </p>
          {close}
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <label className="block w-[5.5rem] text-[13px] font-medium text-stone-700 sm:w-28">
            Wall
            <select value={nests.side} onChange={(e) => d.change((s) => placeNests(s, { side: e.target.value as WallId }))} className="mt-1 block h-11 w-full rounded-lg border border-stone-300 bg-white px-2 text-base">
              {WALL_IDS.map((w) => (
                <option key={w} value={w}>
                  {WALL_NAMES[w]}
                </option>
              ))}
            </select>
          </label>
          {movable && (
            <>
              <div className="w-28 sm:w-36">
                <LengthField label="Center from left" value={center} hint={`${formatFeetInches(lo)} to ${formatFeetInches(hi)}`} onCommit={(v) => d.change((s) => placeNests(s, { offset: snapHalf(v) }))} />
              </div>
              <div className="text-[13px] font-medium text-stone-700">
                <span aria-hidden className="block">&nbsp;</span>
                <button type="button" disabled={nests.offset === undefined} onClick={() => d.change((s) => placeNests(s, { offset: null }))} className="mt-1 h-11 rounded-lg border border-stone-300 bg-white px-3 text-[13px] font-medium disabled:opacity-40">
                  Center them
                </button>
              </div>
            </>
          )}
        </div>
        <p className="mt-1 text-[12px] text-stone-500">
          {movable
            ? `Drag them along a wall, or onto another. Left as seen from outside the ${nests.side} wall.`
            : `On a coop under ${ft} × ${ft} ft the nests stay centered on their wall: a tight bank, with the wall framed the same either side. From ${ft} × ${ft} they can go anywhere along a wall.`}
        </p>
      </div>
    );
  }

  if (opening) {
    const [lo, hi] = offsetRange(spec, opening);
    const length = opening.wall === "front" || opening.wall === "back" ? spec.width : spec.depth;
    const isDoor = DOORS.has(opening.type) && opening.type !== "door-barn-sitebuilt";
    return (
      <div className={`${card} w-full sm:w-[min(100%,34rem)]`}>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <p className="min-w-0 truncate">
            <b>{openingName(opening.type)}</b>
            <span className="text-stone-500 max-sm:hidden"> · {formatFeetInches(length - opening.offset)} from the right corner</span>
          </p>
          {close}
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <label className="block w-[5.5rem] text-[13px] font-medium text-stone-700 sm:w-28">
            Wall
            <select
              value={opening.wall}
              onChange={(e) => d.change((s) => updateOpening(s, opening.id, { wall: e.target.value as WallId }))}
              className="mt-1 block h-11 w-full rounded-lg border border-stone-300 bg-white px-2 text-base"
            >
              {WALL_IDS.map((w) => (
                <option key={w} value={w}>
                  {WALL_NAMES[w]}
                </option>
              ))}
            </select>
          </label>
          <div className="w-28 sm:w-36">
            <LengthField
              label="Center from left"
              value={opening.offset}
              hint={`${formatFeetInches(lo)} to ${formatFeetInches(hi)}`}
              onCommit={(v) => d.change((s) => updateOpening(s, opening.id, { offset: snapHalf(v) }))}
            />
          </div>
          {isDoor && (
            <div className="text-[13px] font-medium text-stone-700">
              <span id={`${uid}-swing`}>Swings</span>
              <div role="group" aria-labelledby={`${uid}-swing`} className="mt-1 inline-flex h-11 gap-0.5 rounded-lg border border-stone-200 p-0.5">
                {(["out", "in"] as const).map((s) => (
                  <button key={s} type="button" aria-pressed={opening.swing === s} onClick={() => d.change((c) => updateOpening(c, opening.id, { swing: s }))} className="rounded-md px-3 text-[13px] font-medium aria-pressed:bg-blue-700 aria-pressed:text-white">
                    {s === "out" ? "Out" : "In"}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <p className="mt-1 text-[12px] text-stone-500">Left and right as seen from outside the {opening.wall} wall.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1.5">
      <span className="rounded-lg bg-white/90 px-2.5 py-1.5 text-[13px] text-stone-600 shadow max-sm:hidden">Drag a door or window along the walls. Tap one to type its position.</span>
      <div className="flex gap-1.5">
        {[
          { label: "Dimensions", short: "Dims", on: showDims, set: setShowDims },
          { label: "Studs", short: "Studs", on: showStuds, set: setShowStuds },
        ].map((t) => (
          <button key={t.label} type="button" aria-label={t.label} aria-pressed={t.on} onClick={() => t.set(!t.on)} className="min-h-11 rounded-lg border border-stone-200 bg-white px-2.5 text-[13px] font-medium shadow aria-pressed:border-blue-700 aria-pressed:bg-blue-50 aria-pressed:text-blue-800 sm:px-3">
            <span className="sm:hidden">{t.short}</span>
            <span className="max-sm:hidden">{t.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
