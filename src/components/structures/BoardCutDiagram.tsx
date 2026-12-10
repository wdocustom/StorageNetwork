"use client";

// An angled board drawn as it's marked: its outline on the face the angle
// crosses, the angle at each end against a dashed square line, and the long
// and short edges. A long board is drawn with a break, so both ends stay
// big enough to read. The geometry is lib/structures/board-cut.ts.

import { formatFeetInches } from "@/lib/builder/units";
import type { BoardCut } from "@/lib/structures/board-cut";

type P = [number, number];

const ft = (n: number) => formatFeetInches(Math.round(n * 16) / 16);
const deg = (d: number) => `${Math.round(d * 10) / 10}°`;

/** Clip a convex outline to x ≤ at (keep "below") or x ≥ at */
function clip(poly: P[], at: number, keep: "below" | "above"): P[] {
  const inside = (p: P) => (keep === "below" ? p[0] <= at + 1e-9 : p[0] >= at - 1e-9);
  const out: P[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (inside(a)) out.push(a);
    if (inside(a) !== inside(b)) {
      const t = (at - a[0]) / (b[0] - a[0]);
      out.push([at, a[1] + t * (b[1] - a[1])]);
    }
  }
  return out;
}

const W = 320;
const PAD_X = 48;
const PAD_Y = 30;
const GAP = 26;

export default function BoardCutDiagram({ cut }: { cut: BoardCut }) {
  const { length, width, outline, top, bottom, ends } = cut;
  const steepest = Math.max(...ends.map((e) => e.degrees));
  const broken = length > 6 * width;
  const seg = broken ? Math.min(length / 2, Math.max(width * 2.5, width * Math.tan((Math.min(steepest, 75) * Math.PI) / 180) + width * 1.5)) : length;
  const drawn = broken ? 2 * seg : length;
  const s = Math.min((W - 2 * PAD_X - (broken ? GAP : 0)) / drawn, 70 / width);
  const H = width * s + 2 * PAD_Y;
  // Board x (inches from the left end) to SVG x
  const X = (x: number) => PAD_X + (!broken || x <= seg ? x * s : (x - (length - seg)) * s + seg * s + GAP);
  const Y = (y: number) => PAD_Y + (width - y) * s;
  const path = (poly: P[]) => poly.map(([x, y], i) => `${i ? "L" : "M"}${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" ") + " Z";
  const pieces = broken ? [clip(outline, seg, "below"), clip(outline, length - seg, "above")] : [outline];
  const topLen = top.to - top.from;
  const botLen = bottom.to - bottom.from;
  const edgeText = (len: number, other: number) => `${ft(len)}${Math.abs(len - other) > 1 / 32 ? (len > other ? " long edge" : " short edge") : ""}`;
  const svgW = X(length) + PAD_X;

  return (
    <figure className="mt-2">
      <svg viewBox={`0 0 ${svgW.toFixed(0)} ${H.toFixed(0)}`} className="h-auto w-full max-w-sm" role="img" aria-label={`The board, ${ft(length)} overall, with ${ends.map((e) => (e.degrees > 0.05 ? `a ${deg(e.degrees)} cut` : "a square end")).join(" and ")}`}>
        {pieces.map((poly, i) => (
          <path key={i} d={path(poly)} className="fill-amber-200/15 stroke-yellow-300" strokeWidth={1.5} strokeLinejoin="round" />
        ))}
        {broken && (
          // The break: a zigzag at each cut-away end
          <g className="stroke-slate-400" strokeWidth={1} fill="none">
            {[X(seg) + 3, X(length - seg) - 3].map((x) => (
              <path key={x} d={`M${x},${Y(width) - 4} l3,${(width * s) / 4} l-6,${(width * s) / 4} l6,${(width * s) / 4} l-3,${(width * s) / 4 + 8}`} />
            ))}
          </g>
        )}
        {ends.map((e) => {
          if (e.degrees <= 0.05) return null;
          const [t, b] = e.edge;
          // The square line from the cut's outer corner, for the angle to read against
          const corner = e.side === "left" ? (t[0] < b[0] ? t : b) : t[0] > b[0] ? t : b;
          const x = X(corner[0]);
          const tx = e.side === "left" ? Math.min(X(t[0]), X(b[0])) - 4 : Math.max(X(t[0]), X(b[0])) + 4;
          return (
            <g key={e.side}>
              <line x1={x} y1={Y(width)} x2={x} y2={Y(0)} className="stroke-slate-400" strokeWidth={1} strokeDasharray="3 3" />
              <text x={tx} y={Y(width / 2) + 4} textAnchor={e.side === "left" ? "end" : "start"} className="fill-yellow-200 text-[12px] font-bold">
                {deg(e.degrees)}
              </text>
            </g>
          );
        })}
        {/* Top and bottom edges, measured */}
        {[
          { from: top.from, to: top.to, line: Y(width) - 6, ty: Y(width) - 10, text: edgeText(topLen, botLen) },
          { from: bottom.from, to: bottom.to, line: Y(0) + 6, ty: Y(0) + 20, text: edgeText(botLen, topLen) },
        ].map((d) => (
          <g key={d.line} className="text-[11px]">
            <line x1={X(d.from)} y1={d.line} x2={X(d.to)} y2={d.line} className="stroke-slate-500" strokeWidth={1} />
            <text x={(X(d.from) + X(d.to)) / 2} y={d.ty} textAnchor="middle" className="fill-slate-200" style={{ paintOrder: "stroke" }} stroke="#020617" strokeWidth={4}>
              {d.text}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className="text-xs text-slate-400">
        Drawn on the {ft(cut.face.size)} {cut.face.name === "edge" ? "edge (the narrow side)" : "face (the wide side)"}: the angles go across it, square through the other way. Angles are off square, as a speed square reads them.
      </figcaption>
      <ol className="mt-1.5 list-decimal space-y-0.5 pl-5 text-xs text-slate-200">
        {cut.steps.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ol>
    </figure>
  );
}
