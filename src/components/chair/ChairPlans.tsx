"use client";

// ═══════════════════════════════════════════════════════════════════════════
// LOW BOY CHAIR — the printable plans
//
// Drawn from the same model as the 3D guide (lib/chair/types.ts): the
// elevations project every piece's real outline, the cut profiles draw each
// blank with its marks and offcuts, and each assembly step shows the chair
// so far with that step's pieces in yellow. "Print / Save as PDF" prints
// one sheet per page.
// ═══════════════════════════════════════════════════════════════════════════

import { Printer } from "lucide-react";
import type { ChairCutPlan, ChairModel, ChairPart, V2 } from "@/lib/chair/types";

const INK = "#111827";
const PINE = "#f2dfb8";
const PINE_DARK = "#d9bf8c";
const HILITE = "#facc15";
const RED = "#e03e2d";

// ── Projections ──────────────────────────────────────────────────────────
function corners(p: ChairPart): [number, number, number][] {
  const m = p.matrix;
  const out: [number, number, number][] = [];
  for (const [u, v] of p.outline) {
    for (const w of [0, p.thick]) {
      out.push([m[0] * u + m[4] * v + m[8] * w + m[12], m[1] * u + m[5] * v + m[9] * w + m[13], m[2] * u + m[6] * v + m[10] * w + m[14]]);
    }
  }
  return out;
}
/** Convex hull (monotone chain) */
function hull(pts: V2[]): V2[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: V2, a: V2, b: V2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: V2[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: V2[] = [];
  for (const q of p.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
type View = "side" | "front" | "three-quarter";
type Vec = [number, number, number];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crossV = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** An orthographic camera: toward the viewer, screen right, screen up */
function camera(view: View): { d: Vec; r: Vec; u: Vec } {
  // side: from the chair's right (+x); front: from +z; three-quarter: front-right, above
  const d = unit(view === "side" ? [1, 0, 0] : view === "front" ? [0, 0, 1] : [1, 0.55, 1.15]);
  const r = unit(crossV([0, 1, 0], d));
  return { d, r, u: crossV(d, r) };
}
/** A part's silhouette on screen (convex pieces: the hull of its corners) */
function silhouette(p: ChairPart, view: View): V2[] {
  const { r, u } = camera(view);
  return hull(corners(p).map((c) => [dot(c, r), dot(c, u)]));
}
/** How near the viewer a part is (draw the far ones first) */
function nearness(p: ChairPart, view: View): number {
  const { d } = camera(view);
  const cs = corners(p);
  return cs.reduce((s, c) => s + dot(c, d), 0) / cs.length;
}

function Elevation({
  model,
  view,
  width,
  show,
  hilite,
  label,
}: {
  model: ChairModel;
  view: View;
  width: number;
  show?: Set<string>;
  hilite?: Set<string>;
  label?: boolean;
}) {
  const parts = model.parts
    .filter((p) => !show || show.has(p.id))
    .map((p) => ({ p, poly: silhouette(p, view), near: nearness(p, view) }))
    .sort((a, b) => a.near - b.near);
  // Frame on the whole chair, so every step's drawing has the same scale
  const all = model.parts.flatMap((p) => silhouette(p, view));
  const minH = Math.min(...all.map((q) => q[0]));
  const maxH = Math.max(...all.map((q) => q[0]));
  const minV = Math.min(...all.map((q) => q[1]));
  const maxV = Math.max(...all.map((q) => q[1]));
  const pad = 3;
  const vbW = maxH - minH + pad * 2;
  const vbH = maxV - minV + pad * 2;
  const tx = (q: V2) => `${(q[0] - minH + pad).toFixed(2)},${(maxV - q[1] + pad).toFixed(2)}`;
  const floorY = maxV - (view === "three-quarter" ? minV : 0) + pad;
  const dims = model.dims;
  return (
    <svg viewBox={`0 0 ${vbW} ${vbH + (label ? 6 : 0)}`} width={width} className="block max-w-full" role="img" aria-label={`${view} view`}>
      {view !== "three-quarter" && <line x1={0} x2={vbW} y1={floorY} y2={floorY} stroke="#9ca3af" strokeWidth={0.25} />}
      {parts.map(({ p, poly }) => (
        <polygon
          key={p.id}
          points={poly.map(tx).join(" ")}
          fill={hilite?.has(p.id) ? HILITE : hilite ? "#e5e7eb" : PINE}
          stroke={INK}
          strokeWidth={0.18}
          strokeLinejoin="round"
        />
      ))}
      {label && (
        <text x={vbW / 2} y={vbH + 4.2} fontSize={1.9} textAnchor="middle" fill="#374151" fontWeight={700}>
          {view === "side" ? `Side · ${fmt(dims.depth)} deep × ${fmt(dims.height)} tall` : `Front · ${fmt(dims.width)} wide`}
        </text>
      )}
    </svg>
  );
}

function fmt(n: number): string {
  const s = Math.round(n * 8);
  const w = Math.floor(s / 8);
  let r = s - w * 8;
  if (!r) return `${w}"`;
  let d = 8;
  while (r % 2 === 0) {
    r /= 2;
    d /= 2;
  }
  return `${w}-${r}/${d}"`;
}

// ── A cut profile ────────────────────────────────────────────────────────
function CutProfile({ plan }: { plan: ChairCutPlan }) {
  const full = plan.rip ? 5.5 : plan.blank.width;
  const padL = 9;
  const padR = 9;
  const padT = 6;
  const padB = 7;
  const W = plan.blank.len + padL + padR;
  const H = full + padT + padB;
  const P = (q: V2) => `${(q[0] + padL).toFixed(3)},${(full - q[1] + padT).toFixed(3)}`;
  const X = (u: number) => u + padL;
  const Y = (v: number) => full - v + padT;
  const rip: V2[] | null = plan.rip
    ? [
        [0, plan.rip],
        [plan.blank.len, plan.rip],
        [plan.blank.len, 5.5],
        [0, 5.5],
      ]
    : null;
  // Every profile at one scale: the 38" base fills the width
  const scalePct = Math.min(100, (W / (38 + padL + padR)) * 100);
  // End labels stacked so close marks don't print over each other
  const endY = new Map<number, number>();
  const labelY = (u: number, y: number) => {
    const key = u <= 0.01 ? 0 : 1;
    const prev = endY.get(key);
    const out = prev !== undefined && Math.abs(y - prev) < 1.6 ? prev + 1.6 : y;
    endY.set(key, out);
    return out;
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: `${scalePct}%` }} className="mx-auto block" role="img" aria-label={`${plan.name} cut profile`}>
      {/* blank */}
      <rect x={X(0)} y={Y(full)} width={plan.blank.len} height={full} fill="#fafafa" stroke="#9ca3af" strokeWidth={0.12} />
      {rip && <polygon points={rip.map(P).join(" ")} fill="#fee2e2" stroke={RED} strokeWidth={0.1} strokeDasharray="0.5 0.4" />}
      {plan.waste.map((w, i) => (
        <polygon key={i} points={w.map(P).join(" ")} fill="#fee2e2" stroke="none" />
      ))}
      <polygon points={plan.outline.map(P).join(" ")} fill={PINE} stroke={INK} strokeWidth={0.16} strokeLinejoin="round" />
      {plan.lines.map(([a, b], i) => (
        <line key={i} x1={X(a[0])} y1={Y(a[1])} x2={X(b[0])} y2={Y(b[1])} stroke={RED} strokeWidth={0.14} strokeDasharray="0.6 0.4" />
      ))}
      {plan.holes.map((hl, i) =>
        hl.kind === "pocket" ? (
          <rect key={i} x={X(hl.at[0]) - 0.45} y={Y(hl.at[1]) - 0.19} width={0.9} height={0.38} rx={0.19} fill="#374151" />
        ) : (
          <circle key={i} cx={X(hl.at[0])} cy={Y(hl.at[1])} r={0.18} fill="#fff" stroke="#2563eb" strokeWidth={0.1} />
        ),
      )}
      {[...plan.marks].sort((a, b) => b.at[1] - a.at[1]).map((m, i) => {
        const left = m.at[0] < plan.blank.len / 2;
        const top = m.at[1] > full / 2;
        const lx = m.at[0] <= 0.01 ? X(0) - 0.8 : m.at[0] >= plan.blank.len - 0.01 ? X(plan.blank.len) + 0.8 : X(m.at[0]);
        const anchor = m.at[0] <= 0.01 ? "end" : m.at[0] >= plan.blank.len - 0.01 ? "start" : "middle";
        const atEnd = m.at[0] <= 0.01 || m.at[0] >= plan.blank.len - 0.01;
        const ly = atEnd ? labelY(m.at[0], Y(m.at[1]) + 0.5) : top ? Y(full) - 1.2 : Y(0) + 2.4;
        return (
          <g key={i}>
            <circle cx={X(m.at[0])} cy={Y(m.at[1])} r={0.35} fill={RED} />
            <text x={lx} y={ly} fontSize={1.35} textAnchor={anchor} fill={RED} fontWeight={700} data-left={left}>
              {m.label}
            </text>
          </g>
        );
      })}
      {/* overall length */}
      <g stroke="#6b7280" strokeWidth={0.08}>
        <line x1={X(0)} x2={X(plan.blank.len)} y1={Y(0) + 4.8} y2={Y(0) + 4.8} />
        <line x1={X(0)} x2={X(0)} y1={Y(0) + 4.2} y2={Y(0) + 5.4} />
        <line x1={X(plan.blank.len)} x2={X(plan.blank.len)} y1={Y(0) + 4.2} y2={Y(0) + 5.4} />
      </g>
      <text x={X(plan.blank.len / 2)} y={Y(0) + 4.4} fontSize={1.3} textAnchor="middle" fill="#374151">
        {fmt(plan.blank.len)}
      </text>
    </svg>
  );
}

// ── Board layout bars ────────────────────────────────────────────────────
function BoardBars({ model }: { model: ChairModel }) {
  return (
    <div className="space-y-2">
      {model.boards.map((b, i) => (
        <div key={i}>
          <p className="mb-0.5 text-[11px] font-bold text-gray-700">Board {i + 1}: {b.stock}</p>
          <div className="flex h-7 w-full overflow-hidden rounded border border-gray-400 bg-gray-100 text-[10px]">
            {b.pieces.map((p, k) => (
              <div
                key={k}
                className="flex items-center justify-center border-r border-gray-500 bg-[#f2dfb8] font-bold text-gray-800"
                style={{ width: `${(p.len / b.len) * 100}%` }}
                title={`${p.mark} ${p.name} ${fmt(p.len)}`}
              >
                {p.mark} · {fmt(p.len)}
              </div>
            ))}
          </div>
        </div>
      ))}
      <p className="text-[11px] text-gray-500">Leftover from every board is offcut. One spare 2×6 is on the list for a bad board or a mis-cut.</p>
    </div>
  );
}

function Sheet({ n, of, title, children }: { n: number; of: number; title: string; children: React.ReactNode }) {
  return (
    <section className="chair-sheet mx-auto mb-6 w-full max-w-[8.5in] rounded-lg bg-white p-6 text-gray-900 shadow-xl print:mb-0 print:max-w-none print:rounded-none print:p-0 print:shadow-none sm:p-8">
      <header className="mb-4 flex items-end justify-between border-b-2 border-gray-900 pb-2">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-gray-500">Storage-Network.app · Low Boy Adirondack Chair</p>
          <h2 className="text-lg font-black">{title}</h2>
        </div>
        <p className="text-[11px] font-bold text-gray-500">
          Sheet {n} of {of}
        </p>
      </header>
      {children}
    </section>
  );
}

export default function ChairPlans({ model, buyer }: { model: ChairModel; buyer?: string | null }) {
  const cutSteps = model.steps.filter((s) => s.kind === "cut");
  const asmSteps = model.steps.filter((s) => s.kind === "assemble" || s.kind === "finish");
  const stepNo = (id: string) => model.steps.findIndex((s) => s.id === id);
  const SHEETS = 3 + Math.ceil(model.cuts.length / 2) + Math.ceil(asmSteps.length / 2);
  let n = 0;

  // The chair so far at each assembly step
  const shownAt = (i: number) => {
    const s = new Set<string>(["base-r", "base-l"]);
    for (let k = 0; k <= i; k++) for (const id of model.steps[k].adds) s.add(id);
    return s;
  };

  return (
    <div className="chair-plans min-h-full bg-slate-800 px-3 py-6 print:bg-white print:p-0">
      <style>{`
        @media print {
          @page { size: letter; margin: 0.5in; }
          html, body { background: #fff !important; }
          .chair-sheet { break-after: page; }
          .chair-sheet:last-of-type { break-after: auto; }
          .no-print { display: none !important; }
        }
      `}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[8.5in] items-center justify-between gap-3">
        <p className="text-sm text-stone-300">Your plans, drawn from the same model as the 3D guide.</p>
        <button
          type="button"
          onClick={() => window.print()}
          className="flex min-h-11 items-center gap-2 rounded-xl bg-yellow-400 px-4 text-sm font-black text-gray-950 hover:bg-yellow-300"
        >
          <Printer className="h-4 w-4" aria-hidden />
          Print / Save as PDF
        </button>
      </div>

      {/* 1 — Overview */}
      <Sheet n={++n} of={SHEETS} title="The chair">
        <div className="grid items-end gap-4 sm:grid-cols-[3fr_2fr]">
          <Elevation model={model} view="side" width={420} label />
          <Elevation model={model} view="front" width={300} label />
        </div>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div>
            <h3 className="mb-1 text-sm font-black">Lumber</h3>
            <ul className="text-sm">
              {model.shopping.lumber.map((l) => (
                <li key={l.item}>
                  <b>{l.qty}</b> × {l.item}
                </li>
              ))}
            </ul>
            <h3 className="mb-1 mt-3 text-sm font-black">Hardware</h3>
            <ul className="text-sm">
              {model.shopping.hardware.map((h) => (
                <li key={h.item}>
                  <b>{h.qty}</b> × {h.item}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="mb-1 text-sm font-black">Tools</h3>
            <ul className="columns-1 text-sm">
              {model.shopping.tools.map((t) => (
                <li key={t}>· {t}</li>
              ))}
            </ul>
            <p className="mt-3 rounded bg-gray-100 p-2 text-xs text-gray-600">
              Overall: {fmt(model.dims.width)} wide × {fmt(model.dims.depth)} deep × {fmt(model.dims.height)} tall. All lumber is nominal: a 2×6 is 1-1/2" × 5-1/2", a 2×8 is 1-1/2" × 7-1/2".
            </p>
          </div>
        </div>
      </Sheet>

      {/* 2 — Cut list and boards */}
      <Sheet n={++n} of={SHEETS} title="Cut list">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b-2 border-gray-900 text-left text-[11px] uppercase tracking-wider text-gray-600">
              <th className="py-1 pr-2">Mark</th>
              <th className="py-1 pr-2">Part</th>
              <th className="py-1 pr-2">Qty</th>
              <th className="py-1 pr-2">Stock</th>
              <th className="py-1 pr-2">Size</th>
              <th className="py-1">Notes</th>
            </tr>
          </thead>
          <tbody>
            {model.cutList.map((r) => (
              <tr key={r.mark + r.name} className="border-b border-gray-200 align-top">
                <td className="py-1.5 pr-2 font-black">{r.mark}</td>
                <td className="py-1.5 pr-2 font-semibold">{r.name}</td>
                <td className="py-1.5 pr-2">{r.qty}</td>
                <td className="py-1.5 pr-2">{r.stock}</td>
                <td className="py-1.5 pr-2 whitespace-nowrap">{r.size}</td>
                <td className="py-1.5 text-gray-600">{r.notes}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3 className="mb-2 mt-6 text-sm font-black">Cutting the boards</h3>
        <BoardBars model={model} />
      </Sheet>

      {/* Cut profiles, two per sheet */}
      {Array.from({ length: Math.ceil(model.cuts.length / 2) }, (_, k) => (
        <Sheet key={`cut${k}`} n={++n} of={SHEETS} title="Cut profiles">
          {model.cuts.slice(k * 2, k * 2 + 2).map((plan) => {
            const step = cutSteps.find((s) => s.cut === plan.mark);
            return (
              <div key={plan.mark} className="mb-6 break-inside-avoid">
                <h3 className="text-sm font-black">
                  <span className="mr-1.5 rounded bg-gray-900 px-1.5 text-white">{plan.mark}</span>
                  {plan.name} · make {plan.qty} from {plan.stock}
                  {plan.rip ? `, ripped to ${fmt(plan.rip)}` : ""}
                  {step ? <span className="ml-2 text-xs font-semibold text-gray-500">(guide step {stepNo(step.id)})</span> : null}
                </h3>
                <div className="my-2 rounded border border-gray-200 p-2">
                  <CutProfile plan={plan} />
                </div>
                <ol className="list-decimal space-y-0.5 pl-5 text-[13px] leading-snug">
                  {plan.howTo.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ol>
              </div>
            );
          })}
        </Sheet>
      ))}

      {/* Assembly, two steps per sheet */}
      {Array.from({ length: Math.ceil(asmSteps.length / 2) }, (_, k) => (
        <Sheet key={`asm${k}`} n={++n} of={SHEETS} title="Assembly">
          {asmSteps.slice(k * 2, k * 2 + 2).map((s) => {
            const i = stepNo(s.id);
            const shown = s.kind === "finish" ? undefined : shownAt(i);
            return (
              <div key={s.id} className="mb-6 grid gap-4 break-inside-avoid sm:grid-cols-[2fr_3fr]">
                <div className="flex items-center justify-center rounded border border-gray-200 bg-gray-50 p-2">
                  <Elevation model={model} view="three-quarter" width={260} show={shown} hilite={s.kind === "finish" ? undefined : new Set(s.adds)} />
                </div>
                <div>
                  <h3 className="text-sm font-black">
                    Step {i} · {s.title}
                  </h3>
                  <ol className="mt-1 list-decimal space-y-1 pl-5 text-[13px] leading-snug">
                    {s.instructions.map((l, j) => (
                      <li key={j}>{l}</li>
                    ))}
                  </ol>
                  <p className="mt-2 text-xs text-gray-600">
                    <b>You need:</b> {s.materials.join(" · ")}
                  </p>
                  {s.proTip && <p className="mt-1 rounded bg-emerald-50 p-2 text-xs text-emerald-900"><b>Pro tip:</b> {s.proTip}</p>}
                </div>
              </div>
            );
          })}
        </Sheet>
      ))}

      {/* Last — sitting in it */}
      <Sheet n={++n} of={SHEETS} title="Before you sit">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Check every screw is tight and the chair sits flat without rocking. If it rocks, sand the high foot or base corner a little at a time.</li>
          <li>Let the glue cure 24 hours before you sit in it.</li>
          <li>Retighten the screws after the first few weeks outside; lumber moves as it dries.</li>
        </ul>
        <div className="mt-6 flex justify-center">
          <Elevation model={model} view="three-quarter" width={380} />
        </div>
        <p className="mt-6 text-center text-[11px] text-gray-500">
          Licensed for your personal build{buyer ? ` · ${buyer}` : ""}. No copying or resale. © {new Date().getFullYear()} Storage Network
        </p>
      </Sheet>
    </div>
  );
}

export { Elevation };
export type { ChairPart };
