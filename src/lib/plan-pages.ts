// ═══════════════════════════════════════════════════════════════════════════
// PUBLIC PLAN PAGES — page content for fixed-price plans, served at the
// plan's catalog URL (/plans/<category>/<slug>; components/plans/catalog)
//
// Facts come from the plan itself (private/<htmlFile>): lumber, hardware,
// tools, parts and step names. Part dimensions and the point-to-point cut
// profiles are what the buyer pays for, so they stay off the public page.
// ═══════════════════════════════════════════════════════════════════════════

import { getPlanById, type PublicPlan } from "@/lib/plans-config";
import { getItem, itemPath } from "@/lib/catalog";

export interface PlanPageStep {
  title: string;
  summary: string;
  image: string;
  imageAlt: string;
}

export interface PlanPageContent {
  slug: string;
  planId: string;
  /** <title> */
  seoTitle: string;
  metaDescription: string;
  h1: string;
  intro: string;
  keywords: string[];
  lumber: { qty: number; name: string }[];
  hardware: string[];
  tools: string[];
  parts: { name: string; qty: number; from: string }[];
  steps: PlanPageStep[];
  faqs: { question: string; answer: string }[];
}

/** Renders from the chair's 3D build guide, one per step */
const CHAIR_3D = "/images/chair-plans/3d";

const PLAN_PAGES: PlanPageContent[] = [
  {
    slug: "adirondack-chair",
    planId: "adirondack-chair",
    seoTitle: "Low Adirondack Chair Plans (2×6 Build, PDF Cut List) | Storage Network",
    metaDescription:
      "Low boy Adirondack chair plans built from five 2×6s and one 2×8: full cut list, point-to-point cut profiles with exact angles, and an interactive 3D build guide for every cut and screw. $18, instant access.",
    h1: "Low Boy Adirondack Chair Plans",
    intro:
      "A low-slung Adirondack chair built from standard dimensional lumber: five 2×6×8' boards and one 2×8×8'. The plan gives you the full cut list, point-to-point cut profiles with every mark and angle for the base, legs, arm rests and back supports, pocket-hole layouts, and an interactive 3D build guide that walks every cut and every screw, with printable plans.",
    keywords: [
      "adirondack chair plans",
      "low adirondack chair plans",
      "low boy adirondack chair plans",
      "2x6 adirondack chair plans",
      "adirondack chair plans PDF",
      "adirondack chair cut list",
      "pocket hole adirondack chair",
    ],
    lumber: [
      { qty: 5, name: "2×6 × 8' dimensional lumber" },
      { qty: 1, name: "2×8 × 8' dimensional lumber" },
    ],
    hardware: [
      '2-1/2" exterior pocket hole screws',
      '2" exterior deck screws',
      '3" exterior deck screws',
      '3-1/2" lag screws',
      "Titebond III outdoor wood glue",
    ],
    tools: ["Pocket hole jig (Kreg)", "Miter saw", "Circular saw or table saw", "Jigsaw", "Drill/driver", "Clamps", '1/4" spacer block'],
    parts: [
      { name: "Seat & back slats", qty: 6, from: "2×6" },
      { name: "Chair legs", qty: 2, from: "2×6" },
      { name: "Chair base (side rails)", qty: 2, from: "2×8" },
      { name: "Back supports", qty: 2, from: "tapered 2×6" },
      { name: "Arm rests", qty: 2, from: "ripped 2×6" },
    ],
    steps: [
      {
        title: "Cut the two bases",
        summary: "Two 38\" 2×8s with angled ends and a peak 19-1/2\" from the rear.",
        image: `${CHAIR_3D}/step-01.jpg`,
        imageAlt: "Step 1: Cutting the angled 2×8 chair base, with the marks and cut lines shown in 3D",
      },
      {
        title: "Cut the two legs",
        summary: "20-1/4\" 2×6s with parallel end cuts, 1-3/8\" in.",
        image: `${CHAIR_3D}/step-02.jpg`,
        imageAlt: "Step 2: Cutting a chair leg with parallel angled ends in the 3D guide",
      },
      {
        title: "Cut the back supports",
        summary: "17-1/2\" 2×6s tapered from 4-1/4\" to 3\", with pocket holes.",
        image: `${CHAIR_3D}/step-03.jpg`,
        imageAlt: "Step 3: Cutting a tapered back support with its pocket holes in the 3D guide",
      },
      {
        title: "Cut and shape the armrests",
        summary: "Rip to 4\", taper the back, round the front corners.",
        image: `${CHAIR_3D}/step-04.jpg`,
        imageAlt: "Step 4: Shaping an armrest with its taper, rounded front and pilot holes in the 3D guide",
      },
      {
        title: "Cut the six slats",
        summary: "Six 23-1/4\" 2×6s with pocket holes at each end.",
        image: `${CHAIR_3D}/step-05.jpg`,
        imageAlt: "Step 5: Cutting the seat and back slats with pocket holes in the 3D guide",
      },
      {
        title: "Attach the back supports",
        summary: "Glue and pocket-screw each support to its base, at the peak.",
        image: `${CHAIR_3D}/step-06.jpg`,
        imageAlt: "Step 6: Back supports pocket-screwed to the two chair bases in the 3D guide",
      },
      {
        title: "Install the back slats",
        summary: "Three slats across the supports, 1/4\" gaps.",
        image: `${CHAIR_3D}/step-07.jpg`,
        imageAlt: "Step 7: Three back slats installed with even gaps in the 3D guide",
      },
      {
        title: "Install the seat slats",
        summary: "Three slats flush with the bases' top edge.",
        image: `${CHAIR_3D}/step-08.jpg`,
        imageAlt: "Step 8: Seat slats installed flush with the top of the bases in the 3D guide",
      },
      {
        title: "Attach the legs",
        summary: "Outside the bases, feet flat, the bases running past them.",
        image: `${CHAIR_3D}/step-09.jpg`,
        imageAlt: "Step 9: Legs screwed to the outside of the chair bases in the 3D guide",
      },
      {
        title: "Add the armrests",
        summary: "On the leg tops, along the back supports, lagged to them.",
        image: `${CHAIR_3D}/step-10.jpg`,
        imageAlt: "Step 10: Armrests on the leg tops, running along the back supports, in the 3D guide",
      },
      {
        title: "Sand and finish",
        summary: "80 → 120 → 180 grit, then an exterior finish.",
        image: `${CHAIR_3D}/step-11.jpg`,
        imageAlt: "Step 11: The finished low boy Adirondack chair in the 3D guide",
      },
    ],
    faqs: [
      {
        question: "What lumber do I need for this Adirondack chair?",
        answer:
          "Five 2×6 × 8' boards and one 2×8 × 8' board of standard dimensional lumber. The 2×8 becomes the two angled side bases; the 2×6s become the slats, legs, back supports and arm rests.",
      },
      {
        question: "What tools do I need?",
        answer:
          "A pocket hole jig such as a Kreg, a miter saw, a jigsaw for the curved cuts and radii, a drill/driver, and a 1/4\" spacer block for even slat gaps.",
      },
      {
        question: "What makes this a low boy Adirondack chair?",
        answer:
          "The angled 2×8 base sets the seat low and reclined, so the chair leans back on its rear cut. It's a lounge-height chair rather than a dining-height one.",
      },
      {
        question: "What's in the plan?",
        answer:
          "A prep and master cut list with every part's quantity, lumber and dimensions; point-to-point cut profiles with exact marks for the chair base, legs, arm rests and back supports; pocket hole layout; an interactive 3D build guide that shows every cut and every screw step by step; and printable plans drawn from the same model.",
      },
      {
        question: "How do I get the plans?",
        answer:
          "Checkout is a one-time payment. You get instant access, and we email you a permanent link. If you lose it, request a new one with your purchase email on the plans page.",
      },
      {
        question: "Can I use it outdoors?",
        answer:
          "Yes. The hardware list calls for exterior pocket hole screws, exterior deck screws and Titebond III, an outdoor-rated wood glue.",
      },
    ],
  },
];

export function getPlanPage(slug: string): { page: PlanPageContent; plan: PublicPlan } | null {
  const page = PLAN_PAGES.find((p) => p.slug === slug);
  const plan = page && getPlanById(page.planId);
  return page && plan ? { page, plan } : null;
}

/** Where a plan page lives: its catalog item's URL (every plan page has one; catalog.test checks) */
function pagePath(page: PlanPageContent): string | null {
  const item = getItem(page.slug);
  return item ? itemPath(item) : null;
}

export function planPageHref(planId: string): string | null {
  const page = PLAN_PAGES.find((p) => p.planId === planId);
  return page ? pagePath(page) : null;
}
