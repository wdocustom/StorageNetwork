// The rack being quoted, front on and to scale: posts, rails, totes, wheels
// and top. Drawn as SVG on purpose: the page's first <canvas> is the hidden one
// photographed for the quote email.

const LID = { HDX: "#facc15", GM: "#4ade80" } as const;

export default function RackDrawing({
  cols,
  rows,
  width,
  height,
  totes,
  wheels,
  top,
  toteType,
}: {
  cols: number;
  rows: number;
  /** Inches, for the proportions */
  width: number;
  height: number;
  totes: boolean;
  wheels: boolean;
  top: boolean;
  toteType: "HDX" | "GM";
}) {
  const wheelH = wheels ? 5 : 0;
  const post = 1.5;
  const frameH = height - wheelH;
  const bay = (width - post * (cols + 1)) / cols;
  const topH = top ? 1.5 : 0;
  const tier = (frameH - topH - 2) / rows;
  const n = (v: number) => Math.round(v * 100) / 100;
  return (
    <svg viewBox={`-1 -1 ${n(width + 2)} ${n(height + 2)}`} className="mx-auto block h-44 max-w-full sm:h-56" role="img" aria-label={`Rack ${cols} wide and ${rows} high`}>
      {top && <rect x={-0.75} y={0} width={n(width + 1.5)} height={topH} rx={0.4} fill="#e8c48b" />}
      {Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => {
          const x = post + c * (bay + post);
          const y = topH + r * tier;
          const h = tier * 0.8;
          const by = y + tier - h;
          return (
            <g key={`${r}-${c}`}>
              {totes ? (
                <>
                  <path d={`M${n(x + 1)} ${n(by + 2)}h${n(bay - 2)}l${n(-bay * 0.05)} ${n(h - 2.4)}h${n(-(bay - 2) + bay * 0.1)}z`} fill="#273449" />
                  <rect x={n(x + 0.4)} y={n(by)} width={n(bay - 0.8)} height={2.2} rx={0.7} fill={LID[toteType]} />
                </>
              ) : (
                <rect x={n(x)} y={n(by + 1.2)} width={n(bay)} height={0.9} fill="#a97c46" opacity={0.7} />
              )}
            </g>
          );
        }),
      )}
      {Array.from({ length: cols + 1 }, (_, i) => (
        <rect key={i} x={n(i * (bay + post))} y={topH} width={post} height={n(frameH - topH)} fill="#d2a262" />
      ))}
      <rect x={0} y={n(frameH - 1.5)} width={n(width)} height={1.5} fill="#c08f52" />
      <rect x={0} y={topH} width={n(width)} height={1.2} fill="#c08f52" />
      {wheels &&
        [3.5, width - 3.5].map((x) => (
          <g key={x}>
            <circle cx={n(x)} cy={n(height - 2.4)} r={2.4} fill="#94a3b8" />
            <circle cx={n(x)} cy={n(height - 2.4)} r={0.8} fill="#0f172a" />
          </g>
        ))}
    </svg>
  );
}
