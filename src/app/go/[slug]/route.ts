import { NextRequest, NextResponse } from "next/server";
import { TOTE_PLAN_FRIDAY, TOTE_RACKS_PATH } from "@/lib/tote-plans";

// ═══════════════════════════════════════════════════════════════════════════
// Short links for videos and posts: storage-network.app/go/<name>
//
// Opens the plans designer tagged with the video's name
// (utm_source=video, utm_medium=organic, utm_campaign=<name>) so the Plans
// tab can show which video brings designers and buyers. ?to=plans lands on
// the /plans page instead of the designer. Names: letters, digits, - and _.
// Names in DESIGNS also open the designer on that rack; names in PROMOS
// open it with that promo code typed in (the buyer adds their email).
// Names in GIFTS open the gift form on the tote racks page (#gift) instead
// of the designer.
// ═══════════════════════════════════════════════════════════════════════════

/** Short link name → the design it opens (compact form, see tote-plans.ts) */
const DESIGNS: Record<string, string> = {
  // Mini challenge video: a 9 wide × 13 tall Mini Tote Rack with a top
  "mini-challenge": "M9x13t",
};

/**
 * Short link name → promo code typed in at checkout. None today: /go/friday
 * opens the regular designer since the code ended (TOTE_PLAN_FRIDAY).
 */
const PROMOS: Record<string, string> = {
  ...(TOTE_PLAN_FRIDAY.active ? { friday: TOTE_PLAN_FRIDAY.code } : {}),
};

/** Short link names that open the gift page instead of the designer */
const GIFTS = new Set(["gift", "gifts", "xmas-gift"]);

export function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  return params.then(({ slug }) => {
    const name = slug.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40) || "video";
    // /plans is the designer (it was /plans/checkout); ?to=plans links
    // opened the old storefront without a design, so they still don't get one.
    const toStorefront = req.nextUrl.searchParams.get("to") === "plans";
    const gift = GIFTS.has(name) && !toStorefront;
    const url = new URL(TOTE_RACKS_PATH, req.nextUrl.origin);
    if (gift) url.hash = "gift"; // GiftSection opens the form on #gift
    const design = DESIGNS[name];
    if (design && !toStorefront && !gift) url.searchParams.set("design", design);
    const promo = PROMOS[name];
    if (promo && !toStorefront && !gift) url.searchParams.set("promo", promo);
    url.searchParams.set("utm_source", "video");
    url.searchParams.set("utm_medium", "organic");
    url.searchParams.set("utm_campaign", name);
    // Keep Facebook's click id if present (attribution once the pixel is on)
    const fbclid = req.nextUrl.searchParams.get("fbclid");
    if (fbclid) url.searchParams.set("fbclid", fbclid);
    return NextResponse.redirect(url, 302);
  });
}
