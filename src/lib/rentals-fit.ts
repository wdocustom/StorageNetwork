// ═══════════════════════════════════════════════════════════════════════════
// /rentals/fit — the 20-second check for tote rental operators. Four
// one-tap questions put an operator in a stage; the result compares basic
// single-purpose tools with the integrated platform, in the order that
// matters most for that stage. Deep links (?stage=1|2|3-volume|3-network)
// skip the questions for outreach.
//
// Every claim here is what the app does today (checked against the code):
// damage charges are the operator's call with 48 hours' notice, realtor
// gifts are tote rentals, Own-Brand runs on yourname.storage-network.app
// linked from the operator's own site. Keep it that way.
// ═══════════════════════════════════════════════════════════════════════════

export type FitStage = "1" | "2" | "3-volume" | "3-network";
export const FIT_STAGES: FitStage[] = ["1", "2", "3-volume", "3-network"];

export function parseStage(v: string | string[] | null | undefined): FitStage | null {
  const s = Array.isArray(v) ? v[0] : v;
  return FIT_STAGES.includes(s as FitStage) ? (s as FitStage) : null;
}

export interface FitOption {
  key: string;
  label: string;
}
export interface FitQuestion {
  key: "booking" | "volume" | "need" | "brand";
  title: string;
  options: FitOption[];
}

export const FIT_QUESTIONS: FitQuestion[] = [
  {
    key: "booking",
    title: "How do customers book with you today?",
    options: [
      { key: "manual", label: "Text, phone, email or DMs (no website yet)" },
      { key: "website", label: "My own website with a booking or payment form" },
      { key: "volume", label: "A high-volume operation with systems in place" },
      { key: "network", label: "I run a brand or blueprint and help other operators launch" },
    ],
  },
  {
    key: "volume",
    title: "Roughly how many tote rental bookings do you do a month?",
    options: [
      { key: "0-10", label: "0 to 10" },
      { key: "10-40", label: "10 to 40" },
      { key: "40+", label: "40 to 75 or more" },
    ],
  },
  {
    key: "need",
    title: "What would make the biggest difference right now?",
    options: [
      { key: "launch", label: "Getting live with a professional booking flow and no monthly cost" },
      { key: "after", label: "Connecting what happens after checkout: tote tracking, damage protection, the customer's experience" },
      { key: "demand", label: "Local demand from realtors and homeowners already on the network" },
      { key: "turnkey", label: "Giving my blueprint buyers or affiliates a working system on day one" },
    ],
  },
  {
    key: "brand",
    title: "Do you already have your own brand and website?",
    options: [
      { key: "no", label: "Not yet. I want to get running fast" },
      { key: "yes", label: "Yes, and I want to keep them" },
      { key: "multi", label: "Yes, and I'm growing a multi-city network or blueprint" },
    ],
  },
];

export type FitAnswers = Partial<Record<FitQuestion["key"], string>>;

/** Where the answers put an operator. Networks first, then volume, then whether they have a site. */
export function stageFor(a: FitAnswers): FitStage {
  if (a.booking === "network" || a.brand === "multi" || a.need === "turnkey") return "3-network";
  if (a.booking === "volume" || a.volume === "40+") return "3-volume";
  if (a.booking === "website" || a.brand === "yes") return "2";
  return "1";
}

/** Only known question and option keys survive (for storing answers). */
export function cleanAnswers(raw: unknown): FitAnswers {
  const out: FitAnswers = {};
  if (!raw || typeof raw !== "object") return out;
  for (const q of FIT_QUESTIONS) {
    const v = (raw as Record<string, unknown>)[q.key];
    if (typeof v === "string" && q.options.some((o) => o.key === v)) out[q.key] = v;
  }
  return out;
}

export const STAGE_OPENING: Record<FitStage, { label: string; headline: string; body: string }> = {
  "1": {
    label: "Getting started",
    headline: "You're off the ground. Now turn text-and-Venmo requests into a real operation for $0 a month.",
    body: "Customers book and pay on your own booking site, sign your rental agreement and leave a card on file. You keep doing the part you're good at: delivering totes.",
  },
  "2": {
    label: "Website and booking in place",
    headline: "You already built a solid foundation with your brand and booking flow.",
    body: "Here's what changes when every tool talks to the next one, without throwing away what you built. Your website stays; your booking site links right from it.",
  },
  "3-volume": {
    label: "High volume",
    headline: "You've already proven local demand.",
    body: "At your volume, the difference isn't taking a booking. It's what happens on its own with every tote, every return and every referral.",
  },
  "3-network": {
    label: "Brand or network builder",
    headline: "You built the brand and the playbook.",
    body: "Give your buyers and affiliates a working system on day one so they actually launch, each with their own booking site under your name.",
  },
};

export type CompareKey = "scan" | "qr" | "booking" | "network";

export interface Comparison {
  key: CompareKey;
  title: string;
  basic: string;
  integrated: string[];
  /** What it needs beyond a plan, if anything */
  note?: string;
}

export const COMPARISONS: Record<CompareKey, Comparison> = {
  scan: {
    key: "scan",
    title: "Check-out and check-in that protect you from damage",
    basic: "Marking a tote out or returned by hand, taking phone photos when you remember, and chasing customers later over damaged or missing totes.",
    integrated: [
      "Scanning a tote's QR label as it goes out and as it comes back keeps a dated photo of it each time.",
      "The return photo is compared with the drop-off photo, and a tote that looks damaged is flagged for you.",
      "You decide whether to charge. The customer gets the photos and 48 hours' notice, then the damage fee from the agreement they signed comes off the card they saved at booking, with a receipt.",
    ],
    note: "Part of the Tote Manager add-on",
  },
  qr: {
    key: "qr",
    title: "One QR label: your fleet, and your customer's packing list",
    basic: "Spreadsheets, whiteboards or plain barcodes that tell you a tote number, if they're kept up to date.",
    integrated: [
      "The same label tells you what's out, which order it's on and what's due back.",
      "Customers can scan their totes to log what they packed in each one, then search it at the new place.",
      "Private by design: contents open only on the customer's own device or from their emailed link. A neighbor, a passerby or the next person who rents that tote sees nothing.",
    ],
    note: "Part of the Tote Manager add-on. Customers pay $5 per move to use the packing list.",
  },
  booking: {
    key: "booking",
    title: "Booking, agreement and card on file, connected",
    basic: "A website, a form builder, a payment link, a calendar and a PDF waiver that don't talk to each other.",
    integrated: [
      "Booking, signed rental agreement, card on file, drop-off and pickup schedule and customer emails live in one system built for your phone.",
      "It all carries into scanning and damage charges, so nothing gets entered twice.",
    ],
  },
  network: {
    key: "network",
    title: "Not a website on an island: demand from the network",
    basic: "A standalone rental site where every booking has to be found from scratch.",
    integrated: [
      "Realtor closing gifts: realtors on Storage Network send their clients tote rentals as closing gifts, and gifts in your service area come to you.",
      "Local pages and ZIP matching: city pages send movers in your area straight to your booking site.",
      "Room to grow: add a tote rack business and build and install garage racks for the customers you already serve.",
    ],
  },
};

/** The comparison, ordered for what matters most at each stage. */
export const STAGE_ORDER: Record<FitStage, CompareKey[]> = {
  "1": ["booking", "network", "scan", "qr"],
  "2": ["booking", "scan", "qr", "network"],
  "3-volume": ["scan", "qr", "network", "booking"],
  "3-network": ["booking", "network", "scan", "qr"],
};

export function comparisonsFor(stage: FitStage): Comparison[] {
  return STAGE_ORDER[stage].map((k) => COMPARISONS[k]);
}

/** Where each stage's main button goes. */
export const STAGE_CTA: Record<FitStage, { label: string; href: string } | null> = {
  "1": { label: "Start for $0/month", href: "/rentals/join?plan=own_brand&from=fit" },
  "2": { label: "Claim 50% off", href: "/rentals/join?plan=own_brand&from=fit" },
  "3-volume": { label: "Claim your area", href: "/rentals/join?plan=network&from=fit" },
  // Stage 3B: the partnering form on the page
  "3-network": null,
};
