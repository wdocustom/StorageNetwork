/** @jsxRuntime automatic */
import { ImageResponse } from "next/og";

// ═══════════════════════════════════════════════════════════════════════════
// OG image (rendered by scripts/og-images/render.tsx) for the plans hub — /plans (and plan pages without one of their
// own): the headline, the kinds of plans, and three small builds drawn in
// boxes: a tote rack, a shed, a chair. The tote rack plans have their own
// card (tote-racks/opengraph-image).
// ═══════════════════════════════════════════════════════════════════════════

export const alt = "DIY build plans: tote racks, sheds, chicken coops and more. Storage Network";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const NAVY = "#0E1A2B";
const WOOD = "#d6b27c";
const LID = "#FFC42E";

function Rack() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 8, border: `7px solid ${WOOD}`, borderRadius: 4 }}>
      {[0, 1, 2].map((r) => (
        <div key={r} style={{ display: "flex", gap: 8 }}>
          {[0, 1].map((c) => (
            <div key={c} style={{ display: "flex", width: 58, height: 46, borderRadius: 4, background: "#1f2937", borderTop: `8px solid ${LID}` }} />
          ))}
        </div>
      ))}
    </div>
  );
}

function Shed() {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div style={{ display: "flex", width: 0, height: 0, borderLeft: "100px solid transparent", borderRight: "100px solid transparent", borderBottom: `70px solid ${WOOD}` }} />
      <div style={{ display: "flex", justifyContent: "center", alignItems: "flex-end", width: 170, height: 120, border: `7px solid ${WOOD}`, borderTop: "none" }}>
        <div style={{ display: "flex", width: 52, height: 84, border: `6px solid ${WOOD}`, borderBottom: "none" }} />
      </div>
    </div>
  );
}

export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 72px", background: NAVY, fontFamily: "system-ui, -apple-system, sans-serif" }}>
        <div style={{ display: "flex", fontSize: 20, fontWeight: 800, letterSpacing: 3, color: LID }}>STORAGE NETWORK · DIY PLANS</div>
        <div style={{ display: "flex", marginTop: 18, fontSize: 68, fontWeight: 900, color: "#ffffff", lineHeight: 1.05, letterSpacing: -1, maxWidth: 760 }}>
          Build it yourself, sized to fit your space
        </div>
        <div style={{ display: "flex", marginTop: 20, fontSize: 28, color: "#C3CEDD", maxWidth: 620 }}>Tote racks · Sheds &amp; chicken coops · Outdoor builds. Design free in 3D, then get the plans.</div>
        <div style={{ position: "absolute", right: 72, bottom: 70, display: "flex", alignItems: "flex-end", gap: 36 }}>
          <Rack />
          <Shed />
        </div>
      </div>
    ),
    { ...size },
  );
}
