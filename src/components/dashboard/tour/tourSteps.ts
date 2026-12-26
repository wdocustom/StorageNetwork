// ═══════════════════════════════════════════════════════════════════════════
// Installer dashboard tour: the steps.
//
// Ported from the BreakAway HQ walkthrough. Two rules carry over:
//   1. Every step points at a real, already-existing control through a
//      `data-tour="..."` attribute at its call site. The tour never draws a
//      fake UI to point at.
//   2. Nothing has to be finished. A step only asks the installer to reach
//      the real entry point (tap the gear, tap Quote), never to save a price
//      or send a quote.
//
// tourSteps.test.ts checks that every `target` below still exists as a
// data-tour somewhere in src/, so renaming a
// target without updating this list fails the build instead of stalling the
// tour.
// ═══════════════════════════════════════════════════════════════════════════

export interface TourStep {
  id: string;
  title: string;
  body: string;
  /** data-tour value of the element to highlight; null for a centred card. */
  target: string | null;
  /**
   * "tap": moves on when the installer taps the real element (which still
   * does its normal job: copies, opens, navigates).
   * "next": moves on with a Next button in the card.
   */
  advance: "tap" | "next";
  /** Pathname the target lives on. Omitted: any page (the tab bar). */
  route?: string;
  /** Shown instead of `body` when the target isn't on screen for this installer. */
  missingBody?: string;
  /** Skip this step silently when its target isn't on screen. */
  skipIfMissing?: boolean;
  /** The step that ends the tour with a Finish button. */
  last?: boolean;
}

export const INSTALLER_TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    title: "Quick tour",
    body: "Two minutes: your link, your prices, your profile, and where quotes and jobs live. You tap the real buttons as we go. Nothing gets sent or changed.",
    target: null,
    advance: "next",
    route: "/dashboard",
  },
  {
    id: "share-link",
    title: "Copy your link",
    body: "Tap Copy. This is your booking link: your profile page, where customers see your work and design a rack at your prices. Paste it in Facebook posts, texts and your bio.",
    missingBody:
      "Your booking link is your profile page, where customers see your work and design a rack at your prices. Copy it here on Today any time.",
    target: "share-link",
    advance: "tap",
    route: "/dashboard",
  },
  {
    id: "setup-checklist",
    title: "Your setup checklist",
    body: "The few things that get most installers their first job. It ticks itself off as you do them.",
    target: "setup-checklist",
    advance: "next",
    route: "/dashboard",
    skipIfMissing: true,
  },
  {
    id: "settings",
    title: "Settings",
    body: "Your photo, address, prices and payouts all live in Settings. Tap the gear.",
    target: "settings",
    advance: "tap",
    route: "/dashboard",
  },
  {
    id: "profile-photo",
    title: "Add your photo",
    body: "Tap the circle to add a photo or your logo. It's the face on your page, your quotes and your QR code.",
    target: "profile-photo",
    advance: "next",
    route: "/dashboard/profile",
  },
  {
    id: "custom-pricing",
    title: "Your prices",
    body: "What you charge for each slot, tote and add-on. These fill in every quote you build and your customers' design page. Anything you leave alone uses the standard price.",
    target: "custom-pricing",
    advance: "next",
    route: "/dashboard/profile",
  },
  {
    id: "profile-details",
    title: "Your business details",
    body: "Your name, phone and address. Your address sets delivery distances, and customers need your city and state to find you.",
    target: "profile-details",
    advance: "next",
    route: "/dashboard/profile",
  },
  {
    id: "service-area",
    title: "Service area",
    body: "Your home ZIP and how far you'll go. You can add extra ZIP codes too.",
    target: "service-area",
    advance: "next",
    route: "/dashboard/profile",
  },
  {
    id: "payouts",
    title: "Get paid",
    body: "Customers pay through Stripe. Connect it here so the money lands in your bank account.",
    target: "payouts",
    advance: "next",
    route: "/dashboard/profile",
  },
  {
    id: "nav-quote",
    title: "Build a quote",
    body: "Quote is where you pick a rack, see its price and send your customer the link. Tap Quote.",
    target: "nav-quote",
    advance: "tap",
  },
  {
    id: "nav-jobs",
    title: "Jobs",
    body: "Every quote you send, every booking from your link and every job in progress lands in Jobs. Tap Jobs.",
    target: "nav-jobs",
    advance: "tap",
  },
  {
    id: "nav-marketing",
    title: "Marketing",
    body: "Share your link, follow up on quotes and get posts written for you. Tap Marketing.",
    target: "nav-marketing",
    advance: "tap",
  },
  {
    id: "nav-more",
    title: "Everything else",
    body: "Tap More.",
    target: "nav-more",
    advance: "tap",
  },
  {
    id: "done",
    title: "That's the tour",
    body: "Analytics shows who's visiting your link, Schedule sets the days customers can book you, and Guides & plans has build plans. You can take this tour again from here anytime.",
    target: "tour-retake",
    advance: "next",
    route: "/dashboard/more",
    last: true,
  },
];
