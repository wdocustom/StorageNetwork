// How the packing list works, in pictures: scan the tote's QR label, take a
// photo of what's inside, find it at the new place. Drawn with the business's
// lid color, like the totes in ToteArt.

const SHELL = "#232C38";
const RIB = "#3A4554";
const INSIDE = "#141A22";
const INK = "#0E1A2B";
const PAPER = "#FFFFFF";
const GRAY = "#C3CBD6";

/** A QR label: the three corner squares and some speckle, enough to know it at a glance */
function QrLabel({ x, y, s }: { x: number; y: number; s: number }) {
  const eye = (ex: number, ey: number) => (
    <g key={`${ex}${ey}`}>
      <rect x={ex} y={ey} width="7" height="7" fill={INK} />
      <rect x={ex + 1.3} y={ey + 1.3} width="4.4" height="4.4" fill={PAPER} />
      <rect x={ex + 2.4} y={ey + 2.4} width="2.2" height="2.2" fill={INK} />
    </g>
  );
  const dots = [[9, 0], [11, 2], [9, 4], [11, 6], [0, 9], [3, 11], [6, 9], [9, 9], [12, 11], [15, 9], [18, 11], [9, 13], [12, 15], [15, 13], [18, 16], [10, 18], [14, 18], [17, 19]];
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="-2.5" y="-2.5" width="26" height="26" rx="2" fill={PAPER} stroke="rgba(14,26,43,0.25)" strokeWidth="0.6" />
      {eye(0, 0)}
      {eye(14, 0)}
      {eye(0, 14)}
      {dots.map(([a, b]) => (
        <rect key={`${a}-${b}`} x={a} y={b} width="2.2" height="2.2" fill={INK} />
      ))}
    </g>
  );
}

/** A closed tote from the front, 80 wide and 58 tall */
function Tote({ x, y, lid, label = true }: { x: number; y: number; lid: string; label?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M6 12 H74 L68 58 H12 Z" fill={SHELL} />
      <path d="M8 27 H72 M10 43 H70" stroke={RIB} strokeWidth="2" />
      <rect x="0" y="0" width="80" height="13" rx="3" fill={lid} stroke="rgba(14,26,43,0.28)" />
      {label && <QrLabel x={30.5} y={23} s={0.9} />}
    </g>
  );
}

function Phone({ x, y, turn = 0, children }: { x: number; y: number; turn?: number; children: React.ReactNode }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn} 25 46)`}>
      <rect width="50" height="92" rx="8" fill={INK} />
      <rect x="3.5" y="3.5" width="43" height="85" rx="5" fill={PAPER} />
      {children}
    </g>
  );
}

const Corners = ({ x, y, s, color }: { x: number; y: number; s: number; color: string }) => (
  <path
    d={`M${x} ${y + 7} V${y} H${x + 7} M${x + s - 7} ${y} H${x + s} V${y + 7} M${x + s} ${y + s - 7} V${y + s} H${x + s - 7} M${x + 7} ${y + s} H${x} V${y + s - 7}`}
    fill="none"
    stroke={color}
    strokeWidth="3"
    strokeLinecap="round"
    strokeLinejoin="round"
  />
);

const svg = { viewBox: "0 0 200 130", "aria-hidden": true } as const;

/** 1. A phone reading the label on a tote */
export function ScanArt({ lid, className }: { lid: string; className?: string }) {
  return (
    <svg {...svg} className={className}>
      <ellipse cx="72" cy="119" rx="62" ry="5" fill="rgba(14,26,43,0.1)" />
      <g transform="translate(8 34) scale(1.45)">
        <Tote x={0} y={0} lid={lid} />
      </g>
      {/* What the phone sees: the label, on its way to the screen */}
      <path d="M50 64 L142 38 L142 82 L50 98 Z" fill={lid} opacity="0.2" />
      <Phone x={138} y={18} turn={6}>
        <rect x="3.5" y="3.5" width="43" height="85" rx="5" fill={SHELL} />
        <QrLabel x={15.5} y={31} s={0.9} />
        <Corners x={8} y={23} s={34} color={lid} />
      </Phone>
    </svg>
  );
}

/** 2. An open tote with things in it, and the list a photo of it makes */
export function PhotoArt({ lid, className }: { lid: string; className?: string }) {
  return (
    <svg {...svg} className={className}>
      <ellipse cx="68" cy="119" rx="60" ry="5" fill="rgba(14,26,43,0.1)" />
      {/* The lid, leaning on the side */}
      <rect x="5" y="60" width="9" height="58" rx="3" fill={lid} stroke="rgba(14,26,43,0.28)" transform="rotate(8 9 118)" />
      {/* Coffee maker, towel, mug */}
      <g>
        <path d="M32 30 H60 V38 H44 V62 H60 V74 H32 Z" fill="#56657B" />
        <path d="M46 46 H60 L58 61 H48 Z" fill="#DCE6EE" stroke="#56657B" strokeWidth="1.5" />
        <rect x="66" y="42" width="24" height="34" rx="4" fill={lid} opacity="0.55" />
        <path d="M66 50 H90 M66 55 H90" stroke={PAPER} strokeWidth="2" />
        <rect x="95" y="50" width="17" height="24" rx="2.5" fill={PAPER} stroke={INK} strokeWidth="2" />
        <path d="M112 55 h4 a4 4 0 0 1 4 4 v3 a4 4 0 0 1 -4 4 h-4" fill="none" stroke={INK} strokeWidth="2" />
      </g>
      <path d="M16 66 H128 L119 118 H25 Z" fill={SHELL} />
      <rect x="13" y="62" width="118" height="8" rx="3" fill={INSIDE} />
      <path d="M20 86 H124 M22 102 H121" stroke={RIB} strokeWidth="2.5" />
      {/* The phone that took it, showing the list */}
      <Phone x={138} y={18} turn={6}>
        <rect x="8" y="9" width="34" height="22" rx="3" fill={lid} opacity="0.3" />
        <path d="M14 20 a11 8 0 0 1 22 0" fill="none" />
        <circle cx="25" cy="20.5" r="5.5" fill="none" stroke={INK} strokeWidth="2" />
        <path d="M17 13.5 H33 a3 3 0 0 1 3 3 V25 a3 3 0 0 1 -3 3 H17 a3 3 0 0 1 -3 -3 V16.5 a3 3 0 0 1 3 -3 Z" fill="none" stroke={INK} strokeWidth="2" />
        {[41, 55, 69].map((ly, i) => (
          <g key={ly}>
            <circle cx="12.5" cy={ly} r="4.5" fill={lid} />
            <path d={`M10.4 ${ly} l1.6 1.7 l2.8 -3.2`} fill="none" stroke={INK} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="21" y={ly - 2} width={[21, 15, 19][i]} height="4" rx="2" fill={GRAY} />
          </g>
        ))}
      </Phone>
    </svg>
  );
}

/** 3. A search, and the one tote it's in */
export function FindArt({ lid, className }: { lid: string; className?: string }) {
  const stack = (x: number, n: number, hit: number) =>
    Array.from({ length: n }, (_, i) => (
      <g key={`${x}-${i}`} opacity={i === hit ? 1 : 0.28} transform={`translate(${x} ${92 - i * 27}) scale(0.52 0.46)`}>
        <Tote x={0} y={0} lid={lid} label={i === hit} />
      </g>
    ));
  return (
    <svg {...svg} className={className}>
      <ellipse cx="66" cy="119" rx="60" ry="5" fill="rgba(14,26,43,0.1)" />
      {stack(18, 3, -1)}
      {stack(72, 3, 1)}
      <rect x="67" y="60" width="52" height="35" rx="6" fill="none" stroke={lid} strokeWidth="4" />
      <path d="M121 76 L140 66" stroke={lid} strokeWidth="4" strokeDasharray="1 7" strokeLinecap="round" />
      <Phone x={138} y={18} turn={6}>
        <rect x="7" y="11" width="36" height="13" rx="6.5" fill={PAPER} stroke={INK} strokeWidth="1.8" />
        <circle cx="14.5" cy="17" r="2.8" fill="none" stroke={INK} strokeWidth="1.6" />
        <path d="M16.6 19.2 l2.2 2.2" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
        <rect x="22" y="15.8" width="15" height="3.5" rx="1.75" fill={INK} />
        <rect x="7" y="31" width="36" height="30" rx="4" fill={lid} opacity="0.3" />
        <g transform="translate(13 35) scale(0.3)">
          <Tote x={0} y={0} lid={lid} label={false} />
        </g>
        <rect x="13" y="55" width="24" height="3" rx="1.5" fill={INK} />
        <rect x="7" y="67" width="36" height="4" rx="2" fill={GRAY} />
        <rect x="7" y="76" width="24" height="4" rx="2" fill={GRAY} />
      </Phone>
    </svg>
  );
}

const STEPS = [
  [ScanArt, "Scan the tote", "Every tote has its own QR code. Point your phone at it."],
  [PhotoArt, "Snap what's inside", "Take one photo before you close the lid. We write the list for you."],
  [FindArt, "Find it at the new place", "Search for the coffee maker and see which tote has it, or scan a tote to see inside without opening it."],
] as const;

/** The three steps, each with its picture */
export function PackingSteps({ lid }: { lid: string }) {
  return (
    <ol className="space-y-3">
      {STEPS.map(([Art, title, text], i) => (
        <li key={title} className="overflow-hidden rounded-[var(--r-in,14px)] bg-[var(--page,#F1F4F8)] sm:flex sm:items-center">
          <Art lid={lid} className="mx-auto block h-auto w-full max-w-[230px] px-3 pt-4 sm:mx-0 sm:w-[210px] sm:shrink-0 sm:pb-4" />
          <div className="flex gap-3 p-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--deep,#0E1A2B)] font-extrabold text-white" aria-hidden>
              {i + 1}
            </span>
            <div>
              <p className="text-lg font-extrabold leading-8">{title}</p>
              <p className="text-[#3F5068]">{text}</p>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
