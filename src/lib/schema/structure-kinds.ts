// ═══════════════════════════════════════════════════════════════════════════
// /plans/sheds-and-coops/chicken-coops and /plans/sheds-and-coops/sheds — the DIY pages
// for each kind: their words, the sizes they start from, their questions and
// their JSON-LD. One source, so what search engines read is what visitors
// read. The coop numbers are the designer's own rules (rules/coop.ts).
// ═══════════════════════════════════════════════════════════════════════════

import { DESIGN_UNLOCK_CENTS, DESIGN_UNLOCK_PRICE_TEXT } from "@/lib/structures/design-unlock";
import { COOP_SPACE, HENS_PER_NEST, ROOST_PER_BIRD, RUN_SPACE } from "@/lib/structures/rules/coop";
import type { PresetId } from "@/lib/structures/presets";
import type { Faq } from "./structures";
import { STRUCTURES_PATH } from "./structures";

const BASE = "https://storage-network.app";

export type KindSlug = "chicken-coops" | "sheds";

export interface KindPage {
  slug: KindSlug;
  kind: "coop" | "shed";
  path: string;
  /** The switch between the two pages */
  tab: string;
  title: string;
  description: string;
  keywords: string[];
  h1: string;
  intro: string;
  /** Sizes to start from: each opens the designer on that design */
  sizes: { preset: PresetId; name: string; text: string }[];
  /** What to know before you build */
  know: { title: string; text: string }[];
  faq: Faq[];
}

const inside = COOP_SPACE.standard.value.design;
const run = RUN_SPACE.standard.value;
const roost = ROOST_PER_BIRD.value;
const perNest = HENS_PER_NEST.value;

export const KIND_PAGES: Record<KindSlug, KindPage> = {
  "chicken-coops": {
    slug: "chicken-coops",
    kind: "coop",
    path: `${STRUCTURES_PATH}/chicken-coops`,
    tab: "Chicken coops",
    title: "DIY chicken coop plans, designed in 3D for your flock | Storage Network",
    description: `Design your own chicken coop in 3D for free: raised, walk-in or a chicken tractor, sized for 4 to 20 hens. Nests, roosts and vents size themselves, and the materials list is priced as you go.`,
    keywords: [
      "DIY chicken coop",
      "chicken coop plans",
      "DIY chicken coop plans",
      "chicken coop designer",
      "build a chicken coop",
      "backyard chicken coop",
      "walk-in chicken coop",
      "raised chicken coop",
      "chicken tractor plans",
      "chicken coop with run",
      "chicken coop for 6 chickens",
      "chicken coop materials list",
    ],
    h1: "DIY chicken coop plans, designed around your flock",
    intro: "Say how many hens you keep and pick a style. The coop sizes itself, with the nest boxes, roost bars and vents in the right places, and you see every board of the frame and what it costs before you buy a thing.",
    sizes: [
      { preset: "coop-4x8", name: "4 × 8 raised coop", text: "4 to 6 hens. Off the ground on legs, with a lift-up nest box lid." },
      { preset: "coop-4x6-portable", name: "Chicken tractor", text: "4 to 6 hens. On skids, light enough to move to fresh grass." },
      { preset: "coop-8x8", name: "8 × 8 walk-in coop", text: "8 to 12 hens. Stand up inside to clean it and collect eggs." },
      { preset: "coop-10x12", name: "10 × 12 walk-in coop", text: "16 to 20 hens. A full-height door and room to work inside." },
    ],
    know: [
      { title: `${inside} square feet a hen inside`, text: `For standard laying hens, and ${run} square feet each in the run. Bantams need less, big breeds more: the designer adjusts for each.` },
      { title: `A nest box for every ${perNest} hens`, text: "Hens share. The nest boxes go low and dark, below the roost so nobody sleeps in them." },
      { title: `${roost} inches of roost a bird`, text: "Roost bars higher than the nests, spaced so the birds don't crowd each other." },
      { title: "Air without drafts", text: "Vents up high on more than one wall, covered in hardware cloth, not chicken wire. Predators get through chicken wire." },
    ],
    faq: [
      {
        q: "How big a chicken coop do I need?",
        a: `About ${inside} square feet of floor a standard hen inside, and ${run} square feet each in the run. Six hens need a coop of about 24 square feet, a 4 × 6 or 4 × 8. Enter your flock in the designer and it sizes the coop for you.`,
      },
      {
        q: "Raised, walk-in or chicken tractor?",
        a: "Raised coops sit on legs, keep the floor dry and give the hens shade underneath; they suit small flocks. Walk-in coops are easier to clean and fit bigger flocks. A chicken tractor is light and on skids, so you move it to fresh grass every few days.",
      },
      {
        q: "Are these real chicken coop plans I can build from?",
        a: `You see the whole frame in 3D, every stud, rafter and nest box, and a materials list priced at Home Depot. For ${DESIGN_UNLOCK_PRICE_TEXT} you get a PDF with 3D views, every size and the full list to build from. It isn't a stamped plan for a permit; check with your town before you build.`,
      },
      {
        q: "How much does it cost to build a chicken coop?",
        a: "It depends on the size, siding and roof. The designer prices the materials as you go, so you see the total change when you add a run or switch to metal roofing.",
      },
      {
        q: "Can someone build it for me?",
        a: "Yes. From the designer, find a Storage Network builder near you by ZIP and send them your coop, or send it to someone you know who builds. They price it, and you book them from the link.",
      },
    ],
  },
  sheds: {
    slug: "sheds",
    kind: "shed",
    path: `${STRUCTURES_PATH}/sheds`,
    tab: "Sheds",
    title: "DIY shed plans you design in 3D, with a priced materials list | Storage Network",
    description: `Design your own storage shed in 3D for free: 8 × 10, 10 × 12, 12 × 16 or any size, with a gable, saltbox, gambrel or lean-to roof. Every stud and rafter is drawn and the materials are priced as you go.`,
    keywords: [
      "DIY shed",
      "shed plans",
      "DIY shed plans",
      "shed designer",
      "build a shed",
      "storage shed plans",
      "8x10 shed plans",
      "10x12 shed plans",
      "12x16 shed plans",
      "gambrel shed plans",
      "lean-to shed plans",
      "shed materials list",
    ],
    h1: "DIY shed plans, drawn board by board as you design",
    intro: "Pick a size and a roof, put the doors and windows where you want them, and add a loft or a ramp. The frame redraws with every change, and the materials list counts and prices each board.",
    sizes: [
      { preset: "shed-8x10", name: "8 × 10 garden shed", text: "Garden tools, a push mower and the odds and ends." },
      { preset: "shed-10x12", name: "10 × 12 storage shed", text: "The most-built size: room for bikes, a mower and shelves." },
      { preset: "shed-12x16", name: "12 × 16 workshop", text: "A bench, power tools and double doors for big projects." },
    ],
    know: [
      { title: "Roof styles", text: "Gable sheds shed water and snow simply. Gambrel adds headroom and a loft. Saltbox and lean-to sit nicely against a fence or the house." },
      { title: "A floor that lasts", text: "Pressure-treated skids or blocks under a framed floor keep it off the wet ground. The designer sizes the joists for the span." },
      { title: "Doors that fit what goes in", text: "A riding mower needs double doors and a ramp. Headers over every door and window are sized for you." },
      { title: "Check your town first", text: "Many towns let you build small sheds without a permit, but setbacks from the property line still apply. Ask before you build." },
    ],
    faq: [
      {
        q: "What size shed should I build?",
        a: "Lay out what goes in it. An 8 × 10 holds garden tools and a push mower; a 10 × 12 adds bikes and shelves; a 12 × 16 makes a workshop. Try sizes in the designer and walk around them in 3D.",
      },
      {
        q: "Are these shed plans I can build from?",
        a: `You see the whole frame in 3D and a materials list priced at Home Depot, free. For ${DESIGN_UNLOCK_PRICE_TEXT} you get a PDF with 3D views, every size and choice, and the full list to build from. It isn't a stamped plan for a permit; check with your town before you build.`,
      },
      {
        q: "How much does it cost to build a shed?",
        a: "Materials depend on the size, siding and roof. The designer prices them as you design, so you see what a bigger door or metal roofing adds before you decide.",
      },
      {
        q: "Gable, gambrel, saltbox or lean-to?",
        a: "All four are in the designer. Switch between them and watch the frame and the price change. Gambrel gives the most room overhead; lean-to is the simplest to build.",
      },
      {
        q: "Can someone build it for me?",
        a: "Yes. From the designer, find a Storage Network builder near you by ZIP and send them your shed, or send it to someone you know who builds. They price it, and you book them from the link.",
      },
    ],
  },
};

export function kindJsonLd(page: KindPage) {
  const url = `${BASE}${page.path}`;
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: page.h1,
      url,
      description: page.description,
      keywords: page.keywords.join(", "),
      isPartOf: { "@type": "WebSite", name: "Storage Network", url: BASE },
      mainEntity: {
        "@type": "WebApplication",
        name: page.kind === "coop" ? "Chicken coop designer" : "Shed designer",
        url: `${BASE}/plans/structures?kind=${page.kind}`,
        applicationCategory: "DesignApplication",
        operatingSystem: "Any (web browser)",
        offers: [
          { "@type": "Offer", name: "Design in 3D", price: "0", priceCurrency: "USD" },
          { "@type": "Offer", name: "Unlock a design: 3D build guide, plans and share link", price: (DESIGN_UNLOCK_CENTS / 100).toFixed(2), priceCurrency: "USD" },
        ],
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: BASE },
        { "@type": "ListItem", position: 2, name: "DIY Plans", item: `${BASE}/plans` },
        { "@type": "ListItem", position: 3, name: "Sheds & Coops", item: `${BASE}${STRUCTURES_PATH}` },
        { "@type": "ListItem", position: 4, name: page.tab, item: url },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: page.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];
}
