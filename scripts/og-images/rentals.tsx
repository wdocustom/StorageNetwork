/** @jsxRuntime automatic */
import { ImageResponse } from "next/og";
import { TOTE_BUSINESS_PLANS, formatCents } from "@/lib/tote-business";

// ═══════════════════════════════════════════════════════════════════════════
// OG image (rendered by scripts/og-images/render.tsx) for /rentals (and the pages under it that don't set their own)
//
// The 1200×630 card shown when the page is shared on Instagram, Facebook,
// iMessage, Slack…: the page's own headline, what's handled, the starting
// price, and a stack of totes. Drawn in the page's navy and yellow.
//
// Only lasting facts: link previews are cached for weeks, so the intro
// offer (a limited number of spots) stays off the card.
// ═══════════════════════════════════════════════════════════════════════════

export const alt = "Start a tote rental business on Storage Network: we do the busywork, you deliver totes.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const NAVY = "#0E1A2B";
const YELLOW = "#FFC42E";
const fromCents = Math.min(TOTE_BUSINESS_PLANS.network.priceCents, TOTE_BUSINESS_PLANS.own_brand.priceCents);

/** A 27-gallon tote, side on: dark body, yellow lid */
function Tote({ width }: { width: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width, alignItems: "center" }}>
      <div style={{ display: "flex", width, height: 20, background: YELLOW, borderRadius: 5 }} />
      <div
        style={{
          display: "flex",
          width: width - 16,
          height: 74,
          background: "#1f2937",
          borderBottomLeftRadius: 8,
          borderBottomRightRadius: 8,
          borderLeft: "2px solid #334155",
          borderRight: "2px solid #334155",
          borderBottom: "2px solid #334155",
        }}
      />
    </div>
  );
}

function Stack() {
  // Rows of totes, narrowing to the top, as they're stacked for delivery
  const rows = [1, 2, 3];
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
      {rows.map((n) => (
        <div key={n} style={{ display: "flex", gap: 10 }}>
          {Array.from({ length: n }, (_, i) => (
            <Tote key={i} width={128} />
          ))}
        </div>
      ))}
    </div>
  );
}

export default function OgImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 72px",
          background: `linear-gradient(135deg, ${NAVY} 0%, #0a1422 60%, #13243a 100%)`,
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 22, maxWidth: 640 }}>
          <div style={{ display: "flex", fontSize: 20, fontWeight: 800, letterSpacing: 3, color: YELLOW }}>STORAGE NETWORK · TOTE RENTALS</div>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 70, fontWeight: 900, color: "#ffffff", lineHeight: 1.02, letterSpacing: -1 }}>
            <div style={{ display: "flex" }}>We do the busywork.</div>
            <div style={{ display: "flex", color: YELLOW }}>You deliver totes.</div>
          </div>
          <div style={{ display: "flex", fontSize: 27, color: "#C3CEDD", lineHeight: 1.3 }}>
            Start a tote rental business. Booking site, payments, scheduling and marketing: handled.
          </div>
          <div style={{ display: "flex", gap: 14, marginTop: 6 }}>
            <div style={{ display: "flex", background: YELLOW, borderRadius: 12, padding: "12px 24px", fontSize: 24, fontWeight: 900, color: NAVY }}>
              From {formatCents(fromCents)}/mo
            </div>
            <div
              style={{
                display: "flex",
                border: `2px solid ${YELLOW}80`,
                borderRadius: 12,
                padding: "12px 24px",
                fontSize: 24,
                fontWeight: 900,
                color: YELLOW,
              }}
            >
              No contract · No setup fee
            </div>
          </div>
        </div>
        <Stack />
      </div>
    ),
    { ...size },
  );
}
