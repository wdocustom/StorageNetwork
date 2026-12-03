// Rental totes, drawn the way they look: charcoal bodies, lids in the
// business's color. Used by storefronts and the tote rental city pages.

const SHELL = "#232C38";
const RIB = "#3A4554";
const NOTCH = "#141A22";
export const IDLE_LID = "#C3CBD6";

/** One tote from the front, in a 40×30 box. */
function ToteShape({ x = 0, y = 0, lid }: { x?: number; y?: number; lid: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M4 8 H36 L33.2 29 H6.8 Z" fill={SHELL} />
      <path d="M5.2 15 H34.8 M6 22 H34" stroke={RIB} strokeWidth="1.2" />
      <rect x="15" y="9.6" width="10" height="2.6" rx="1.3" fill={NOTCH} />
      <rect x="1" y="2" width="38" height="6.5" rx="1.6" fill={lid} stroke="rgba(14,26,43,0.28)" strokeWidth="0.8" />
      <path d="M20 2.6 V7.9" stroke="rgba(14,26,43,0.22)" strokeWidth="0.8" />
    </g>
  );
}

/** A single tote, for icons and empty slots. */
export function ToteIcon({ lid, className }: { lid: string; className?: string }) {
  return (
    <svg viewBox="0 0 40 30" className={className} aria-hidden>
      <ToteShape lid={lid} />
    </svg>
  );
}

/**
 * Exactly `count` totes in rows of ten (capped at 60 drawn), so packages
 * compare by size at a glance.
 */
export function ToteGrid({ count, lid, className }: { count: number; lid: string; className?: string }) {
  const drawn = Math.max(0, Math.min(count, 60));
  const rows = Math.ceil(drawn / 10) || 1;
  return (
    <svg viewBox={`0 0 ${10 * 42} ${rows * 32}`} className={className} role="img" aria-label={`${count} totes`}>
      {Array.from({ length: drawn }, (_, i) => (
        <ToteShape key={i} x={(i % 10) * 42} y={Math.floor(i / 10) * 32} lid={lid} />
      ))}
    </svg>
  );
}

/** The hero: three stacks of totes, the middle one tallest. */
export function ToteStacks({ lid, className }: { lid: string; className?: string }) {
  const stacks: [number, number][] = [
    [0, 4],
    [44, 6],
    [88, 3],
  ];
  const H = 6 * 27 + 4;
  return (
    <svg viewBox={`-4 -4 140 ${H + 10}`} className={className} aria-hidden>
      <ellipse cx="66" cy={H + 2} rx="70" ry="4" fill="rgba(14,26,43,0.10)" />
      {stacks.map(([x, n]) =>
        Array.from({ length: n }, (_, i) => <ToteShape key={`${x}-${i}`} x={x + (i % 2 ? 1.5 : 0)} y={H - 29 - i * 27} lid={lid} />),
      )}
    </svg>
  );
}
