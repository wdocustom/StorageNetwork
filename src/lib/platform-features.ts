// Everything the platform does for a tote rental business, for /max and the
// lead pack page. Every item is something the app does today (see
// src/lib/rentals-fit.ts for the same rules).
export const PLATFORM: { title: string; items: string[] }[] = [
  {
    title: "Booking and payments",
    items: [
      "Your own booking site with your logo and colors",
      "Your own domain name on it, if you have one",
      "Card payments straight to your Stripe account",
      "A signed rental agreement and the card saved with every booking",
      "Extras like added weeks, more totes and dollies",
    ],
  },
  {
    title: "Scheduling and customer emails",
    items: [
      "Drop-offs and pickups on one schedule",
      "Confirmations and move-details reminders sent for you",
      "Customers tap \u201cready for pickup\u201d themselves",
    ],
  },
  {
    title: "Tote management, free with every plan",
    items: [
      "A QR label on every tote: what's out, where, and what's due back",
      "Scan out and in with a photo of each tote; damage gets flagged",
      "You decide on a damage charge; the customer gets photos and 48 hours' notice",
      "Every customer gets a free packing list: what's in each tote, searchable at the new place",
    ],
  },
  {
    title: "Reviews",
    items: ["A review request after every pickup", "Reviews shown on your booking site", "Help setting up your Google Business Profile"],
  },
  {
    title: "Customers who find you",
    items: [
      "Featured on your city's page, which sends movers nearby to your booking site",
      "Local moving guides that show your live prices",
      "Realtor closing gifts: tote rentals realtors send their clients, routed to you",
    ],
  },
  {
    title: "Room to grow",
    items: [
      "A branding kit: flyers and tote labels with your booking QR code",
      "Several locations under one brand, each with its own site",
      "The Business Blueprint, a step-by-step playbook",
      "MAX with Marketing: the platform, plus we find your customers",
      "A tote rack business if you want one",
    ],
  },
];
