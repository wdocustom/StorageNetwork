"use client";

import { useEffect, useRef, useState } from "react";
import { projectPoint } from "@/lib/us-map-projection";
import { NATION_OUTLINE, STATE_PATHS, US_VIEWBOX } from "@/lib/us-states-data";
import type { Market } from "@/lib/network-markets";

// ═══════════════════════════════════════════════════════════════════════════
// The network, growing out of Omaha: every market the network covers, in the
// order it joined, each on an arc from home. Plays once when scrolled into
// view; with reduced motion it's simply drawn.
// ═══════════════════════════════════════════════════════════════════════════

const { width: W, height: H } = US_VIEWBOX;
const STEP_MS = 90;
// The lower 48 sit in the middle of the projection's canvas: frame just them
const VIEW = "206 160 513 343";

export default function NetworkMap({ markets }: { markets: Market[] }) {
  const ref = useRef<SVGSVGElement>(null);
  const [play, setPlay] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setPlay(true);
          io.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const pts = markets
    .map((m) => {
      const p = projectPoint(m.lng, m.lat, W, H);
      // Rounded: server and browser math can differ in the last digit (hydration)
      return p ? { ...m, x: Math.round(p[0] * 10) / 10, y: Math.round(p[1] * 10) / 10 } : null;
    })
    .filter((p): p is Market & { x: number; y: number } => p !== null);
  const home = pts[0];

  return (
    <svg
      ref={ref}
      viewBox={VIEW}
      data-play={play ? "" : undefined}
      className="network-map h-auto w-full"
      role="img"
      aria-label={`Map of the ${pts.length} markets Storage Network covers, starting from Omaha`}
    >
      <style>{`
        .network-map .nm-arc, .network-map .nm-pin { opacity: 0; }
        .network-map[data-play] .nm-arc { animation: nm-in 500ms ease-out forwards; }
        .network-map[data-play] .nm-pin { animation: nm-pop 420ms cubic-bezier(.3,1.6,.5,1) forwards; transform-box: fill-box; transform-origin: center; }
        @keyframes nm-in { to { opacity: 1; } }
        @keyframes nm-pop { from { opacity: 0; transform: scale(0); } to { opacity: 1; transform: scale(1); } }
        @media (prefers-reduced-motion: reduce) {
          .network-map .nm-arc, .network-map .nm-pin { opacity: 1; animation: none !important; }
        }
      `}</style>
      <path d={NATION_OUTLINE} fill="#15243A" />
      {Object.entries(STATE_PATHS).map(([code, d]) => (
        <path
          key={code}
          d={d}
          fill={code === "NE" ? "rgba(255,196,46,0.28)" : "#15243A"}
          stroke={code === "NE" ? "#FFC42E" : "#2A3D5E"}
          strokeWidth={code === "NE" ? 1 : 0.5}
        />
      ))}
      {home &&
        pts.slice(1).map((p, i) => {
          // A gentle arc from Omaha, bowed upward
          const mx = (home.x + p.x) / 2;
          const my = Math.round(((home.y + p.y) / 2 - Math.hypot(p.x - home.x, p.y - home.y) * 0.22) * 10) / 10;
          return (
            <path
              key={`a-${p.name}-${p.state}`}
              className="nm-arc"
              style={{ animationDelay: `${(i + 1) * STEP_MS}ms` }}
              d={`M${home.x},${home.y} Q${mx},${my} ${p.x},${p.y}`}
              fill="none"
              stroke="#FFC42E"
              strokeOpacity="0.55"
              strokeWidth="0.9"
              strokeDasharray="2.5 3"
            />
          );
        })}
      {pts.map((p, i) => (
        <g key={`p-${p.name}-${p.state}`} className="nm-pin" style={{ animationDelay: `${i * STEP_MS + 200}ms` }}>
          <circle cx={p.x} cy={p.y} r={i === 0 ? 5.5 : 3.4} fill="#FFC42E" stroke="#0E1A2B" strokeWidth="1.2" />
          {i === 0 && <circle cx={p.x} cy={p.y} r="10" fill="none" stroke="#FFC42E" strokeWidth="1" strokeOpacity="0.6" />}
        </g>
      ))}
      {home && (
        <g className="nm-pin">
          <rect x={home.x - 22} y={home.y - 29} width="44" height="15" rx="7.5" fill="#FFC42E" />
          <text x={home.x} y={home.y - 18.2} textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#0E1A2B">
            Omaha
          </text>
        </g>
      )}
    </svg>
  );
}
