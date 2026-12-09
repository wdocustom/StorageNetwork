// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the coop's run
//
// A freestanding hardware-cloth pen along one wall of the coop (the wall
// with the pop door), as long as that wall and `length` out from it. It
// stands on its own posts, a little off the siding, so it carries nothing
// to the coop and comes apart from it.
//
//   posts    treated 4×4 at every corner and at most RUN_FRAME.maxPostSpacing
//            apart, set RUN_FRAME.embed into the ground. On the coop side
//            they keep clear of the wall's openings and outside nest bank.
//   rails    treated 2×4 bottom rails on edge at grade, 2×4 top rails, and
//            a mid rail where a RUN_FRAME.rollWidth roll of cloth seams;
//            on the outer face, between the posts
//   roof     2×4 joists on top of the rails at most RUN_FRAME.joistSpacing
//            apart, under cloth or, sloped RUN_FRAME.solidPitch away from
//            the coop, under metal panels; none for an open top
//   door     a people door centered in the far side, between two jamb
//            posts: a 2×4 leaf with top, middle and bottom rails
//   cloth    RUN_MESH on the far side and the ends, on the coop side below
//            a raised coop's floor and above its walls, and on top for a
//            cloth roof; an apron down into a trench or out along the ground
//   under    a tractor's coop over its run (run.under): the run goes on
//            under the coop, closed in with cloth on the ends and the coop's
//            far side from the ground to its floor frame, over a bottom rail
//            outside its legs; nothing between the two parts, so the birds
//            walk in under the floor, and that ground counts as run
//
// Local coordinates: s along the coop wall from its left end seen from
// outside (as an opening's offset), n out from the wall's framing face, y
// up. All of RUN_FRAME is a placeholder rule; validate.ts reports it.
// ═══════════════════════════════════════════════════════════════════════════

import { longestLength, lumberStock, NOMINAL_DEPTH, requireStock } from "@/lib/structures/catalog";
import { add, cross, scale, type Vec3 } from "@/lib/structures/geometry";
import { boxMember, planarMember, type Member, type MemberRole } from "@/lib/structures/members";
import { RUN_FRAME, RUN_MESH, RUN_SPACE, TRACTOR, TRACTOR_UNDER } from "@/lib/structures/rules/coop";
import type { StructureSpec, WallId } from "@/lib/structures/spec";
import type { FramingIssue } from "@/lib/structures/framing/types";
import { wallFrame } from "@/lib/structures/framing/wall-frame";

const EPS = 1e-6;
/** Posts and rails stand this far off the wall's framing face, past the siding and trim */
export const RUN_GAP = 2;
/** Cloth stands this far off its framing, so the drawing doesn't fight the wood */
const SKIN = 0.15;
const pad = (n: number) => String(n).padStart(2, "0");

export type RunPanelKind = "cloth" | "apron" | "roof" | "clear";

export interface RunPanel {
  kind: RunPanelKind;
  /** A flat convex polygon, world inches */
  points: Vec3[];
}

export interface RunInfo {
  side: WallId;
  /** Along the coop wall (its full length) */
  width: number;
  /** Out from the coop */
  length: number;
  /** Grade to the top of the run at the far side */
  height: number;
  /** How much higher the coop side is (a solid roof's slope) */
  drop: number;
  /** The tallest `height` the coop's walls allow under this roof */
  maxHeight: number;
  /** n range the run covers outside the coop, from the wall's framing face */
  n: [number, number];
  /** It also goes on under a tractor's coop, to the coop's far side (-depth) */
  under: boolean;
  /** Floor area, square feet, and what the flock needs */
  area: number;
  needed: number;
  posts: number;
  embed: number;
  /** The people door along the far side (s, inches), and its leaf height */
  door: { s0: number; s1: number; height: number } | null;
  panels: RunPanel[];
  clothSqFt: number;
  apronSqFt: number;
  roofSqFt: number;
  /** A chicken tractor's runners (n range, the handle end past the run) and wheels; null for a run that stays put */
  tractor: TractorInfo | null;
  /** Openings on its wall it clashes with (filled in by frameStructure, once the walls are framed) */
  conflicts: RunConflict[];
}

export interface TractorInfo {
  /** Runner length, inches, and the coop end and handle end along n */
  runnerLength: number;
  n: [number, number];
  handle: number;
  /** Legs and run posts the runners are bolted to (counted once everything is framed) */
  bolted: number;
  wheels: { center: Vec3; axis: Vec3; radius: number; width: number }[];
}

/** Area of a flat polygon, square inches */
function polygonArea(points: Vec3[]): number {
  let acc: Vec3 = [0, 0, 0];
  for (let i = 0; i < points.length; i++) acc = add(acc, cross(points[i], points[(i + 1) % points.length]));
  return Math.hypot(...acc) / 2;
}

function perimeter(points: Vec3[]): number {
  let p = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    p += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  return p;
}

/** Post left edges along a side from 0 to `length`, corners included, keeping each bay under `max` center to center */
function postsAlong(start: number, end: number, max: number, size: number): number[] {
  const span = end - start - size;
  if (span <= EPS) return [start];
  const bays = Math.max(1, Math.ceil(span / max - EPS));
  return Array.from({ length: bays + 1 }, (_, i) => start + (span * i) / bays);
}

/** Spans along the coop wall that a post mustn't stand in front of */
function blockedOnWall(spec: StructureSpec, wall: WallId): [number, number][] {
  return spec.openings.filter((o) => o.wall === wall).map((o) => [o.offset - o.width / 2 - 3, o.offset + o.width / 2 + 3]);
}

export function frameRun(
  spec: StructureSpec,
  /** grade; the bottom of the coop's floor frame (above grade on legs); the top of its wall plates */
  ctx: { grade: number; coopBottom: number; plateTop: number },
): { members: Member[]; issues: FramingIssue[]; info: RunInfo | null } {
  const members: Member[] = [];
  const issues: FramingIssue[] = [];
  const run = spec.kind === "coop" ? spec.coop?.run : undefined;
  if (!spec.coop || !run) return { members, issues, info: null };
  const rule = RUN_FRAME.value;
  const post = NOMINAL_DEPTH[rule.post];
  const railD = NOMINAL_DEPTH[rule.rail];
  const ply = 1.5;
  const postStock = lumberStock(rule.post, true);
  const bottomStock = lumberStock(rule.rail, true);
  const railStock = lumberStock(rule.rail);

  const side = run.side;
  const f = wallFrame(spec, side);
  const out = cross(f.u, f.v);
  const L = side === "front" || side === "back" ? spec.width : spec.depth;
  const R = run.length;
  const H = run.height;
  // A tractor's run sits on the ground and moves with the coop: no posts in the ground, no apron
  const tractor = spec.coop.style === "tractor";
  /** The coop's depth out from this wall, to its far wall */
  const D = side === "front" || side === "back" ? spec.depth : spec.width;
  /** A tractor's coop standing over the run: the run goes on under it */
  const under = tractor && run.under === true;
  const g0 = RUN_GAP;
  const g1 = RUN_GAP + R;
  const grade = ctx.grade;
  const roofed = run.roof !== "none";
  // Panels (metal or clear) shed water: sloped away from the coop
  const paneled = run.roof === "solid" || run.roof === "clear";
  const drop = paneled ? (R * rule.solidPitch) / 12 : 0;
  const theta = Math.atan2(drop, R);
  const plumb = railD / Math.cos(theta);
  /** Top of the run at n: `height` at the far side, rising `drop` to the coop under a solid roof */
  const top = (n: number) => grade + H + (drop * (g1 - n)) / R;
  /** What the joists sit on (or the top, for an open run) */
  const seat = (n: number) => top(n) - (roofed ? plumb : 0);

  // Too tall: the coop's eaves and roof overhang are in the way
  const maxHeight = ctx.plateTop - grade - drop;
  if (H > maxHeight + EPS) {
    issues.push({ level: "error", code: "run-height", ref: "run", message: `The run is ${Math.round(H + drop)}" tall at the coop, above its walls (${Math.round(ctx.plateTop - grade)}" from the ground): the roof overhang is in its way. Make it ${Math.floor(maxHeight)}" or less.` });
  }
  if (!spec.openings.some((o) => o.wall === side && o.type === "pop-door")) {
    issues.push({ level: "error", code: "run-pop-door", ref: "run", message: `The run is on the ${side} wall, which has no pop door: the birds can't get into it. Move the run or the pop door.` });
  }

  const world = (s: number, n: number, y: number): Vec3 => add(add(add(f.origin, scale(f.u, s)), scale(out, n)), [0, y, 0]);
  const axisOf = (v: Vec3): "x" | "z" => (Math.abs(v[0]) > 0.5 ? "x" : "z");
  const sAxis = axisOf(f.u);
  const nAxis = axisOf(out);
  type Local = "s" | "n" | "y";
  const toAxis = (a: Local) => (a === "s" ? sAxis : a === "n" ? nAxis : "y");
  const box = (id: string, role: MemberRole, label: string, stock: string, s: [number, number], n: [number, number], y: [number, number], length: Local, width: Local): Member => {
    const a = world(s[0], n[0], y[0]);
    const b = world(s[1], n[1], y[1]);
    const min: Vec3 = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
    const max: Vec3 = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
    return boxMember({ id: `run/${id}`, stock, role, assembly: "run", label }, min, max, toAxis(length), toAxis(width));
  };
  /** A member in an (n, y) plane, sloped with the roof, s0..s1 thick */
  const sloped = (id: string, role: MemberRole, label: string, stock: string, s: [number, number], n: [number, number], under: (n: number) => number, depth: number): Member => {
    const pts: [number, number][] = [
      [n[0], under(n[0])],
      [n[1], under(n[1])],
      [n[1], under(n[1]) + depth],
      [n[0], under(n[0]) + depth],
    ];
    return planarMember(
      { id: `run/${id}`, stock, role, assembly: "run", label },
      { origin: f.origin, u: out, v: [0, 1, 0] },
      [pts],
      [-s[1], -s[0]],
      [n[1] - n[0], under(n[1]) - under(n[0])],
    );
  };

  // ── Posts ─────────────────────────────────────────────────────────────
  const bottom = tractor ? grade : grade - rule.embed;
  // The coop side: corners, then bays, each intermediate post moved out of
  // the way of a door, window, vent or outside nest bank (spec carries the
  // bank's opening: frameStructure adds it)
  const blocked = blockedOnWall(spec, side);
  const coopPosts = postsAlong(0, L, rule.maxPostSpacing, post).map((s0, i, all) => {
    if (i === 0 || i === all.length - 1) return s0;
    for (const [b0, b1] of blocked) {
      if (s0 + post > b0 && s0 < b1) {
        const left = b0 - post;
        const right = b1;
        const pick = s0 + post / 2 - b0 < b1 - (s0 + post / 2) ? left : right;
        if (pick > all[i - 1] + post && pick < all[all.length - 1] - post) return pick;
      }
    }
    return s0;
  });
  // The far side: a door between jamb posts, if it fits
  const doorW = rule.door.width;
  const wantsDoor = run.door;
  const doorFits = L >= doorW + 4 * post + 2;
  if (wantsDoor && !doorFits) {
    issues.push({ level: "warning", code: "run-door", ref: "run", message: `A ${doorW}" run door doesn't fit along a ${Math.round(L)}" run; it's left off. Get in from the coop or make the run wider.` });
  }
  const door = wantsDoor && doorFits ? { s0: L / 2 - doorW / 2, s1: L / 2 + doorW / 2 } : null;
  // The door's jamb posts stand right at its edges
  const far = door ? [...postsAlong(0, door.s0, rule.maxPostSpacing, post), ...postsAlong(door.s1, L, rule.maxPostSpacing, post)] : postsAlong(0, L, rule.maxPostSpacing, post);
  // Ends: only posts between the corners
  const endPosts = postsAlong(g0, g1, rule.maxPostSpacing, post).slice(1, -1);

  let pi = 0;
  const postAt = (s0: number, n0: number, label: string) => {
    const yTop = seat(n0 + post);
    members.push(box(`post/${pad(++pi)}`, "run-post", label, postStock, [s0, s0 + post], [n0, n0 + post], [bottom, yTop], "y", "s"));
  };
  for (const s0 of coopPosts) postAt(s0, g0, "Run post");
  for (const s0 of far) postAt(s0, g1 - post, door && (Math.abs(s0 + post - door.s0) < EPS || Math.abs(s0 - door.s1) < EPS) ? "Run post (door jamb)" : "Run post");
  for (const n0 of endPosts) {
    postAt(0, n0, "Run post");
    postAt(L - post, n0, "Run post");
  }

  // ── Rails ─────────────────────────────────────────────────────────────
  let ri = 0;
  const midY = grade + rule.rollWidth;
  const hasMid = (yTop: number) => yTop - railD > midY + railD / 2 + 6;
  /** Rails between posts along s, on the face at n0..n0+ply */
  const sRails = (posts: number[], n0: number, opts: { mid: boolean; skipBottom?: [number, number]; noBottom?: boolean }) => {
    const nRange: [number, number] = [n0, n0 + ply];
    const yTop = seat(Math.max(n0 + ply, n0));
    for (let i = 0; i + 1 < posts.length; i++) {
      const s0 = posts[i] + post;
      const s1 = posts[i + 1];
      if (s1 - s0 < 1) continue;
      const inDoor = opts.skipBottom && s0 >= opts.skipBottom[0] - post - EPS && s1 <= opts.skipBottom[1] + post + EPS;
      if (!inDoor && !opts.noBottom) members.push(box(`rail/${pad(++ri)}`, "run-rail", "Bottom rail", bottomStock, [s0, s1], nRange, [grade, grade + railD], "s", "y"));
      if (!inDoor && opts.mid && hasMid(yTop)) members.push(box(`rail/${pad(++ri)}`, "run-rail", "Mid rail", railStock, [s0, s1], nRange, [midY - railD / 2, midY + railD / 2], "s", "y"));
      members.push(box(`rail/${pad(++ri)}`, "run-rail", inDoor ? "Top rail (over the door)" : "Top rail", railStock, [s0, s1], nRange, [yTop - railD, yTop], "s", "y"));
    }
  };
  // Over the run, the coop side stays open at the ground: the birds walk in under the coop
  sRails(coopPosts, g0, { mid: false, noBottom: under });
  sRails(far, g1 - ply, { mid: true, skipBottom: door ? [door.s0, door.s1] : undefined });
  // Ends, along n: sloped top rails under a solid roof
  const ends = [g0, ...endPosts, g1 - post];
  for (const s0 of [0, L - ply]) {
    for (let i = 0; i + 1 < ends.length; i++) {
      const n0 = ends[i] + post;
      const n1 = ends[i + 1];
      if (n1 - n0 < 1) continue;
      members.push(box(`rail/${pad(++ri)}`, "run-rail", "Bottom rail", bottomStock, [s0, s0 + ply], [n0, n1], [grade, grade + railD], "n", "y"));
      if (hasMid(seat(n1))) members.push(box(`rail/${pad(++ri)}`, "run-rail", "Mid rail", railStock, [s0, s0 + ply], [n0, n1], [midY - railD / 2, midY + railD / 2], "n", "y"));
      members.push(
        drop > EPS
          ? sloped(`rail/${pad(++ri)}`, "run-rail", "Top rail", railStock, [s0, s0 + ply], [n0, n1], (n) => seat(n) - plumb, plumb)
          : box(`rail/${pad(++ri)}`, "run-rail", "Top rail", railStock, [s0, s0 + ply], [n0, n1], [seat(n1) - railD, seat(n1)], "n", "y"),
      );
    }
  }

  // ── Roof joists ───────────────────────────────────────────────────────
  if (roofed) {
    const count = Math.max(2, Math.ceil((L - ply) / rule.joistSpacing - EPS) + 1);
    for (let i = 0; i < count; i++) {
      const s0 = ((L - ply) * i) / (count - 1);
      members.push(
        drop > EPS
          ? sloped(`joist/${pad(i + 1)}`, "run-joist", "Roof joist", railStock, [s0, s0 + ply], [g0, g1], seat, plumb)
          : box(`joist/${pad(i + 1)}`, "run-joist", "Roof joist", railStock, [s0, s0 + ply], [g0, g1], [seat(g0), top(g0)], "n", "y"),
      );
    }
  }

  // ── Door leaf ─────────────────────────────────────────────────────────
  let doorInfo: RunInfo["door"] = null;
  if (door) {
    const headBottom = seat(g1) - railD;
    const height = Math.min(rule.door.height, headBottom - grade - 1.5);
    const l0 = door.s0 + 0.25;
    const l1 = door.s1 - 0.25;
    const y0 = grade + 1;
    const y1 = y0 + height;
    const nn: [number, number] = [g1 - ply, g1];
    members.push(box("door/stile-1", "run-door", "Door stile", railStock, [l0, l0 + railD], nn, [y0, y1], "y", "s"));
    members.push(box("door/stile-2", "run-door", "Door stile", railStock, [l1 - railD, l1], nn, [y0, y1], "y", "s"));
    for (const [k, yc] of [
      ["bottom", y0 + railD / 2],
      ["middle", (y0 + y1) / 2],
      ["top", y1 - railD / 2],
    ] as const) {
      members.push(box(`door/rail-${k}`, "run-door", `Door rail (${k})`, railStock, [l0 + railD, l1 - railD], nn, [yc - railD / 2, yc + railD / 2], "s", "y"));
    }
    doorInfo = { s0: door.s0, s1: door.s1, height };
    if (height < rule.door.height - EPS) {
      issues.push({ level: "warning", code: "run-door-height", ref: "run", message: `The run is too low for a ${rule.door.height}" door: it's ${Math.round(height)}" tall. Stoop, or make the run taller.` });
    }
  }

  // ── Cloth ─────────────────────────────────────────────────────────────
  const panels: RunPanel[] = [];
  const p = (s: number, n: number, y: number) => world(s, n, y);
  // Far side and both ends, grade to the top
  panels.push({ kind: "cloth", points: [p(0, g1 + SKIN, grade), p(L, g1 + SKIN, grade), p(L, g1 + SKIN, top(g1)), p(0, g1 + SKIN, top(g1))] });
  for (const s of [-SKIN, L + SKIN]) panels.push({ kind: "cloth", points: [p(s, g0, grade), p(s, g1, grade), p(s, g1, top(g1)), p(s, g0, top(g0))] });
  // Coop side: under a raised coop's floor, and above its walls
  if (ctx.coopBottom - grade > 4 && !under) panels.push({ kind: "cloth", points: [p(0, g0 - SKIN, grade), p(L, g0 - SKIN, grade), p(L, g0 - SKIN, ctx.coopBottom), p(0, g0 - SKIN, ctx.coopBottom)] });
  // Under the coop: its ends and far side, ground to floor frame, the far side over a bottom rail outside the legs
  if (under) {
    const nb = -D - ply;
    members.push(box(`rail/${pad(++ri)}`, "run-rail", "Bottom rail (under the coop)", bottomStock, [0, L], [nb, -D], [grade, grade + railD], "s", "y"));
    for (const s of [-SKIN, L + SKIN]) panels.push({ kind: "cloth", points: [p(s, nb, grade), p(s, g0, grade), p(s, g0, ctx.coopBottom), p(s, nb, ctx.coopBottom)] });
    panels.push({ kind: "cloth", points: [p(0, nb - SKIN, grade), p(L, nb - SKIN, grade), p(L, nb - SKIN, ctx.coopBottom), p(0, nb - SKIN, ctx.coopBottom)] });
  }
  if (top(g0) > ctx.plateTop + 1) panels.push({ kind: "cloth", points: [p(0, g0 - SKIN, ctx.plateTop), p(L, g0 - SKIN, ctx.plateTop), p(L, g0 - SKIN, top(g0)), p(0, g0 - SKIN, top(g0))] });
  // Top
  if (run.roof !== "none") panels.push({ kind: run.roof === "solid" ? "roof" : run.roof === "clear" ? "clear" : "cloth", points: [p(0, g0, top(g0) + SKIN), p(L, g0, top(g0) + SKIN), p(L, g1, top(g1) + SKIN), p(0, g1, top(g1) + SKIN)] });
  // Apron on the open sides: down into a trench, or out along the ground
  const A = RUN_MESH.value.apron;
  const ay = grade + 0.2;
  if (tractor) {
    // Nothing: the runners and bottom rails lie on the ground, and the run moves
  } else if (run.apron === "buried") {
    panels.push({ kind: "apron", points: [p(0, g1 + SKIN, grade), p(L, g1 + SKIN, grade), p(L, g1 + SKIN, grade - A), p(0, g1 + SKIN, grade - A)] });
    for (const s of [-SKIN, L + SKIN]) panels.push({ kind: "apron", points: [p(s, g0, grade), p(s, g1, grade), p(s, g1, grade - A), p(s, g0, grade - A)] });
  } else {
    panels.push({ kind: "apron", points: [p(-A, g1, ay), p(L + A, g1, ay), p(L + A, g1 + A, ay), p(-A, g1 + A, ay)] });
    panels.push({ kind: "apron", points: [p(-A, g0, ay), p(0, g0, ay), p(0, g1, ay), p(-A, g1, ay)] });
    panels.push({ kind: "apron", points: [p(L, g0, ay), p(L + A, g0, ay), p(L + A, g1, ay), p(L, g1, ay)] });
  }
  const lap = RUN_MESH.value.lap;
  const sq = (kind: RunPanelKind) => panels.filter((x) => x.kind === kind).reduce((a, x) => a + (polygonArea(x.points) + lap * perimeter(x.points)) / 144, 0);

  // ── Tractor: runners along the ends, handles past the run, wheels at the coop ──
  let tractorInfo: TractorInfo | null = null;
  if (tractor) {
    const t = TRACTOR.value;
    const rd = NOMINAL_DEPTH[t.runner];
    const runnerStock = lumberStock(t.runner, true);
    const n0 = -D;
    const n1 = g1 + t.handle;
    for (const [i, s] of [
      [1, [-rd, 0]],
      [2, [L, L + rd]],
    ] as const) {
      members.push(box(`runner/${i}`, "tractor-runner", "Tractor runner", runnerStock, [s[0], s[1]], [n0, n1], [grade, grade + rd], "n", "s"));
    }
    const r = t.wheelDiameter / 2;
    const wheels = ([-rd - t.wheelWidth / 2 - 0.5, L + rd + t.wheelWidth / 2 + 0.5] as const).map((s) => ({
      center: world(s, n0 + r, grade + t.wheelClear + r),
      axis: f.u,
      radius: r,
      width: t.wheelWidth,
    }));
    tractorInfo = { runnerLength: n1 - n0, n: [n0, n1], handle: t.handle, bolted: 0, wheels };
    const longest = longestLength(requireStock(runnerStock));
    if (n1 - n0 > longest + EPS) {
      issues.push({
        level: "error",
        code: "tractor-length",
        ref: "run",
        message: `The tractor's runners would be ${Math.round(((n1 - n0) / 12) * 10) / 10} ft (coop, run and ${t.handle}" handles), longer than the ${longest / 12} ft treated ${t.runner.replace("x", "×")}s sold. Shorten the run to ${Math.floor((longest - D - RUN_GAP - t.handle) / 12)} ft or less.`,
      });
    }
  }

  // ── The flock's room ──────────────────────────────────────────────────
  // Over the run, the ground under the coop is the flock's too
  const area = (L * (R + (under ? D : 0))) / 144;
  const needed = spec.coop.birds * RUN_SPACE[spec.coop.birdSize].value;
  if (area < needed - EPS) {
    const out = Math.ceil(((needed * 144) / L - (under ? D : 0)) / 12);
    issues.push({ level: "warning", code: "run-space", ref: "run", message: `The run is ${Math.round(area)} sq ft${under ? " with the ground under the coop" : ""}; ${spec.coop.birds} birds need about ${needed} (${RUN_SPACE[spec.coop.birdSize].value} each). Make it at least ${out} ft ${under ? "out from the coop" : "long"}.` });
  }
  if (under && ctx.coopBottom - grade < TRACTOR_UNDER.value.clearance - EPS) {
    issues.push({ level: "warning", code: "run-under-clearance", ref: "run", message: `The coop's floor is ${Math.round(ctx.coopBottom - grade)}" off the ground: too low for the birds to walk under. Make the legs taller (Flock tab), at least ${TRACTOR_UNDER.value.clearance}" under the floor.` });
  }
  if (run.roof === "none") {
    issues.push({ level: "warning", code: "run-open-top", ref: "run", message: "An open-top run lets hawks and climbing animals in; cloth over the top keeps them out." });
  }
  if (spec.coop.nests.side === side && spec.coop.nests.access === "exterior-lid" && spec.coop.nests.count > 0) {
    issues.push({ level: "warning", code: "run-nests", ref: "run", message: "The nest lids open inside the run: collecting eggs means going into it. Put the nests on another wall, or inside." });
  }

  return {
    members,
    issues,
    info: {
      side,
      width: L,
      length: R,
      height: H,
      drop,
      maxHeight,
      n: [g0, g1],
      under,
      area,
      needed,
      posts: members.filter((m) => m.role === "run-post").length,
      embed: tractor ? 0 : rule.embed,
      door: doorInfo,
      panels,
      clothSqFt: sq("cloth"),
      apronSqFt: sq("apron"),
      roofSqFt: paneled ? panels.filter((x) => x.kind === "roof" || x.kind === "clear").reduce((a, x) => a + polygonArea(x.points) / 144, 0) : 0,
      tractor: tractorInfo,
      conflicts: [],
    },
  };
}

/** The longest run (whole feet) a tractor's runners carry: coop, gap, run and handles within the longest treated runner sold */
export function tractorMaxRunLength(spec: StructureSpec, side: WallId): number {
  const D = side === "front" || side === "back" ? spec.depth : spec.width;
  const longest = longestLength(requireStock(lumberStock(TRACTOR.value.runner, true)));
  return Math.floor((longest - D - RUN_GAP - TRACTOR.value.handle) / 12) * 12;
}

/**
 * A run sized for the flock (RUN_SPACE), along the pop door's wall, in whole
 * feet. Over the run (`under`, a tractor's), the ground under the coop
 * counts, and the part outside it is at least 4 ft: the pop door's ramp
 * comes down there.
 */
export function runLengthFor(spec: StructureSpec, side: WallId, under = spec.coop?.style === "tractor" && spec.coop.run?.under === true): number {
  const coop = spec.coop;
  if (!coop) return 96;
  const L = side === "front" || side === "back" ? spec.width : spec.depth;
  const D = side === "front" || side === "back" ? spec.depth : spec.width;
  const need = coop.birds * RUN_SPACE[coop.birdSize].value * 144 - (under ? L * D : 0);
  return Math.min(480, Math.max(48, Math.ceil(need / L / 12) * 12));
}

// ── What the run covers ─────────────────────────────────────────────────

/**
 * Why an opening on the run's wall and the run can't both be built:
 *   door     a people door would open into the pen
 *   covered  a clean-out or outside nest lid would be inside the pen, out of reach
 *   rail     the run's top rail crosses a window or vent
 *   above    the pop door reaches above the run's top rail: the birds can't get in under it
 */
export type RunConflictKind = "door" | "covered" | "rail" | "above";

export interface RunConflict {
  id: string;
  type: string;
  kind: RunConflictKind;
  /** The opening's rough opening, inches above grade */
  bottom: number;
  top: number;
  /** The run's top at the coop, and the bottom of its top rail there, above grade */
  runTop: number;
  railBottom: number;
}

const PEOPLE_DOORS = new Set(["door-prehung", "door-double", "door-barn-sitebuilt"]);

/**
 * The openings on the run's wall (the nest bank's lid included) that clash
 * with the run, from the framed walls. Empty with no run.
 */
export function runConflicts(spec: StructureSpec, ctx: { grade: number; floorTop: number; run: RunInfo | null; walls: { id: WallId; openings: { id: string; type: string; ro: { bottom: number; top: number } }[] }[] }): RunConflict[] {
  const run = ctx.run;
  if (!run || !spec.coop?.run) return [];
  const wall = ctx.walls.find((w) => w.id === run.side);
  if (!wall) return [];
  const runTop = run.height + run.drop;
  const railBottom = runTop - NOMINAL_DEPTH[RUN_FRAME.value.rail];
  const out: RunConflict[] = [];
  // Every opening on the wall, framed or not (one that runs into another isn't framed, but is still there)
  for (const opening of spec.openings.filter((x) => x.wall === run.side)) {
    const framed = wall.openings.find((x) => x.id === opening.id);
    const o = { id: opening.id, type: opening.type, ro: framed?.ro ?? { bottom: opening.sill, top: opening.sill + opening.height } };
    const bottom = ctx.floorTop + o.ro.bottom - ctx.grade;
    const top = ctx.floorTop + o.ro.top - ctx.grade;
    const at = { id: o.id, type: o.type, bottom, top, runTop, railBottom };
    if (o.type === "pop-door") {
      if (top > railBottom + EPS) out.push({ ...at, kind: "above" });
    } else if (PEOPLE_DOORS.has(o.type)) {
      out.push({ ...at, kind: "door" });
    } else if (o.type === "cleanout" || o.type === "egg-door") {
      if (bottom < runTop - EPS) out.push({ ...at, kind: "covered" });
    } else if (bottom < runTop - EPS && top > railBottom + EPS) {
      out.push({ ...at, kind: "rail" });
    }
  }
  return out;
}

const KIND_TEXT: Record<string, string> = {
  "door-prehung": "door",
  "door-double": "double door",
  "door-barn-sitebuilt": "barn door",
  cleanout: "clean-out door",
  "egg-door": "nest box lid",
  window: "window",
  vent: "vent",
  "pop-door": "pop door",
};

/** One error per clash: a design with any can't be shared, saved for a customer or printed */
export function runConflictIssues(conflicts: RunConflict[], side: WallId): FramingIssue[] {
  return conflicts.map((c) => {
    const what = KIND_TEXT[c.type] ?? "opening";
    const message =
      c.kind === "door"
        ? `The run is built over the ${what} on the ${side} wall: it would open into the pen. Move the ${what} or the run.`
        : c.kind === "covered"
          ? `The run covers the ${what} on the ${side} wall: you'd have to climb into the pen to reach it. Move the ${what} or the run.`
          : c.kind === "rail"
            ? `The run's top rail crosses the ${what} on the ${side} wall. Make the run taller or shorter, or move the ${what}.`
            : `The pop door reaches above the run's top rail (${Math.round(c.railBottom)}" from the ground): make the run at least ${Math.ceil(c.top + (c.runTop - c.railBottom))}" tall at the coop.`;
    return { level: "error" as const, code: "run-conflict", ref: c.id, message };
  });
}
