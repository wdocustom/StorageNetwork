// The Blueprint's tote pyramid: one tote for every step done, bottom row
// first. Drawn for a dark background.

import { BLUEPRINT_STEPS, pyramidRows } from "@/lib/tote-blueprint";

const TOTAL = BLUEPRINT_STEPS.length;
const CELL_W = 44;
const CELL_H = 36;

function ToteGlyph({ x, y, filled, lid, drop }: { x: number; y: number; filled: boolean; lid: string; drop: boolean }) {
  if (!filled) {
    return (
      <g transform={`translate(${x} ${y})`} aria-hidden>
        <path d="M6 10 H38 L35 33 H9 Z" fill="none" stroke="#334155" strokeWidth="1.5" strokeDasharray="3 3" />
      </g>
    );
  }
  return (
    <g transform={`translate(${x} ${y})`} aria-hidden>
      {/* The drop moves an inner group: a CSS transform would replace the one that places the tote */}
      <g className={drop ? "bp-drop" : undefined}>
      <path d="M6 10 H38 L35 33 H9 Z" fill="#3B4A60" />
      <path d="M10 14 H34 M10.5 19 H33.5" stroke="#2A374A" strokeWidth="1.5" />
      <rect x="3" y="4" width="38" height="7" rx="2" fill={lid} />
      <rect x="18" y="22" width="8" height="3" rx="1.5" fill="#1E293B" />
      </g>
    </g>
  );
}

export default function Pyramid({ filled, lid, newest = null }: { filled: number; lid: string; newest?: number | null }) {
  const rows = pyramidRows(TOTAL);
  const width = rows[0] * CELL_W;
  const height = rows.length * CELL_H + 6;
  let index = 0;
  const totes: React.ReactNode[] = [];
  rows.forEach((n, r) => {
    const y = height - 6 - (r + 1) * CELL_H;
    const x0 = (width - n * CELL_W) / 2;
    for (let i = 0; i < n; i++, index++) {
      totes.push(<ToteGlyph key={index} x={x0 + i * CELL_W} y={y} filled={index < filled} lid={lid} drop={index === newest} />);
    }
  });
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={`${filled} of ${TOTAL} totes stacked`}>
      <rect x="0" y={height - 4} width={width} height="4" rx="2" fill="#1E293B" />
      {totes}
    </svg>
  );
}
