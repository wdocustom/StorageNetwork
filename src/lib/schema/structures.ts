// ═══════════════════════════════════════════════════════════════════════════
// The shed and coop designer's two pages — the DIY category page
// (/plans/sheds-and-coops) and the installer page (/pro) — their questions
// and JSON-LD (WebApplication with its offers, FAQPage). One source, so
// what search engines read is what visitors read.
// ═══════════════════════════════════════════════════════════════════════════

import { DESIGN_UNLOCK_CENTS, DESIGN_UNLOCK_PRICE, DESIGN_UNLOCK_PRICE_TEXT } from "@/lib/structures/design-unlock";
import { DESIGNER_ADDON, designerIntroPriceCents, dollars } from "@/lib/structures/designer-offer";

const BASE = "https://storage-network.app";
/** The DIY sheds & coops category (it was /sheds-and-coops, which redirects here) */
export const STRUCTURES_PATH = "/plans/sheds-and-coops";
/** The designer for installers ($79/month); /sheds-and-coops?for=installer redirects here */
export const PRO_PATH = "/pro";

const full = dollars(DESIGNER_ADDON.priceCents);
const intro = dollars(designerIntroPriceCents);
const { months, percentOff } = DESIGNER_ADDON.intro;

export interface Faq {
  q: string;
  a: string;
}

export const HOMEOWNER_FAQ: Faq[] = [
  {
    q: "Is designing really free?",
    a: `Yes. Design as many sheds and coops as you like, turn them in 3D and see the materials list priced, without an account. You pay ${DESIGN_UNLOCK_PRICE_TEXT} only when you want to build it: the 3D build guide, the plans and a link to share it.`,
  },
  {
    q: `What do I get for ${DESIGN_UNLOCK_PRICE}?`,
    a: "That design, unlocked for good: the interactive 3D build guide, step by step; printable building plans with the drawings, every step and the cut list; the materials list priced at Home Depot; and a link anyone can open to turn it in 3D. You pay once per design, not monthly.",
  },
  {
    q: "Is the materials list accurate?",
    a: "The list is counted from the frame itself: every stud, header, joist and rafter in the 3D view is one on the list, plus sheathing, siding, roofing, trim and fasteners. Prices are Home Depot's and change with the store, so check them before you buy.",
  },
  {
    q: "Are these building plans I can get a permit with?",
    a: "No. The design is a framing guide and a shopping list, not stamped plans. Check with your town about permits, setbacks and any engineering it asks for before you build.",
  },
  {
    q: "Can I have it built instead?",
    a: "Yes. Press Get it built in the designer to find a Storage Network builder near you by ZIP and send them your design, before or after you unlock it. No builder near you? Send it to someone you know who builds; we invite them to join so they can price it. You book from the link they send and pay the deposit.",
  },
];

export const INSTALLER_FAQ: Faq[] = [
  {
    q: "Who can sign up?",
    a: "Anyone who builds sheds or chicken coops. Sign up as a builder and you get a dashboard for it: the designer, your quotes, jobs, schedule and payouts. Already a Storage Network installer? Add the designer from your dashboard.",
  },
  {
    q: "What does it cost?",
    a: `${full}/month. New installers get ${percentOff}% off their first ${months} months, ${intro}/month. Cancel anytime from your dashboard.`,
  },
  {
    q: "What does my customer see?",
    a: "A page with your business name, the design in 3D, what's included, your price and the deposit. They pick a day and pay the deposit to book you. They don't see your materials cost.",
  },
  {
    q: "Do I pay per design?",
    a: "No. Installers make and send as many designs as they like. The per-design price is only for homeowners designing on their own.",
  },
];

const faqJsonLd = (faq: Faq[]) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faq.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
});

/** The DIY side: free to design, per-design unlock */
export function structuresJsonLd() {
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: "Storage Network shed and coop designer",
      url: `${BASE}${STRUCTURES_PATH}`,
      applicationCategory: "DesignApplication",
      operatingSystem: "Any (web browser)",
      description: "Design a shed or chicken coop in 3D. The frame is drawn member by member and the materials list is priced as you design.",
      offers: [
        { "@type": "Offer", name: "Design in 3D", price: "0", priceCurrency: "USD" },
        { "@type": "Offer", name: "Unlock a design: 3D build guide, plans and share link", price: (DESIGN_UNLOCK_CENTS / 100).toFixed(2), priceCurrency: "USD" },
      ],
      publisher: { "@type": "Organization", name: "Storage Network", url: BASE },
    },
    faqJsonLd(HOMEOWNER_FAQ),
  ];
}

/** The installer side: the designer as a monthly add-on */
export function installerDesignerJsonLd() {
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: "Storage Network shed and coop designer for installers",
      url: `${BASE}${PRO_PATH}`,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Any (web browser)",
      description: "Design sheds and chicken coops with your customer in 3D, send one link with your price, and get booked with your deposit.",
      offers: [
        {
          "@type": "Offer",
          name: "Designer for Storage Network installers",
          price: (DESIGNER_ADDON.priceCents / 100).toFixed(2),
          priceCurrency: "USD",
          priceSpecification: { "@type": "UnitPriceSpecification", price: (DESIGNER_ADDON.priceCents / 100).toFixed(2), priceCurrency: "USD", unitCode: "MON" },
        },
      ],
      publisher: { "@type": "Organization", name: "Storage Network", url: BASE },
    },
    faqJsonLd(INSTALLER_FAQ),
  ];
}
