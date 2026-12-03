// The Business Blueprint: a leveled playbook for a new tote rental business.
// Each level is a stage of the business, in the order an owner needs it;
// each step is one thing to do. Steps the dashboard can see for itself
// (packages, card payments, first booking…) check themselves off; the rest
// the owner checks. Every step done stacks a tote on their pyramid.

export const BLUEPRINT_PRICE_CENTS = 5900;
/** Limited time: the Blueprint is free. */
export const BLUEPRINT_FREE = true;

/** What the dashboard knows, for steps that check themselves off. */
export interface BlueprintFacts {
  serviceArea: boolean;
  extras: boolean;
  discountCode: boolean;
  partnerCodes: boolean;
  legalName: boolean;
  agreementSaved: boolean;
  cardPayments: boolean;
  brand: boolean;
  faqOrLinks: boolean;
  timeWindows: boolean;
  live: boolean;
  firstBooking: boolean;
  googleProfile: boolean;
  instagram: boolean;
  firstReview: boolean;
  toteManager: boolean;
  realtorGifts: boolean;
}

export type DashTab = "bookings" | "packages" | "totes" | "reviews" | "gifts" | "business";

export interface BlueprintStep {
  id: string;
  title: string;
  /** Why it matters, one line */
  why: string;
  /** How to do it */
  how: string[];
  /** Checks itself off from the dashboard */
  auto?: keyof BlueprintFacts;
  /** Where in the dashboard to do it */
  go?: { tab: DashTab; label: string };
  /** A small calculator inside the step */
  tool?: "payback";
}

export interface BlueprintLevel {
  id: string;
  title: string;
  /** What finishing it makes you */
  rank: string;
  goal: string;
  steps: BlueprintStep[];
}

export const BLUEPRINT: BlueprintLevel[] = [
  {
    id: "model",
    title: "The business model",
    rank: "Rookie",
    goal: "Know where the money comes from before you spend any.",
    steps: [
      {
        id: "bm-lines",
        title: "Know your three ways to earn",
        why: "Packages pay the bills. Extras and partners are where the margin grows.",
        how: [
          "Moves: a package of totes for a set number of days. This is your volume.",
          "Extras: extra weeks, more totes, dollies, out-of-town delivery. Same trip, more revenue.",
          "Partners: realtors, apartments, schools and movers who send you moves again and again.",
        ],
      },
      {
        id: "bm-payback",
        title: "Work out how fast a tote pays for itself",
        why: "Every tote is a small investment. Know when it starts earning.",
        how: [
          "Add up what one tote really costs you: the tote, its label, and its share of dollies and zip ties.",
          "Divide a package price by the totes in it to get what one tote earns per rental.",
          "Use the calculator below. Anything past the payback point is profit on that tote.",
        ],
        tool: "payback",
      },
      {
        id: "bm-area",
        title: "Set your service area",
        why: "A tight area means more moves per drive and fewer empty miles.",
        how: ["Start with the ZIP codes you can reach in about 30 minutes.", "Grow it once your days are full."],
        auto: "serviceArea",
        go: { tab: "business", label: "Set service area" },
      },
      {
        id: "bm-fleet",
        title: "Decide your first fleet",
        why: "Too few totes and you turn away moves. Too many and cash sits on a shelf.",
        how: [
          "Plan for two or three moves out at the same time, plus a spare set for overlap and repairs.",
          "Buy one tote model so lids, stacking and labels always match.",
          "Add more when you start turning down dates, not before.",
        ],
      },
    ],
  },
  {
    id: "setup",
    title: "Set up your business",
    rank: "Founder",
    goal: "Make it official, in the order each step needs the last.",
    steps: [
      {
        id: "su-name",
        title: "Pick a name and check it's free",
        why: "Changing names later means new signs, labels and links.",
        how: ["Search your state's business registry for the name.", "Check that the Instagram handle and a web domain are free too."],
      },
      {
        id: "su-llc",
        title: "Form your LLC",
        why: "It keeps business debts and claims separate from your personal things.",
        how: ["File with your state's Secretary of State (or its equivalent).", "Most states need a registered agent; you can be your own."],
      },
      {
        id: "su-ein",
        title: "Get an EIN",
        why: "The business's tax ID. Banks and Stripe ask for it.",
        how: ["Apply on the IRS website. It's free and takes minutes.", "Never pay a third party for an EIN."],
      },
      {
        id: "su-bank",
        title: "Open a business bank account",
        why: "Mixing personal and business money is the fastest way to weaken your LLC's protection.",
        how: ["Bring your LLC papers and EIN.", "Send every payout to this account and pay every business cost from it."],
      },
      {
        id: "su-insurance",
        title: "Get insured",
        why: "One accident without the right policy can cost more than a year of bookings.",
        how: [
          "General liability, for injuries and damage at a customer's home.",
          "Commercial auto: personal auto policies often exclude business use.",
          "Ask your agent directly whether delivering rented equipment is covered.",
        ],
      },
      {
        id: "su-local",
        title: "Check local licenses",
        why: "Some cities and counties want a business license before you operate.",
        how: ["Search your city's and county's business license pages.", "Ask whether you need a sales tax permit for rentals (see Level 3)."],
      },
    ],
  },
  {
    id: "taxes",
    title: "Taxes and books",
    rank: "Bookkeeper",
    goal: "No surprises in April. Keep the LLC's protection intact.",
    steps: [
      {
        id: "tx-setaside",
        title: "Set aside part of every payout",
        why: "Taxes aren't taken out for you. Saving as you go means you're never short.",
        how: ["Move a fixed share of each payout to a separate savings account.", "Ask an accountant what share fits your state and income."],
      },
      {
        id: "tx-quarterly",
        title: "Put estimated tax dates on your calendar",
        why: "Self-employed income usually means paying federal tax four times a year.",
        how: ["Federal estimated payments are usually due mid-April, mid-June, mid-September and mid-January.", "Check whether your state has its own."],
      },
      {
        id: "tx-deductions",
        title: "Track what you can deduct",
        why: "Every receipt you keep lowers the tax you owe.",
        how: ["Totes, labels, dollies, insurance, software, your phone's business share.", "Keep a mileage log for every drop-off and pickup."],
      },
      {
        id: "tx-books",
        title: "Keep your books monthly",
        why: "Ten minutes a month beats a weekend of shoeboxes in April.",
        how: ["Use bookkeeping software or a simple spreadsheet.", "Match every bank transaction to a booking or a receipt each month."],
      },
      {
        id: "tx-salestax",
        title: "Find out if rentals are taxed in your state",
        why: "Some states charge sales tax on equipment rentals. Others don't.",
        how: ["Check your state revenue department's page on rentals and leases.", "If it applies, build it into your prices or collect it."],
      },
    ],
  },
  {
    id: "pricing",
    title: "Pricing",
    rank: "Strategist",
    goal: "Price so early customers don't lock you into a number you can't raise.",
    steps: [
      {
        id: "pr-research",
        title: "Price-check your market",
        why: "Customers compare you with buying boxes and with other rental companies.",
        how: ["Look up other tote rental prices near you.", "Price a pack of boxes, tape and wrap for the same size move."],
      },
      {
        id: "pr-packages",
        title: "Set your packages",
        why: "Two to four clear sizes make choosing easy.",
        how: ["Size them by home: studio, two bedroom, family home.", "Offer one and two week options. Mark your best value as Most popular."],
        go: { tab: "packages", label: "Edit packages" },
      },
      {
        id: "pr-extras",
        title: "Add extras at checkout",
        why: "An extra week or a dolly costs you almost nothing and adds to every order.",
        how: ["Start with an extra week, 10 more totes and a dolly."],
        auto: "extras",
        go: { tab: "packages", label: "Add extras" },
      },
      {
        id: "pr-room",
        title: "Launch with a code, not a low price",
        why: "A discount code ends when you want it to. A low price is hard to raise.",
        how: ["Create a launch code like OPENING20 with an end date.", "Keep your listed prices where you want them long term."],
        auto: "discountCode",
        go: { tab: "packages", label: "Create a code" },
      },
    ],
  },
  {
    id: "agreement",
    title: "Agreements and payments",
    rank: "Pro",
    goal: "Have it in writing, and get paid, before your first delivery.",
    steps: [
      {
        id: "ag-legal",
        title: "Put your legal name on your agreement",
        why: "The agreement customers sign should name the business that's protected.",
        how: ["Use the exact LLC name from your state filing.", "Add the county where disputes would go."],
        auto: "legalName",
        go: { tab: "business", label: "Open agreement" },
      },
      {
        id: "ag-terms",
        title: "Set your fees and cancellation policy",
        why: "Late, damaged and missing totes happen. Decide the rules before they do.",
        how: ["Set the extra week, damaged and missing tote fees.", "Pick how far ahead a cancellation gets a full refund."],
        auto: "agreementSaved",
        go: { tab: "business", label: "Set terms" },
      },
      {
        id: "ag-payments",
        title: "Turn on card payments",
        why: "Paid at booking means no chasing, and a card on file for late fees.",
        how: ["Connect Stripe from the Business tab. Money goes to your own account."],
        auto: "cardPayments",
        go: { tab: "business", label: "Turn on payments" },
      },
      {
        id: "ag-damage",
        title: "Plan how you'll handle damage",
        why: "Fair, quick and documented keeps customers and reviews on your side.",
        how: ["Photo any damage at pickup, before you load.", "Send the photo with the charge, and point to the fee in the signed agreement."],
      },
    ],
  },
  {
    id: "launch",
    title: "Open for business",
    rank: "Open for business",
    goal: "A booking site customers trust, live, with your first booking on it.",
    steps: [
      {
        id: "ls-brand",
        title: "Add your logo and color",
        why: "Your totes, labels and site should look like one business.",
        how: ["Tap your avatar on the dashboard to upload a logo."],
        auto: "brand",
        go: { tab: "business", label: "Edit brand" },
      },
      {
        id: "ls-windows",
        title: "Set delivery and pickup times",
        why: "Customers plan their day around you. Windows make that easy.",
        how: ["Offer two or three windows you can always hit, like 8–11 AM and 2–5 PM."],
        auto: "timeWindows",
        go: { tab: "packages", label: "Set times" },
      },
      {
        id: "ls-faq",
        title: "Add your links and questions",
        why: "Answering questions on the page means more people book without calling.",
        how: ["Add your Instagram and Google links.", "Add anything people ask you often."],
        auto: "faqOrLinks",
        go: { tab: "business", label: "Add links" },
      },
      {
        id: "ls-live",
        title: "Go live",
        why: "Your site starts taking bookings.",
        how: ["Finish your setup checklist, then go live from the dashboard."],
        auto: "live",
        go: { tab: "bookings", label: "Go live" },
      },
      {
        id: "ls-first",
        title: "Get your first booking",
        why: "The first one is the hardest. Ask friends, family and your own network.",
        how: ["Share your booking link everywhere you already are.", "Offer a launch code to the first ten customers."],
        auto: "firstBooking",
      },
    ],
  },
  {
    id: "operations",
    title: "Day-to-day operations",
    rank: "Operator",
    goal: "Routines that keep a growing fleet clean, counted and on time.",
    steps: [
      {
        id: "op-inspect",
        title: "Inspect and count at every pickup",
        why: "Missing and broken totes are found at pickup or not at all.",
        how: ["Count before you leave the curb.", "Check for cracked lids and handles. Photo anything damaged."],
      },
      {
        id: "op-clean",
        title: "Clean the same day",
        why: "A dirty tote is a bad review. A routine makes it quick.",
        how: ["Empty, wipe or rinse, dry fully, then stack.", "Set aside anything that needs repair."],
      },
      {
        id: "op-track",
        title: "Track every tote",
        why: "Know which totes are out, where, and with whom.",
        how: ["Label every tote with a QR code and scan it out on each order."],
        auto: "toteManager",
        go: { tab: "totes", label: "Open tote manager" },
      },
      {
        id: "op-route",
        title: "Batch your routes",
        why: "Fewer miles per move is the cheapest raise you'll ever get.",
        how: ["Group drop-offs and pickups by area and time window.", "Pick up early from customers who tap Ready for pickup."],
      },
    ],
  },
  {
    id: "marketing",
    title: "Marketing and local presence",
    rank: "Local name",
    goal: "Be the name people find and recommend.",
    steps: [
      {
        id: "mk-google",
        title: "Set up your Google Business Profile",
        why: "It's where people search “tote rental near me” and read reviews.",
        how: ["Create or claim your profile on Google.", "Add the review link to your booking site."],
        auto: "googleProfile",
        go: { tab: "business", label: "Add Google link" },
      },
      {
        id: "mk-insta",
        title: "Show your totes on Instagram",
        why: "Stacked totes and happy moves are made for photos.",
        how: ["Post every delivery (with permission).", "Add your handle to your booking site."],
        auto: "instagram",
        go: { tab: "business", label: "Add Instagram" },
      },
      {
        id: "mk-print",
        title: "Print your marketing kit",
        why: "Flyers and QR labels turn every drop-off into an ad.",
        how: ["Print the flyers and QR codes from your dashboard.", "Leave a flyer at every delivery and every partner's office."],
      },
      {
        id: "mk-review",
        title: "Get your first review",
        why: "Reviews are what new customers trust most.",
        how: ["Customers are asked for a review when they're ready for pickup.", "Ask in person too, at pickup."],
        auto: "firstReview",
        go: { tab: "reviews", label: "See reviews" },
      },
    ],
  },
  {
    id: "realtors",
    title: "Realtors and property managers",
    rank: "Connector",
    goal: "Relationships that send you moves every month. Apartments first.",
    steps: [
      {
        id: "rp-list",
        title: "List 20 people who see moves first",
        why: "Agents, leasing offices and property managers know about moves weeks ahead.",
        how: ["Start with apartment complexes: they have move-ins and move-outs every month.", "Add the agents with the most listings in your area."],
      },
      {
        id: "rp-gifts",
        title: "Turn on realtor gifts",
        why: "Realtors can gift a move to their clients, and you deliver it.",
        how: ["Opt in from the Gifts tab."],
        auto: "realtorGifts",
        go: { tab: "gifts", label: "Open gifts" },
      },
      {
        id: "rp-codes",
        title: "Give each partner their own code",
        why: "A code per partner shows exactly who sends you business.",
        how: ["Make codes like SMITHREALTY10.", "Check each code's uses, and thank your top partners."],
        auto: "partnerCodes",
        go: { tab: "packages", label: "Create codes" },
      },
      {
        id: "rp-visit",
        title: "Visit five leasing offices",
        why: "A face, a flyer and a code beats any email.",
        how: ["Bring a tote, flyers and their code.", "Ask what their residents struggle with on move day."],
      },
    ],
  },
  {
    id: "campus",
    title: "Campus and institutions",
    rank: "Campus pro",
    goal: "Big, predictable move seasons, booked months ahead.",
    steps: [
      {
        id: "cp-dates",
        title: "Find move-in and move-out dates",
        why: "Campus moves come in waves. Know them a season early.",
        how: ["Look up the housing calendars for colleges near you.", "Mark the move-out weeks; those book up first."],
      },
      {
        id: "cp-housing",
        title: "Reach out to housing offices early",
        why: "Schools plan move-out months ahead. Be in the plan.",
        how: ["Contact residence life a few months before move-out.", "Ask to be listed as a move-out resource."],
      },
      {
        id: "cp-semester",
        title: "Offer a semester-length rental",
        why: "Students heading home for the summer need totes for longer.",
        how: ["Add an extra that adds weeks, priced for the whole summer."],
        go: { tab: "packages", label: "Add an extra" },
      },
      {
        id: "cp-employers",
        title: "Talk to employers that relocate people",
        why: "Hospitals, bases and large employers move people all year.",
        how: ["Ask HR or relocation teams if they recommend moving services."],
      },
    ],
  },
  {
    id: "partners",
    title: "Local business partners",
    rank: "Network builder",
    goal: "Referrals that keep bookings steady between moving seasons.",
    steps: [
      {
        id: "lb-movers",
        title: "Partner with moving companies",
        why: "Many movers don't sell boxes. You fill that gap.",
        how: ["Offer their customers a code.", "Offer to refer your customers who need muscle."],
      },
      {
        id: "lb-storage",
        title: "Partner with storage facilities",
        why: "Everyone renting a unit is packing something.",
        how: ["Leave flyers at the front desk.", "Offer a code for their tenants."],
      },
      {
        id: "lb-services",
        title: "Swap referrals with home services",
        why: "Cleaners, junk removal and stagers all meet people mid-move.",
        how: ["Trade flyers and codes.", "Send them your customers too. Referrals go both ways."],
      },
    ],
  },
  {
    id: "mistakes",
    title: "First-year mistakes to avoid",
    rank: "Veteran",
    goal: "The expensive lessons, learned the cheap way.",
    steps: [
      {
        id: "mx-insurance",
        title: "Re-read your insurance exclusions",
        why: "The gap is usually exactly the risk that matters: business use of your vehicle.",
        how: ["Ask your agent in writing: am I covered while delivering rented equipment?"],
      },
      {
        id: "mx-workers",
        title: "Learn employee vs contractor rules before hiring",
        why: "Calling an employee a contractor gets expensive after an audit.",
        how: ["Read your state's and the IRS's guidance on worker classification.", "Ask an accountant before your first hire."],
      },
      {
        id: "mx-underprice",
        title: "Don't race to the bottom",
        why: "Being the cheapest leaves nothing for replacing totes or paying yourself.",
        how: ["When you're booked out, raise prices before you buy more totes."],
      },
      {
        id: "mx-reserve",
        title: "Keep a replacement fund",
        why: "Totes break and go missing. Plan for it.",
        how: ["Set aside a little from every booking for replacements."],
      },
    ],
  },
  {
    id: "growth",
    title: "The growth path",
    rank: "Tycoon",
    goal: "From one set of totes to a second vehicle and a driver.",
    steps: [
      {
        id: "gr-fleet",
        title: "Add totes when you turn down dates",
        why: "Turned-away moves are the clearest sign you need more totes.",
        how: ["Keep a note of every date you couldn't take."],
      },
      {
        id: "gr-vehicle",
        title: "Add a second vehicle or trailer",
        why: "When drive time, not totes, is what limits you.",
        how: ["Run the numbers on a trailer before a second vehicle."],
      },
      {
        id: "gr-hire",
        title: "Hire your first driver",
        why: "Your time is worth more selling and partnering than driving.",
        how: ["Write down your routines first, so someone else can follow them.", "See Level 12 on classification before you hire."],
      },
      {
        id: "gr-expand",
        title: "Grow your service area",
        why: "More ZIP codes, more moves, once your days are full.",
        how: ["Add the next ring of ZIP codes.", "Or start a second city site."],
        go: { tab: "business", label: "Grow service area" },
      },
    ],
  },
];

export const BLUEPRINT_STEPS = BLUEPRINT.flatMap((l) => l.steps);
export const STEP_XP = 100;

/** Which steps are done: checked by the owner, or seen by the dashboard. */
export function doneSteps(checked: string[], facts: BlueprintFacts | null): Set<string> {
  const done = new Set<string>();
  for (const s of BLUEPRINT_STEPS) {
    if (s.auto ? !!facts?.[s.auto] : checked.includes(s.id)) done.add(s.id);
  }
  return done;
}

/** Their rank: the last level they finished. */
export function rankFor(done: Set<string>): { rank: string; levelsDone: number; current: BlueprintLevel | null } {
  let levelsDone = 0;
  let rank = "New owner";
  for (const l of BLUEPRINT) {
    if (l.steps.every((s) => done.has(s.id))) {
      levelsDone++;
      rank = l.rank;
    }
  }
  const current = BLUEPRINT.find((l) => !l.steps.every((s) => done.has(s.id))) ?? null;
  return { rank, levelsDone, current };
}

/** Rows for a pyramid of `total` totes, bottom row first: 55 → 10, 9, … 1. */
export function pyramidRows(total: number): number[] {
  let w = 1;
  while ((w * (w + 1)) / 2 < total) w++;
  const rows: number[] = [];
  let left = total;
  for (let r = w; r >= 1 && left > 0; r--) {
    const n = Math.min(r, left);
    rows.push(n);
    left -= n;
  }
  return rows;
}

/** How many rentals it takes for one tote to pay for itself. */
export function paybackRentals(toteCostCents: number, packagePriceCents: number, totesInPackage: number): number | null {
  if (toteCostCents <= 0 || packagePriceCents <= 0 || totesInPackage <= 0) return null;
  return Math.ceil(toteCostCents / (packagePriceCents / totesInPackage));
}
