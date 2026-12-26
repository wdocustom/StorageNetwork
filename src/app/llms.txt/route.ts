import { PUBLIC_PLANS } from "@/lib/plans-config";
import { TOTE_RACKS_PATH } from "@/lib/tote-plans";
import { getPlanPage, planPageHref } from "@/lib/plan-pages";
import { BAY_OPENING_IN, MODULE_MAX_COLS, MODULE_MAX_ROWS, TOTE_PLAN_ALL_ACCESS, TOTE_PLAN_LIMITS, UNIT_DEPTH_IN, formatPlanPrice } from "@/lib/tote-plans";
import { LADDER_JIG_NAME, LADDER_JIG_TAGLINE, LADDER_JIG_PATH } from "@/lib/ladder-jig";
import { PLANS_FAQS, PLANS_PRICES } from "@/lib/schema/plans";
import { PRO_PATH, STRUCTURES_PATH } from "@/lib/schema/structures";
import { DESIGN_UNLOCK_PRICE_TEXT } from "@/lib/structures/design-unlock";
import { categoryPath, itemsInCategory, PLANS_HUB_PATH, visibleCategories } from "@/lib/catalog";
import { MAX_MARKETING_MONTHLY_CENTS, TOTES_ADDON_PRICE_CENTS, TOTE_BUSINESS_PLANS, formatCents } from "@/lib/tote-business";
import { liveStorefronts, type LiveStorefront } from "@/lib/server/tote-rental-cities";

// ═══════════════════════════════════════════════════════════════════════════
// /llms.txt — plain-markdown site guide for AI assistants (llmstxt.org)
//
// Answer engines (ChatGPT, Claude, Perplexity, Gemini, Copilot…) read this
// to learn what the site offers and which pages to cite. Built from the plan
// constants so prices and specs never drift from checkout.
// ═══════════════════════════════════════════════════════════════════════════

// Hourly: the tote rental section lists the live rental businesses.
export const revalidate = 3600;

const BASE = "https://storage-network.app";

function toteRentals(stores: LiveStorefront[]): string {
  const { network, own_brand } = TOTE_BUSINESS_PLANS;
  const businesses = stores.length
    ? stores
        .map((s) => {
          const where = s.cities.slice(0, 8).map((c) => `${c.city}, ${c.stateCode}`).join("; ");
          return `- [${s.name}](${s.url}): ${s.tagline ? `${s.tagline} ` : ""}${s.fromCents !== null ? `From ${formatCents(s.fromCents)}. ` : ""}${where ? `Delivers to ${where}${s.cities.length > 8 ? " and more" : ""}.` : ""} Profile: https://storage-network.app/providers/${s.slug}. Details: ${s.url}/llms.txt`;
        })
        .join("\n")
    : "- None listed right now. See the city directory.";
  return `## Moving tote rentals

Rent reusable plastic moving totes instead of cardboard boxes: a local rental business delivers clean, stackable totes before the move and picks them up after. Customers book online in about a minute with a package, rental length, name and email, then add their delivery date and addresses from the link in their confirmation email.

- [Find moving tote rentals near you](${BASE}/tote-rentals): directory of cities with a local tote rental business, with ZIP code search
- City pages: ${BASE}/tote-rentals/<city>-<state>, for example ${BASE}/tote-rentals/omaha-ne
- [Moving guides by city](${BASE}/moving-guides): local guides (how many totes you need, totes vs boxes, seasonal tips, checklists) with live prices from the businesses that deliver there; ${BASE}/moving-guides/<city>-<state>

Tote rental businesses on Storage Network (each has its own booking site):

${businesses}

## Start a tote rental business

- [Start a tote rental business](${BASE}/rentals): Storage Network runs the back office for moving tote rental businesses (booking site, online payments, scheduling, customer emails, signed rental agreements, reviews, marketing). The business brings totes and a vehicle.
- Pricing: ${formatCents(own_brand.priceCents)}/month (${own_brand.name.toLowerCase()}: your name, logo and colors, and your own domain name if you have one) or ${formatCents(network.priceCents)}/month (${network.name}). Optionally, a share of each card booking (5 to 25%) pays toward the plan, up to its price. No contract, no setup fee. Payments go to the business's own Stripe account.
- Tote manager (QR codes on every tote, tracking, scan photos, damage charges): a ${formatCents(TOTES_ADDON_PRICE_CENTS)}/month value, included free with every plan.
- [Leads Only](${BASE}/max): for tote rental businesses with their own website and booking. Storage Network finds people nearby who are about to move, talks with them from its own account, and hands the business the ones ready to book. No booking site or dashboard (MAX with Marketing, ${formatCents(MAX_MARKETING_MONTHLY_CENTS)}/month, includes those). $179/month, cancel anytime.
- [Business Blueprint](${BASE}/blueprint): step-by-step playbook for starting a tote rental business.
- [Sign up](${BASE}/rentals/join)
`;
}

function body(stores: LiveStorefront[]): string {
  const otherPlans = PUBLIC_PLANS.map((plan) => {
    const href = planPageHref(plan.id);
    const page = getPlanPage(href?.split("/").pop() ?? "");
    const detail = page ? ` ${page.page.intro}` : "";
    return `- [${plan.name} Plans](${BASE}${href ?? TOTE_RACKS_PATH}): ${formatPlanPrice(plan.price)}. ${plan.tagline}${detail}`;
  }).join("\n");

  return `# Storage Network

> Storage Network (storage-network.app) sells DIY build plans for tote storage racks and other woodworking projects, connects homeowners with local pros who build and install custom 2×4 tote storage systems for garages, basements, sheds and pantries, and runs a network of local moving tote rental businesses (reusable totes delivered for a move and picked up after).

## DIY plans

- [All DIY build plans](${BASE}${PLANS_HUB_PATH}): every plan by category, with size, skill level, build time, typical material cost and the plans price
${visibleCategories()
  .map((c) => `- [${c.name} plans](${BASE}${categoryPath(c)}): ${c.blurb} (${itemsInCategory(c.slug).length} plans)`)
  .join("\n")}

## DIY tote rack plans

Custom-size build plans for a 2×4 tote storage rack (tote organizer / tote shelf) that holds 27-gallon totes. Customers size the rack in a free 3D designer, then buy a plan generated for exactly that build.

- [DIY Tote Rack Plans](${BASE}${TOTE_RACKS_PATH}): overview, pricing, what's included, FAQ
- [Design your tote rack and get plans](${BASE}${TOTE_RACKS_PATH}): free 3D sizing, then the plans with the 3D guide and PDF
- [${LADDER_JIG_NAME} Plans](${BASE}${LADDER_JIG_PATH}): ${LADDER_JIG_TAGLINE} ${PLANS_PRICES.jig}, or ${PLANS_PRICES.jigOwner} for tote plan owners

Key facts:
- Fits 27-gallon HDX totes (Home Depot) and 27-gallon Greenmade totes (Costco): every bay is a ${BAY_OPENING_IN}" opening; each tote hangs by its rim on two 2×4 rails and slides out like a drawer.
- Built from standard 2×4×8' lumber; rails are 2×4s ripped in half on a table saw. Units are ${UNIT_DEPTH_IN}" deep.
- Any size from 1×1 to ${TOTE_PLAN_LIMITS.maxCols} totes wide × ${TOTE_PLAN_LIMITS.maxRows} high per unit, up to ${TOTE_PLAN_LIMITS.maxUnits} units per plan. Large walls are split into modules of up to ${MODULE_MAX_COLS} wide × ${MODULE_MAX_ROWS} high so every part fits an 8' board.
- Options: swivel casters (rolling tote rack) and a plywood worktop.
- ${TOTE_PLAN_ALL_ACCESS.name}: ${PLANS_PRICES.allAccess} once, lifetime. ${TOTE_PLAN_ALL_ACCESS.includes.join("; ")}.
- After the first plan, buyers generate a plan for any other size they design at no charge ("Build another plan"). A permanent access link is emailed.

## Shed and chicken coop plans

Garden sheds, workshops and chicken coops designed in a free 3D designer that draws every stud and rafter and prices the materials list. ${DESIGN_UNLOCK_PRICE_TEXT} per design unlocks the interactive 3D build guide, printable building plans with the cut list, and a link to share it.

- [DIY shed and chicken coop plans](${BASE}${STRUCTURES_PATH})
- [DIY chicken coop plans](${BASE}${STRUCTURES_PATH}/chicken-coops)
- [DIY shed plans](${BASE}${STRUCTURES_PATH}/sheds)
- [Shed and coop designer for installers](${BASE}${PRO_PATH}): a monthly add-on for Storage Network installers to design with customers and get booked

## Other DIY plans

${otherPlans}

## Tote rack plans FAQ

${PLANS_FAQS.map((f) => `### ${f.question}\n${f.answer}`).join("\n\n")}

${toteRentals(stores)}
## Professional installation

- [Storage Network home](${BASE}/): design a custom tote storage system in a free 3D configurator and get it built by a local installer
- [Installer network](${BASE}/installer-network): find certified tote storage installers near you
- [About Storage Network](${BASE}/about)
`;
}

export async function GET() {
  const stores = await liveStorefronts().catch((err) => {
    console.error("[llms.txt] Failed to load tote rental businesses:", err);
    return [] as LiveStorefront[];
  });
  return new Response(body(stores), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
