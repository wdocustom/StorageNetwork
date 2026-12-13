// ═══════════════════════════════════════════════════════════════════════════
// DIY plan categories — /plans/<slug> once the hub ships.
// A category with no published items is hidden from the hub (lib/catalog).
// ═══════════════════════════════════════════════════════════════════════════

import type { Category } from "@/lib/catalog/types";

export const CATEGORIES: Category[] = [
  {
    slug: "tote-racks",
    name: "Tote Racks",
    blurb: "27-gallon and mini tote racks, designed to fit your wall",
    order: 1,
    seo: {
      title: "DIY Tote Rack Plans: Design Any Size in 3D | Storage Network",
      description: "Tote rack plans for 27-gallon and 6.5 qt mini totes. Design one that fits your wall free in 3D, see the material cost, then get the cut list, 3D build guide and PDF.",
    },
    installable: true,
  },
  {
    slug: "sheds-and-coops",
    name: "Sheds & Coops",
    blurb: "Garden sheds, workshops and chicken coops",
    order: 2,
    seo: {
      title: "DIY Shed & Chicken Coop Plans: Design in 3D | Storage Network",
      description: "Shed and chicken coop plans you size yourself in 3D, with every stud, rafter and sheet priced. Unlock a design for its 3D build guide, cut list and PDF.",
    },
    installable: true,
  },
  {
    slug: "garage-storage",
    name: "Garage & Storage",
    blurb: "Racks and shelving for garages, basements and closets",
    order: 3,
    seo: {
      title: "DIY Garage Storage Plans | Storage Network",
      description: "DIY garage and basement storage plans: tote racks, shelving and more, designed in 3D with the material cost up front.",
    },
    installable: true,
  },
  {
    slug: "workbenches-and-shop",
    name: "Workbenches & Shop",
    blurb: "Workbenches, jigs and shop builds",
    order: 4,
    seo: {
      title: "DIY Workbench & Shop Jig Plans | Storage Network",
      description: "Workbench and shop jig plans with cut lists, step-by-step guides and printable PDFs.",
    },
    installable: false,
  },
  {
    slug: "outdoor",
    name: "Outdoor",
    blurb: "Chairs, planters and backyard builds",
    order: 5,
    seo: {
      title: "DIY Outdoor Furniture Plans | Storage Network",
      description: "Outdoor and backyard build plans: Adirondack chairs and more, with full cut lists and step-by-step guides.",
    },
    installable: false,
  },
];
