// ═══════════════════════════════════════════════════════════════════════════
// /rentals/fit — "one booking, two ways" for tote rental operators. The
// operator picks where they are today (or ?stage= picks for them); one
// booking is followed through seven steps, their way today beside the same
// step on Storage Network, with a count of what they do by hand on each side.
//
// Every claim here is what the app does today (checked against the code):
// damage charges are the operator's call with 48 hours' notice, realtor
// gifts are tote rentals, Own-Brand runs on yourname.storage-network.app
// linked from the operator's own site, scanning and photos are the Tote
// Manager, included free with every plan. Keep it that way.
// ═══════════════════════════════════════════════════════════════════════════

export type FitStage = "1" | "2" | "3-volume" | "3-network";
export const FIT_STAGES: FitStage[] = ["1", "2", "3-volume", "3-network"];

export function parseStage(v: string | string[] | null | undefined): FitStage | null {
  const s = Array.isArray(v) ? v[0] : v;
  return FIT_STAGES.includes(s as FitStage) ? (s as FitStage) : null;
}

/** The one question: where are you today? */
export const STAGE_CHOICES: { stage: FitStage; title: string; detail: string }[] = [
  { stage: "1", title: "Bookings come by text or DM", detail: "No website yet" },
  { stage: "2", title: "I have my own website", detail: "With a booking or payment form" },
  { stage: "3-volume", title: "I'm busy", detail: "40 or more bookings a month" },
  { stage: "3-network", title: "I help others launch", detail: "A brand, blueprint or several cities" },
];

/** Only a known stage key survives (for storing answers). */
export function cleanAnswers(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  const s = parseStage((raw as Record<string, unknown>).stage as string);
  return s ? { stage: s } : {};
}

export const STAGE_INTRO: Record<FitStage, string> = {
  "1": "You're already getting bookings. Here's one of them, start to finish, the way you run it now and the way it runs on Storage Network.",
  "2": "You built the website and the booking form. Keep them. Here's what happens to one booking after the form, the way you run it now and on Storage Network.",
  "3-volume": "At your volume, every step below happens dozens of times a month. Here's one booking, the way you run it now and on Storage Network.",
  "3-network": "Every operator you launch will run this week dozens of times. Here's one booking, the way most start out and the way it runs on Storage Network.",
};

export interface FitStep {
  key: string;
  title: string;
  /** How it goes with basic tools. A stage-1 (text and DMs) version where it differs. */
  today: { text: string; byHand: string[] };
  todayByText?: { text: string; byHand: string[] };
  /** On Storage Network: what happens, and what's still yours to do */
  network: { text: string; byHand: string[] };
  /** Part of the Tote Manager (free with every plan) */
  toteManager?: boolean;
}

export const FIT_STEPS: FitStep[] = [
  {
    key: "booked",
    title: "A booking comes in",
    today: {
      text: "The form lands in your inbox. You copy it to your calendar, check you have enough totes, and send a payment link.",
      byHand: ["Copy it to your calendar", "Check you have the totes", "Send a payment link", "Confirm by text"],
    },
    todayByText: {
      text: "A text at 9 p.m. Back and forth on dates and how many totes, then \u201cjust Venmo me.\u201d",
      byHand: ["Answer their questions", "Work out the tote count", "Collect payment", "Put it on your calendar"],
    },
    network: {
      text: "They pick a package and dates on your booking site and pay by card. It's on your schedule and they get a confirmation email.",
      byHand: [],
    },
  },
  {
    key: "agreement",
    title: "Rental agreement and card",
    today: {
      text: "A PDF waiver by email, if you remember. No card on file if a tote comes back broken.",
      byHand: ["Send the waiver", "Chase the signature"],
    },
    network: {
      text: "They sign your rental agreement as part of booking, and the card they paid with is saved for your damaged-tote fee.",
      byHand: [],
    },
  },
  {
    key: "dropoff",
    title: "Drop-off day",
    today: {
      text: "You text the address check, count totes into the truck and hope you wrote down which ones went where.",
      byHand: ["Confirm the address", "Write down which totes went out"],
    },
    network: {
      text: "They've already sent their move details from the reminder email. You scan each tote's label as you load it: the order knows which totes it has, with a photo of each.",
      byHand: ["Scan the totes"],
    },
    toteManager: true,
  },
  {
    key: "packing",
    title: "While they pack",
    today: {
      text: "Masking tape and a marker. At the new place, they open eight totes to find the coffee maker.",
      byHand: [],
    },
    network: {
      text: "They scan a tote and list what's in it, then search it at the new place. Only they can see it: anyone else who scans that tote, including the next renter, sees nothing.",
      byHand: [],
    },
    toteManager: true,
  },
  {
    key: "pickup",
    title: "Pickup",
    today: {
      text: "A few texts to agree on a time. You count totes back in and update the spreadsheet later.",
      byHand: ["Set the pickup time", "Count totes back in", "Update the spreadsheet"],
    },
    network: {
      text: "They tap \u201cready for pickup\u201d on their booking page and you're notified. You scan each tote back in, and the return photo is compared with the drop-off photo.",
      byHand: ["Scan the totes"],
    },
    toteManager: true,
  },
  {
    key: "damage",
    title: "A tote comes back cracked",
    today: {
      text: "Which customer had it? You dig through texts, send a photo, ask them to pay for it and hope they do.",
      byHand: ["Work out who had it", "Send them photos", "Ask for payment", "Follow up"],
    },
    network: {
      text: "It's already flagged, with both photos. You choose whether to charge. They get the photos and 48 hours' notice, then the fee from the agreement they signed comes off their saved card, with a receipt.",
      byHand: ["Decide whether to charge"],
    },
    toteManager: true,
  },
  {
    key: "next",
    title: "The next booking",
    today: {
      text: "Post in the local groups again, ask happy customers for a review, and wait.",
      byHand: ["Post in local groups", "Ask for a review"],
    },
    network: {
      text: "Every customer gets a review request. Realtors on Storage Network send tote rentals as closing gifts, and the ones in your area come to you. Your city's page sends movers nearby to your booking site.",
      byHand: [],
    },
  },
];

export function todayFor(step: FitStep, stage: FitStage) {
  return stage === "1" && step.todayByText ? step.todayByText : step.today;
}

/** What the operator does by hand across the whole booking, each way. */
export function handCounts(stage: FitStage): { today: number; network: number } {
  return FIT_STEPS.reduce(
    (n, s) => ({ today: n.today + todayFor(s, stage).byHand.length, network: n.network + s.network.byHand.length }),
    { today: 0, network: 0 }
  );
}

/** Where each stage's main button goes (Stage 3B: the partnering form on the page). */
export const STAGE_CTA: Record<FitStage, { label: string; href: string } | null> = {
  "1": { label: "Start for $0 a month", href: "/rentals/join?plan=own_brand&from=fit" },
  "2": { label: "Start my booking site", href: "/rentals/join?plan=own_brand&from=fit" },
  "3-volume": { label: "Claim my city", href: "/rentals/join?plan=network&from=fit" },
  "3-network": null,
};
