/** @jsxRuntime automatic */
import { ImageResponse } from "next/og";
import { DESIGN_UNLOCK_PRICE_TEXT } from "@/lib/structures/design-unlock";

// ═══════════════════════════════════════════════════════════════════════════
// OG image (rendered by scripts/og-images/render.tsx) for /sheds-and-coops: the headline on the platform's navy, and a shed drawn as
// its frame (studs, top plate, rafters), the way the designer shows it.
// ═══════════════════════════════════════════════════════════════════════════

export const alt = "Design a shed or chicken coop in 3D, free. Storage Network";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const NAVY = "#0E1A2B";
const LUMBER = "#b8894a";
const INK = "#ffffff";

/** A gable wall in framing: plates, studs at 16" centers, a door opening, rafters */
function Frame() {
  const W = 400;
  const wallH = 220;
  const rise = 130;
  const stud = 12;
  const studs = Array.from({ length: 9 }, (_, i) => i * ((W - stud) / 8));
  const door = { from: 3, to: 5 };
  const rafterLen = Math.hypot(W / 2, rise);
  const angle = (Math.atan2(rise, W / 2) * 180) / Math.PI;
  return (
    <div style={{ display: "flex", position: "relative", width: W, height: wallH + rise + 24 }}>
      {/* Rafters */}
      <div style={{ position: "absolute", left: -10, top: rise + 6, width: rafterLen + 20, height: 16, background: LUMBER, transform: `rotate(-${angle}deg)`, transformOrigin: "0 50%" }} />
      <div style={{ position: "absolute", right: -10, top: rise + 6, width: rafterLen + 20, height: 16, background: LUMBER, transform: `rotate(${angle}deg)`, transformOrigin: "100% 50%" }} />
      {/* Top and bottom plates */}
      <div style={{ position: "absolute", left: 0, top: rise, width: W, height: 14, background: LUMBER }} />
      <div style={{ position: "absolute", left: 0, top: rise + wallH, width: W, height: 14, background: LUMBER }} />
      {studs.map((x, i) =>
        i > door.from && i < door.to ? null : (
          <div key={i} style={{ position: "absolute", left: x, top: rise + 14, width: stud, height: wallH - 14, background: LUMBER }} />
        ),
      )}
      {/* Door header */}
      <div style={{ position: "absolute", left: studs[door.from], top: rise + 60, width: studs[door.to] - studs[door.from] + stud, height: 24, background: "#9c7138" }} />
    </div>
  );
}

export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 80px", background: NAVY, fontFamily: "system-ui, sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 22, maxWidth: 600 }}>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 700, color: "#FFC42E" }}>Storage Network</div>
          <div style={{ display: "flex", fontSize: 66, fontWeight: 900, color: INK, lineHeight: 1.03, letterSpacing: -1 }}>Design your shed or coop in 3D, free</div>
          <div style={{ display: "flex", fontSize: 28, color: "#cbd5e1", lineHeight: 1.3 }}>Every stud and rafter drawn as you go, the materials priced. {DESIGN_UNLOCK_PRICE_TEXT} for the build guide and plans.</div>
        </div>
        <Frame />
      </div>
    ),
    { ...size },
  );
}
