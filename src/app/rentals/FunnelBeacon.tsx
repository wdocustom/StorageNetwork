"use client";

import { useEffect } from "react";
import { trackFunnel } from "@/lib/rentals-funnel-client";

/** Counts the view, and taps on anything marked data-cta="…" (which button). */
export default function FunnelBeacon() {
  useEffect(() => {
    trackFunnel("rentals_view");
    const onClick = (e: MouseEvent) => {
      const cta = (e.target as Element | null)?.closest?.("[data-cta]")?.getAttribute("data-cta");
      if (cta) trackFunnel("rentals_cta_click", cta);
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);
  return null;
}
