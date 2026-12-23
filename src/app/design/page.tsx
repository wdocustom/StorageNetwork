import type { Metadata } from "next";
import DesignView from "./DesignView";

// ═══════════════════════════════════════════════════════════════════════════
// /design — the tote storage designer, pre-built
//
// Must not read the address: that would make every visit wait on the server.
// A link with anything the server needs (an installer, a ZIP, a saved quote:
// DESIGN_VISIT_PARAMS) is shown ./visit instead, at the same address, by the
// middleware.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "3D Tote Storage Designer | Free Configurator | Storage Network",
  description:
    "Design your custom tote storage system in 30 seconds. Free 3D configurator calculates how many 27-gallon totes fit your wall. Get instant pricing and cut lists.",
  keywords: [
    "tote storage designer",
    "3D storage configurator",
    "27 gallon tote rack",
    "garage storage calculator",
    "custom shelving planner",
    "HDX tote system",
    "basement storage design",
    "tote storage system",
    "tote storage rack",
    "tote racks",
    "tote shelving",
    "tote organizers",
    "custom storage",
    "storage design",
    "storage installation",
    "shelf system",
    "shelf installation",
    "built in storage",
    "build storage",
    "tool storage system",
  ],
  alternates: {
    canonical: "/design",
  },
  openGraph: {
    title: "Free 3D Tote Storage Designer",
    description:
      "Design your custom tote storage system in 30 seconds. See exactly how many bins fit your wall.",
    type: "website",
  },
};

export default function DesignPage() {
  return <DesignView />;
}
