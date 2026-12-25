"use client";

// ═══════════════════════════════════════════════════════════════════════════
// DIY PLANS DESIGNER — the heart of /plans/tote-racks: design a tote rack,
// see what it takes, buy its plans. One screen: the 3D rack, then its size
// and options, then the buy card, with a buy bar pinned to the bottom from the
// first second. (A four-step version, Dec 1–13 2026, lost 87% of visitors on
// its first step and sold at a fifth of this layout's rate.)
//
// Customers size each unit (any size the designer allows — big walls are
// split into 8'-stock modules automatically) against a live 3D preview and
// a module map, with the buy card right underneath.
//
// Arrives pre-filled from every hand-off point:
//   ?design=H2x4t.H2x2t.H2x4t&name=Indiana%20Joe   designer / quote / email
//   ?config={…}                                     legacy single-unit links
//   &utm_source=designer|quote_page|quote_email…    carried to Stripe metadata
//
// Pro subscribers get the PDF plan free (the 3D guide is bought like anyone's); admins skip Stripe. /plans/build re-verifies them.
// ═══════════════════════════════════════════════════════════════════════════

import { getPlanRatingSummary } from "@/app/actions/plan-reviews";
import {
  FRIEND_DISCOUNT_CENTS,
  cleanFriendCode,
  forgetFriendCode,
  friendPrice,
  readFriendCode,
  rememberFriendCode,
} from "@/lib/plan-friend";
import { useSearchParams } from "next/navigation";
import { useState, useMemo, useEffect, useCallback, useRef, Suspense } from "react";
import Link from "next/link";
import { Box, Check, Crown, Gift, Loader2, MessageCircle, Minus, Plus, Ruler, Star, Trash2 } from "lucide-react";
import { useCustomerView } from "@/lib/customer-view";
import Stars from "@/components/reviews/Stars";
import { DIY_INVENTORY } from "@/lib/diy-inventory";
import { LADDER_JIG_NAME, LADDER_JIG_PRICE } from "@/lib/ladder-jig";
import { createDIYPlanCheckout, checkDIYPlanAccess, checkPlanPromo, checkFriendCode, getMiniPlanPrice } from "@/app/actions/diy-plan-checkout";
import SystemMap from "@/components/plans/SystemMap";
import UnitsToggle from "@/components/plans/UnitsToggle";
import { formatLengthIn, useUnits } from "@/lib/measure-units";
import PlanRack3D from "@/components/plans/PlanRack3D";
import BuildNeedsCard, { useBuildNeeds } from "@/components/plans/BuildNeedsCard";
import CutListPreview from "@/components/plans/CutListPreview";
import WelcomeBack from "@/components/plans/WelcomeBack";
import { saveDesign, takeSavedDesign } from "@/lib/saved-design";
import { setDesignerProduct } from "@/lib/designer-product";
import BuildItForMe from "@/components/plans/BuildItForMe";
import EmbeddedCheckoutPanel from "@/components/payments/EmbeddedCheckoutPanel";
import { IncludedPlanCard, PromoCode } from "@/components/plans/AllAccessOffer";
import { checkAllAccess, createIncludedPlan } from "@/app/actions/tote-plan-access";
import { PlanSampleLightbox } from "@/components/plans/PlanSample";
import { BestsellersLightbox } from "@/components/plans/PlanBestsellers";
import { PLAN_REF_COOKIE, cleanReferralId } from "@/lib/plan-splits";
import WalletEscape from "@/components/plans/WalletEscape";
import ExitOffer from "@/components/plans/ExitOffer";
import EmailDesignLink from "@/components/plans/EmailDesignLink";
import { emailMyDesign } from "@/app/actions/plan-design-lead";
import {
  activateOffer,
  forgetPromo,
  lastChanceSeen,
  markLastChanceSeen,
  offerAlreadySeen,
  readOffer,
  readPromo,
  rememberPromo,
  type ActiveOffer,
  type AppliedPromo,
} from "@/lib/plan-offer";
import { detectInAppBrowser, type InAppBrowser } from "@/lib/in-app-browser";
import { trackPlanEvent } from "@/lib/plan-events";
import { MINI } from "@/lib/mini-rack";
import { SlopedCeilingPreview, SlopedWallFields } from "@/components/design/SlopedCeiling";
import { CEILING_CLEARANCE_IN, EMPTY_SLOPED_WALL, sectionsLabel, slopedWallFromForm, type CeilingSection, type SlopedWallForm } from "@/lib/sloped-ceiling";
import { toFraction } from "@/lib/utils";
import { metaBrowserContext, metaTrack, newMetaEventId, storedFbclid } from "@/lib/meta-pixel";
import { META_PLAN_NAMES, type MetaPlanProduct } from "@/lib/meta-events";
import {
  DEFAULT_TOTE_PLAN_DESIGN,
  DEFAULT_TOTE_PLAN_UNIT,
  TOTE_PLAN_LIMITS,
  designFromSearchParams,
  designOuterSize,
  encodeTotePlanDesign,
  fitTotePlanToSlope,
  fitTotePlanToWall,
  replacePlanUnits,
  normalizeBestsellers,
  splitHeight,
  splitWidth,
  totePlanDesignHref,
  TOTE_PLAN_ALL_ACCESS,
  TOTE_PLAN_MINI,
  TOTE_PLAN_MINI_BUNDLE,
  isMiniDesign,
  isMiniUnit,
  unitDepthIn,
  bayOpeningSidewaysIn,
  type TotePlanToteType,
  TOTE_PLAN_FRIDAY,
  TOTE_PLAN_EXIT_OFFER,
  TOTE_PLAN_FLASH_SALE,
  planFlashSaleOn,
  TOTE_PLAN_FINAL_OFFER,
  isRetentionOffer,
  normalizePromoCode,
  offerIncludesInventory,
  offerIncludesLadderJig,
  offerOffLabel,
  totePlanOfferPrice,
  formatPlanPrice,
  totePlanName,
  type TotePlanDesign,
  type TotePlanTier,
  type RackSize,
  type TotePlanUnit,
  unitLetter,
  unitSizeName,
  unitToteCount,
  withoutStack,
} from "@/lib/tote-plans";



// ── Controls ─────────────────────────────────────────────────────────────

/** A wall the customer fit a rack to (inches). The designer remembers it per
 *  rack and refits whenever an option that changes the rack's size changes. */
type Wall = { w: number; h: number };

/** A row of racks fit under a sloped ceiling: `sections.length` units of the
 *  design, from `start`. Their options change together, and the row refits. */
type Slope = { form: SlopedWallForm; sections: CeilingSection[]; start: number };

/** The one rack that fits, what's stacked on it, and where it stands. */
function oneRackText(s: CeilingSection): string {
  const place = s.x > 0 ? ` Start it ${toFraction(s.x)}" from the left end of the wall.` : "";
  if (!s.stack) return `One rack fits: ${s.cols} wide × ${s.rows} tall.${s.x > 0 ? place : ""}`;
  const totes = unitToteCount(s);
  return `One rack, ${totes} totes: ${sectionsLabel([s])}, with every column lined up.${place || " Start it at the left end of the wall."}`;
}

function WallFit({
  unit,
  wall,
  slope,
  onFit,
  onFitSlope,
}: {
  unit: TotePlanUnit;
  /** The wall this rack is fit to, if any (kept by the designer across steps) */
  wall?: Wall;
  /** The sloped ceiling this rack's row is fit under, if any */
  slope?: Slope;
  onFit: (wall: Wall, size: { cols: number; rows: number }) => void;
  /** Fits the row; returns what's wrong with the measurements, if anything */
  onFitSlope: (form: SlopedWallForm) => string | null;
}) {
  const [open, setOpen] = useState(!!wall || !!slope);
  const [sloped, setSloped] = useState(!!slope);
  const [form, setForm] = useState(slope?.form ?? EMPTY_SLOPED_WALL);
  const [slopeError, setSlopeError] = useState("");
  const [w, setW] = useState(wall ? String(wall.w) : "");
  const [h, setH] = useState(wall ? String(wall.h) : "");
  const [msg, setMsg] = useState(wall ? `Fits ${unit.cols} wide × ${unit.rows} tall.` : "");

  const fit = () => {
    const result = fitTotePlanToWall(Number(w), Number(h), unit);
    if (!result) {
      setMsg("That space is too small for even one tote.");
      return;
    }
    onFit({ w: Number(w), h: Number(h) }, result);
    trackPlanEvent("wall_fit");
    setMsg(`Fits ${result.cols} wide × ${result.rows} tall.`);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-12 items-center gap-2 text-lg font-bold text-[#FFC42E] underline underline-offset-4 hover:text-[#FFD35C]"
      >
        <Ruler className="h-5 w-5" aria-hidden />
        Not sure? Fit it to my wall
      </button>
    );
  }

  return (
    <div className="rounded-2xl border-2 border-[#2A3D5E] bg-[#15243A] p-4">
      <Choice
        question="Your ceiling"
        value={sloped}
        onChange={setSloped}
        options={[
          { value: false, label: "Flat" },
          { value: true, label: "Sloped" },
        ]}
      />
      {sloped ? (
        <div className="mt-4 space-y-4">
          <SlopedWallFields
            large
            form={form}
            onChange={(f) => {
              setForm(f);
              setSlopeError("");
            }}
          />
          <button
            type="button"
            onClick={() => setSlopeError(onFitSlope(form) ?? "")}
            className="min-h-14 w-full rounded-xl bg-[#FFC42E] px-5 text-lg font-extrabold text-[#0E1A2B] transition hover:bg-[#FFD35C]"
          >
            Fit under my ceiling
          </button>
          {slopeError && <p className="text-lg font-semibold text-red-300" role="alert">{slopeError}</p>}
          {slope && slope.form === form && (
            <>
              <SlopedCeilingPreview wall={slopedWallFromForm(slope.form)} sections={slope.sections} />
              <p className="text-lg leading-snug text-[#C3CEDD]" aria-live="polite">
                {slope.sections.length === 1
                  ? oneRackText(slope.sections[0])
                  : `${slope.sections.length} racks side by side follow your ceiling: ${sectionsLabel(slope.sections)}.`}
              </p>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="mb-3 mt-4 text-lg text-[#C3CEDD]">Measure the space you have, in inches. Racks stop at least {CEILING_CLEARANCE_IN}&quot; below the height you enter.</div>
          <div className="flex gap-2">
            <input
              inputMode="decimal"
              value={w}
              onChange={(e) => setW(e.target.value)}
              placeholder="Width"
              aria-label="Wall width in inches"
              className="min-h-14 min-w-0 flex-1 rounded-xl border-2 border-[#2A3D5E] bg-[#0E1A2B] px-4 text-lg text-white outline-none placeholder:text-[#8A9AB3] focus:border-[#FFC42E]"
            />
            <input
              inputMode="decimal"
              value={h}
              onChange={(e) => setH(e.target.value)}
              placeholder="Height"
              aria-label="Wall height in inches"
              className="min-h-14 min-w-0 flex-1 rounded-xl border-2 border-[#2A3D5E] bg-[#0E1A2B] px-4 text-lg text-white outline-none placeholder:text-[#8A9AB3] focus:border-[#FFC42E]"
            />
            <button
              type="button"
              onClick={fit}
              disabled={!w || !h}
              className="min-h-14 shrink-0 rounded-xl bg-[#FFC42E] px-5 text-lg font-extrabold text-[#0E1A2B] transition hover:bg-[#FFD35C] disabled:opacity-50"
            >
              Fit
            </button>
          </div>
          {msg && <p className="mt-3 text-lg text-[#C3CEDD]" aria-live="polite">{msg}</p>}
        </>
      )}
    </div>
  );
}

function moduleNote(unit: TotePlanUnit): string | null {
  const mini = isMiniUnit(unit);
  if (unit.stack) {
    return `Built as ${unit.stack.length + 1} levels that step in toward the peak, with every upright standing on the upright below it. Your plan walks you through each piece.`;
  }
  const widths = splitWidth(unit.cols, unit.sideways, mini);
  const tiers = splitHeight(unit.rows, mini);
  if (widths.length === 1 && tiers.length === 1) return null;
  const parts: string[] = [];
  if (widths.length > 1) parts.push(`${widths.length} modules side by side (${widths.join(" + ")} wide)`);
  if (tiers.length > 1) parts.push(`${tiers.length} stacked tiers (${tiers.join(" + ")} tall)`);
  return `Built as ${parts.join(" and ")} so every part fits an 8' board. Your plan walks you through each module.`;
}

/** Links that bring back a design someone already made: open at the buy card. */
const RETURNING_SOURCES = new Set(["design_email", "design_sale", "design_comeback", "quote_page", "quote_email"]);

/** Proof shown beside the price (from the server: real reviews, floor counts). */
export interface DesignerProof {
  quote: { text: string; name: string; meta: string | null; rating: number } | null;
  buyers: string;
  proInstalls: string;
}

/** Mini plans' price for a visitor who owns nothing */
const VISITOR_MINI_PRICE = { price: TOTE_PLAN_MINI.price, regularPrice: TOTE_PLAN_MINI.price, ownerDiscount: false };

/** This device's All-Access plan link, once the buyer has used it here. */
const MEMBER_KEY = "sn_plan_member";

// ── Page ─────────────────────────────────────────────────────────────────

function PlansDesigner({ proof }: { proof: DesignerProof }) {
  const searchParams = useSearchParams();
  // One screen: the rack and every control first, the buy card under them
  // (the layout that sold best; the four-step version lost most visitors on
  // its first step). Arriving to pay (wallet hand-off, an offer or code link,
  // a cancelled checkout) or with a design made earlier (emailed, quoted)
  // opens at the buy card.
  const [arrivedToPay] = useState(
    () =>
      searchParams.get("pay") === "1" ||
      searchParams.get("cancelled") === "1" ||
      isRetentionOffer(searchParams.get("offer")) ||
      !!searchParams.get("promo") ||
      RETURNING_SOURCES.has(searchParams.get("utm_source") ?? ""),
  );
  const panelRef = useRef<HTMLDivElement>(null);
  const [design, setDesign] = useState<TotePlanDesign>(
    () => designFromSearchParams(searchParams) ?? DEFAULT_TOTE_PLAN_DESIGN,
  );
  const [selected, setSelected] = useState(0);
  // Walls the customer fit racks to, by rack index. Options that change a
  // rack's footprint (tote direction, brand, wheels) refit it to its wall;
  // sizing it by hand lets the wall go.
  const [walls, setWalls] = useState<Record<number, Wall>>({});
  // The row of racks fit under a sloped ceiling, if any. Its options refit the
  // whole row; sizing or removing one of its racks lets the ceiling go.
  const [slope, setSlope] = useState<Slope | null>(null);
  // Materials and tools for this design, live: shown under the 3D on every step.
  const { needs, loading: needsLoading } = useBuildNeeds(design);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [buying, setBuying] = useState(false);
  // Open checkout panel: Stripe's form, embedded in this page.
  const [checkout, setCheckout] = useState<{ clientSecret: string } | null>(null);
  // All-Access owner: their plan link (from ?member= or this device), checked server-side.
  const [ownMember, setMember] = useState<{ token: string; emailHint: string } | null>(null);
  const [memberNote, setMemberNote] = useState<{ text: string; href?: string } | null>(null);
  // Mini Tote Rack Plans are their own product: owned separately, and 27-gal
  // owners pay the owner price (both checked server-side from the plan link).
  const isMini = isMiniDesign(design);
  // The header's price follows the totes picked here
  useEffect(() => setDesignerProduct(isMini ? "mini" : "full"), [isMini]);
  const [ownMemberMini, setMemberMini] = useState<{ token: string; emailHint: string } | null>(null);
  // The flash sale beats every other price (createDIYPlanCheckout prices it).
  // Read from the clock after mount: the page HTML can be prerendered.
  const [saleOn, setSaleOn] = useState(false);
  useEffect(() => setSaleOn(planFlashSaleOn()), []);
  const [ownMiniPrice, setMiniPrice] = useState<{ price: number; regularPrice: number; ownerDiscount: boolean }>(VISITOR_MINI_PRICE);
  const memberTokenRef = useRef<string | null>(null);
  const [sampleTier, setSampleTier] = useState<TotePlanTier | null>(null);
  const [error, setError] = useState("");
  const [freeAccess, setFreeAccess] = useState<{ hasFreeAccess: boolean; reason?: "pro" | "admin" } | null>(null);
  // Admin "View as a customer" (?view=customer, lib/customer-view): the
  // designer as a visitor who hasn't bought sees it (price, buy bar, offers),
  // like the shed designer's. Display only; access is still checked server-side.
  const [customerView, setCustomerView] = useCustomerView();
  const adminAsVisitor = customerView && freeAccess?.reason === "admin";
  const member = adminAsVisitor ? null : ownMember;
  const memberMini = adminAsVisitor ? null : ownMemberMini;
  const miniPrice = adminAsVisitor ? VISITOR_MINI_PRICE : ownMiniPrice;
  /** The owner whose plans cover THIS design (mini or 27-gal) */
  const activeMember = isMini ? memberMini : member;
  // Read once: the URL is rewritten as the design changes
  const [cancelled] = useState(() => searchParams.get("cancelled") === "1");
  const [source] = useState(() => searchParams.get("utm_source") ?? undefined);
  // Keep the rest of the visit's tags (e.g. which video: utm_campaign) in the
  // URL as it's rewritten, so page-view analytics still sees them.
  // The ad click id stays too: Meta's pixel loads after this rewrite and
  // reads ?fbclid= to set its _fbc cookie (ad attribution).
  const [keptUtm] = useState(
    () =>
      ["utm_medium", "utm_campaign"]
        .map((k) => [k, searchParams.get(k)] as const)
        .filter(([, v]) => v)
        .map(([k, v]) => `&${k}=${encodeURIComponent(v!.slice(0, 60))}`)
        .join("") + (/^[\w-]{10,500}$/.test(searchParams.get("fbclid") ?? "") ? `&fbclid=${searchParams.get("fbclid")}` : ""),
  );
  // Installer whose link brought the customer here — remembered (no expiry)
  // so they're credited even if the customer buys on a later visit.
  const [ref] = useState(() => cleanReferralId(searchParams.get("ref")));
  // Arrived from Facebook / Instagram's "Buy with Apple / Google Pay": open
  // the payment form straight away (read once; the URL is rewritten below).
  // Opened on a rack of its own (a link, a reload): never replaced by a saved one
  const [linkedDesign] = useState(() => designFromSearchParams(searchParams) !== null);
  const [autoPay] = useState(() => searchParams.get("pay") === "1");
  // When the visitor last changed their design: the exit offer never
  // interrupts someone who is still designing.
  const lastEditAt = useRef(0);
  // Facebook / Instagram's in-app browser hides Apple Pay and Google Pay.
  const [inApp, setInApp] = useState<InAppBrowser | null>(null);
  useEffect(() => {
    setInApp(detectInAppBrowser(navigator.userAgent));
    // The designer they opened on: the mini or the 27-gallon, at this visitor's price (set during render)
    metaTrack("ViewContent", { content_name: metaProduct.current.contentName, content_type: "product", currency: "USD", value: metaProduct.current.value });
  }, []);

  // The retention offer ($3 off): active in this browser for 24h once
  // shown, or when opened from an "email me my design" link (?offer=save3;
  // older links carry save5 and keep their $5 off).
  const [offer, setOffer] = useState<ActiveOffer | null>(null);
  const [exitOpen, setExitOpen] = useState(false);
  // The last-chance offer, after "No thanks" on the exit offer (see showLastChance).
  const [lastChanceOpen, setLastChanceOpen] = useState(false);
  // "Your 4×4 rack is still here", on a return visit (see Welcome back).
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  // A promo code (FRIDAY), checked server-side against the buyer's email.
  // Replaces the retention offer for this checkout: never combined.
  const [promo, setPromo] = useState<AppliedPromo | null>(null);
  // A code from a promo link (/go/friday) with no email yet: typed in for them.
  const [prefillPromo, setPrefillPromo] = useState<string | undefined>(undefined);
  // A plan buyer's share link (/plans/friend/<code>): $3 off, checked server-side.
  const [friend, setFriend] = useState<{ code: string; name: string } | null>(null);
  useEffect(() => {
    const code = cleanFriendCode(searchParams.get("friend")) ?? readFriendCode();
    if (!code) return;
    checkFriendCode(code)
      .then((r) => {
        if (r.ok) {
          rememberFriendCode(r.code);
          setFriend({ code: r.code, name: r.name });
        } else forgetFriendCode();
      })
      .catch(() => undefined);
    // Read once on load; the URL is rewritten as the design changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Verified plan reviews, per product (27-gal / Mini), for the line under the buy button.
  const [ratings, setRatings] = useState<{ tote: { average: number; total: number }; mini: { average: number; total: number } } | null>(null);
  useEffect(() => {
    Promise.all([getPlanRatingSummary("tote"), getPlanRatingSummary("mini")])
      .then(([tote, mini]) => setRatings({ tote, mini }))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    const linkOffer = searchParams.get("offer");
    if (isRetentionOffer(linkOffer)) setOffer(activateOffer(linkOffer));
    else setOffer(readOffer());
    // A code carried over (reload, or the open-in-Safari hand-off): check it again.
    const carried = readPromo();
    const code = searchParams.get("promo") ?? carried?.code;
    const email = searchParams.get("pemail") ?? carried?.email;
    if (code && email) {
      checkPlanPromo(code, email).then((r) => {
        if (r.ok) setPromo(rememberPromo(r));
        else forgetPromo();
      });
    } else if (code && TOTE_PLAN_FRIDAY.active) {
      setPrefillPromo(normalizePromoCode(code).toUpperCase() || undefined);
    }
    // Read once on load; the URL is rewritten as the design changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const applyPromo = async (code: string, email: string) => {
    const r = await checkPlanPromo(code, email).catch(() => ({
      ok: false as const,
      error: "We couldn't check that code. Check your connection and try again.",
      field: "code" as const,
    }));
    if (r.ok) {
      setPromo(rememberPromo(r));
      setExitOpen(false);
      trackPlanEvent("promo_applied", r.display);
    } else {
      trackPlanEvent("promo_rejected", r.field);
    }
    return r;
  };
  const removePromo = () => {
    forgetPromo();
    setPromo(null);
  };
  // What this checkout costs: the promo, else a retention offer, else $19.
  // One discount per checkout, the best one (the server prices it the same way).
  const toteOfferCents = offer ? totePlanOfferPrice(offer.code) : TOTE_PLAN_ALL_ACCESS.price;
  const toteFriendCents = friend ? friendPrice(TOTE_PLAN_ALL_ACCESS.price) : Infinity;
  const miniFriendCents = friend ? friendPrice(miniPrice.regularPrice) : Infinity;
  /** The friend's $3 is what's being applied (not a better offer) */
  const friendApplied = !!friend && (isMini ? miniFriendCents < miniPrice.price : !promo && toteFriendCents < toteOfferCents);
  const priceCents = saleOn
    ? TOTE_PLAN_FLASH_SALE.price
    : isMini
    ? Math.min(miniPrice.price, miniFriendCents)
    : promo
      ? promo.price
      : Math.min(toteOfferCents, toteFriendCents);
  // The bundle: add the Mini Tote Rack Plans ($3 off) to a 27-gallon checkout.
  // Only for visitors who'd pay and don't own the mini; ?mini=1 keeps the
  // choice through the Apple / Google Pay hand-off.
  const [bundleMini, setBundleMini] = useState(() => searchParams.get("mini") === "1");
  // (free access, as hasFree below: admins and paid Pro accounts get every plan)
  const freeEverything = freeAccess?.hasFreeAccess === true && !adminAsVisitor && freeAccess.reason !== "pro";
  const bundleOffered = !isMini && !freeEverything && !memberMini && !member;
  const bundleOn = bundleOffered && bundleMini;
  const orderCents = priceCents + (bundleOn ? TOTE_PLAN_MINI_BUNDLE.price : 0);
  // What Meta hears about: the product on screen (mini or 27-gallon) at this visitor's price.
  // A ref, so the scroll observer's AddToCart reads the current one.
  const metaProduct = useRef<MetaPlanProduct>({ value: 19, contentName: META_PLAN_NAMES.full });
  metaProduct.current = { value: orderCents / 100, contentName: isMini ? META_PLAN_NAMES.mini : META_PLAN_NAMES.full };

  useEffect(() => {
    // Couldn't check (a dropped connection): a visitor, like most. Access is re-verified on the server.
    checkDIYPlanAccess()
      .then(setFreeAccess)
      .catch(() => setFreeAccess({ hasFreeAccess: false }));
  }, []);

  // "Build another plan" links carry the buyer's plan link as ?member=; this
  // device remembers it so the designer keeps showing "included".
  useEffect(() => {
    let token = searchParams.get("member");
    try {
      if (token) localStorage.setItem(MEMBER_KEY, token);
      else token = localStorage.getItem(MEMBER_KEY);
    } catch {
      /* storage blocked */
    }
    if (!token) return;
    const memberToken = token;
    memberTokenRef.current = memberToken;
    checkAllAccess(memberToken, "mini").then((res) => {
      if (res.ok) setMemberMini({ token: memberToken, emailHint: res.emailHint });
    });
    getMiniPlanPrice(memberToken).then(setMiniPrice).catch(() => {});
    checkAllAccess(memberToken).then((res) => {
      if (res.ok) {
        setMember({ token: memberToken, emailHint: res.emailHint });
      } else if (res.notOwned) {
        // A Mini Tote Rack Plans link: keep it (it still covers mini designs)
      } else if (res.verify) {
        setMemberNote({
          text: "Confirm it's you on this device to use your included plans.",
          href: `/plans/library?token=${res.verify.token}`,
        });
      } else {
        try {
          localStorage.removeItem(MEMBER_KEY);
        } catch {
          /* storage blocked */
        }
      }
    });
    // Read once on load; the URL is rewritten as the design changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Browsers cap cookie lifetimes (Chrome: 400 days), so every visit renews
  // the remembered referral; a new installer link replaces it.
  useEffect(() => {
    const saved = cleanReferralId(document.cookie.match(new RegExp(`(?:^|;\\s*)${PLAN_REF_COOKIE}=([^;]*)`))?.[1]);
    const keep = ref ?? saved;
    if (keep) document.cookie = `${PLAN_REF_COOKIE}=${keep};path=/;max-age=${60 * 60 * 24 * 400};SameSite=Lax`;
  }, [ref]);

  // Keep the URL in step with the design so a refresh or shared link keeps it.
  useEffect(() => {
    window.history.replaceState(null, "", `${totePlanDesignHref(design, source, ref)}${keptUtm}`);
    // Their own rack (they changed it): kept for their next visit
    if (lastEditAt.current) saveDesign(design);
  }, [design, source, ref, keptUtm]);

  const unitIndex = Math.min(selected, design.units.length - 1);
  const unit = design.units[unitIndex];

  const inSlope = (i: number) => !!slope && i >= slope.start && i < slope.start + slope.sections.length;

  /** Swap `count` racks from `start` for these; walls of the racks after them move along. */
  const swapRacks = (units: TotePlanUnit[], start: number, count: number, sizes: RackSize[]) => {
    setDesign({ units: replacePlanUnits(units, start, count, sizes) });
    setWalls((ws) =>
      Object.fromEntries(
        Object.entries(ws)
          .filter(([i]) => Number(i) < start || Number(i) >= start + count)
          .map(([i, w]) => [Number(i) < start ? Number(i) : Number(i) + sizes.length - count, w]),
      ),
    );
    setSelected((sel) => (sel < start + count ? Math.min(sel, start + sizes.length - 1) : sel + sizes.length - count));
  };
  /** Fit racks under a sloped ceiling in place of `count` racks from `start`. */
  const layUnderSlope = (units: TotePlanUnit[], form: SlopedWallForm, start: number, count: number): string | null => {
    const room = TOTE_PLAN_LIMITS.maxUnits - (units.length - count);
    const res = fitTotePlanToSlope(slopedWallFromForm(form), units[start], room);
    if ("error" in res) return res.error;
    swapRacks(units, start, count, res.sections);
    setSlope({ form, sections: res.sections, start });
    return null;
  };
  const fitToSlope = (form: SlopedWallForm): string | null => {
    const start = slope && inSlope(unitIndex) ? slope.start : unitIndex;
    const count = slope && inSlope(unitIndex) ? slope.sections.length : 1;
    // The row takes the options of the rack being edited
    const units = design.units.map((u, i) => (i === start ? unit : u));
    const error = layUnderSlope(units, form, start, count);
    if (error) return error;
    lastEditAt.current = Date.now();
    trackPlanEvent("wall_fit", "sloped");
    trackPlanEvent("edit_size", "cols");
    trackPlanEvent("edit_size", "rows");
    setSelected(start);
    return null;
  };

  // Any edit makes it the customer's own design, so a bestseller name no
  // longer applies. Bestseller tags survive brand / caster / worktop edits;
  // a size change or a removed unit drops that bestseller (normalizeBestsellers).
  const updateUnit = (patch: Partial<TotePlanUnit>) => {
    lastEditAt.current = Date.now();
    for (const key of Object.keys(patch)) {
      if (key === "cols" || key === "rows") trackPlanEvent("edit_size", key);
      else trackPlanEvent("edit_option", key);
    }
    // Mini and 27-gal racks are separate products: switching one unit across
    // switches them all, with the new size limits (and no casters on minis).
    if (patch.toteType && isMiniUnit({ toteType: patch.toteType }) !== isMiniUnit(design.units[unitIndex])) {
      const toteType = patch.toteType as TotePlanToteType;
      const mini = isMiniUnit({ toteType });
      const maxRows = mini ? TOTE_PLAN_LIMITS.maxRowsMini : TOTE_PLAN_LIMITS.maxRows;
      const units = design.units.map(({ bestseller: _b, stack: _s, ...u }, i) =>
        refit(i, { ...u, toteType, rows: Math.min(u.rows, maxRows), hasWheels: mini ? false : u.hasWheels }),
      );
      setDesign({ units });
      if (slope && layUnderSlope(units, slope.form, slope.start, slope.sections.length)) setSlope(null);
      return;
    }
    if ("cols" in patch || "rows" in patch) {
      // Sized by hand: it's no longer fit to a wall.
      if (inSlope(unitIndex)) setSlope(null);
      setWalls(({ [unitIndex]: _gone, ...rest }) => rest);
      setDesign((d) => ({ units: normalizeBestsellers(d.units.map((u, i) => (i === unitIndex ? { ...withoutStack(u), ...patch } : u))) }));
      return;
    }
    if (slope && inSlope(unitIndex)) {
      // One row under one ceiling: every rack takes the option, then the row refits
      const units = design.units.map((u, i) => (inSlope(i) ? { ...u, ...patch } : u));
      setDesign({ units });
      if (layUnderSlope(units, slope.form, slope.start, slope.sections.length)) setSlope(null);
      return;
    }
    setDesign((d) => ({ units: normalizeBestsellers(d.units.map((u, i) => (i === unitIndex ? refit(i, { ...u, ...patch }) : u))) }));
  };
  /** The rack, resized to the wall it was fit to (if any) for its current options */
  const refit = (i: number, u: TotePlanUnit): TotePlanUnit => {
    const wall = walls[i];
    const size = wall && fitTotePlanToWall(wall.w, wall.h, u);
    return size ? { ...withoutStack(u), ...size } : u;
  };
  const fitToWall = (wall: Wall, size: { cols: number; rows: number }) => {
    lastEditAt.current = Date.now();
    trackPlanEvent("edit_size", "cols");
    trackPlanEvent("edit_size", "rows");
    if (slope && inSlope(unitIndex)) {
      // A flat ceiling after all: one rack in place of the row
      swapRacks(design.units.map((u, i) => (i === slope.start ? unit : u)), slope.start, slope.sections.length, [size]);
      setWalls((ws) => ({ ...ws, [slope.start]: wall }));
      setSelected(slope.start);
      setSlope(null);
      return;
    }
    setWalls((ws) => ({ ...ws, [unitIndex]: wall }));
    setDesign((d) => ({ units: normalizeBestsellers(d.units.map((u, i) => (i === unitIndex ? { ...withoutStack(u), ...size } : u))) }));
  };
  const addUnit = () => {
    lastEditAt.current = Date.now();
    trackPlanEvent("add_unit");
    setDesign((d) => {
      const { bestseller: _copied, stack: _levels, ...last } = d.units[d.units.length - 1] ?? DEFAULT_TOTE_PLAN_UNIT;
      return { units: [...d.units, last] };
    });
    setSelected(design.units.length);
  };
  const removeUnit = () => {
    if (inSlope(unitIndex)) setSlope(null);
    else if (slope && unitIndex < slope.start) setSlope({ ...slope, start: slope.start - 1 });
    setDesign((d) => ({ units: normalizeBestsellers(d.units.filter((_, i) => i !== unitIndex)) }));
    // Racks after the removed one move up a place, and their walls with them.
    setWalls((ws) =>
      Object.fromEntries(
        Object.entries(ws)
          .filter(([i]) => Number(i) !== unitIndex)
          .map(([i, w]) => [Number(i) > unitIndex ? Number(i) - 1 : Number(i), w]),
      ),
    );
    setSelected(Math.max(0, unitIndex - 1));
  };
  const pickBestseller = (picked: TotePlanDesign, mode: "replace" | "add") => {
    if (mode === "add") {
      setSelected(design.units.length);
      setDesign((d) => ({ units: normalizeBestsellers([...d.units, ...picked.units]) }));
    } else {
      setDesign(picked);
      setWalls({});
      setSlope(null);
      setSelected(0);
    }
    setPickerOpen(false);
  };
  const multi = design.units.length > 1;
  const letter = unitLetter(unitIndex);

  const size = useMemo(() => designOuterSize(design), [design]);
  const units = useUnits();
  /** Pro installers: the PDF plan is included, the 3D guide is bought like anyone else's */
  const proPdf = freeAccess?.hasFreeAccess === true && freeAccess.reason === "pro";
  const hasFree = freeAccess?.hasFreeAccess === true && !adminAsVisitor && !proPdf;
  const note = moduleNote(unit);

  const closeCheckout = useCallback(() => {
    trackPlanEvent("checkout_closed");
    setCheckout(null);
    showExitOfferRef.current("closed");
  }, []);

  /** This designer, this design, reopened in Safari / Chrome to pay with a wallet. */
  const escapeUrl = () => {
    let vid = "";
    try {
      vid = localStorage.getItem("sn_vid") ?? "";
    } catch {
      /* storage blocked */
    }
    const active = readOffer();
    const offerParam = promo
      ? `&promo=${encodeURIComponent(promo.code)}&pemail=${encodeURIComponent(promo.email)}`
      : active
        ? `&offer=${active.code}`
        : "";
    // The ad click id goes along: the new browser has none of Meta's cookies,
    // and the pixel there rebuilds _fbc from ?fbclid= (wallet buyers keep attribution)
    const click = storedFbclid();
    const fbclidParam = click ? `&fbclid=${encodeURIComponent(click.id)}` : "";
    return `${window.location.origin}${totePlanDesignHref(design, source, ref)}&pay=1${offerParam}${bundleOn ? "&mini=1" : ""}${vid ? `&vid=${vid}` : ""}${fbclidParam}`;
  };

  const handleBuy = async (from: "offer" | "sticky" | "auto" = "offer") => {
    // Tapped buy: the rack is sized (Meta's AddToCart)
    trackPlanEvent("size_done", undefined, { product: metaProduct.current });
    // The bar's buy: before or after touching the design
    trackPlanEvent("buy_click", from === "sticky" ? (lastEditAt.current ? "sticky_edited" : "sticky_untouched") : from);
    boughtTapped.current = true;
    setBuying(true);
    setError("");
    let visitorId: string | null = null;
    try {
      visitorId = localStorage.getItem("sn_vid"); // same id as page-view analytics
    } catch {
      /* storage blocked — the click still counts, just not per person */
    }
    // Meta: one InitiateCheckout id for the pixel and the server copy
    const metaCtx = metaBrowserContext(newMetaEventId("ic"));
    // A dropped connection must not leave the button spinning forever.
    // One offer per checkout: the promo code if applied, else a retention offer.
    const result = await (isMini
      ? // Mini: one price, no offers or codes; the plan link earns the owner price
        createDIYPlanCheckout(design, source, ref, visitorId, undefined, undefined, adminAsVisitor ? null : memberTokenRef.current, friend?.code, metaCtx)
      : promo
        ? createDIYPlanCheckout(design, source, ref, visitorId, promo.code, promo.email, undefined, friend?.code, metaCtx, bundleOn)
        : createDIYPlanCheckout(design, source, ref, visitorId, readOffer()?.code, undefined, undefined, friend?.code, metaCtx, bundleOn)
    ).catch(() => ({
      success: false as const,
      clientSecret: undefined,
      error: "We couldn't open checkout. Check your connection and try again.",
    }));
    setBuying(false);
    if (result.success && result.clientSecret) {
      // Same id the server used for its InitiateCheckout copy
      trackPlanEvent("checkout_open", from, { metaEventId: "metaEventId" in result ? result.metaEventId : undefined, product: metaProduct.current });
      setCheckout({ clientSecret: result.clientSecret });
    } else {
      setError(result.error || "Something went wrong. Please try again.");
    }
  };

  // ── The retention ("exit") offer ──────────────────────────────────────
  // Shown once per browser, only to visitors who'd pay (not Pro / admin /
  // All-Access owners), when they look like they're leaving:
  //   "closed"    closed the payment form without paying
  //   "hesitate"  saw the price 20s+ ago, no design edits for 45s, then
  //               scrolled back up above it
  //   "return"    came back to the tab after 5s+ away, having designed 30s+
  // Not to anyone with a promo code applied: the two never combine.
  // (Never on mini designs: the retention offers are priced for All-Access.)
  // Nor during the flash sale: it's cheaper than any of them.
  const canOffer = !hasFree && !activeMember && !promo && !isMini && !saleOn;
  const showExitOffer = (trigger: "closed" | "hesitate" | "return") => {
    // ("closed" fires while the panel is still closing, so it skips that check)
    if (!canOffer || exitOpen || lastChanceOpen || welcomeOpen || (checkout && trigger !== "closed") || offerAlreadySeen()) return;
    setOffer(activateOffer());
    setExitOpen(true);
    trackPlanEvent("exit_offer_shown", trigger);
  };
  // ── The final offer ───────────────────────────────────────────────────
  // Right after the $3-off offer is turned down (No thanks, the X, Escape or
  // the backdrop): same $16, plus the Ladder Building Jig plans free, sold on
  // the 3D build guide and asking a builder. Once per browser. Never for
  // anyone with a promo code, or holding an older, better offer (a $5-off link).
  const showLastChance = () => {
    if (!canOffer || lastChanceSeen()) return;
    const current = readOffer();
    if (current && totePlanOfferPrice(current.code) < TOTE_PLAN_FINAL_OFFER.price) return;
    // Already holding free jig plans (a come-back link): nothing new to offer.
    if (current && offerIncludesLadderJig(current.code)) return;
    markLastChanceSeen();
    setOffer(activateOffer(TOTE_PLAN_FINAL_OFFER.code));
    // A beat between the two, so it reads as a new offer, not the same one.
    window.setTimeout(() => setLastChanceOpen(true), 350);
    trackPlanEvent("last_chance_shown");
  };

  const showExitOfferRef = useRef(showExitOffer);
  showExitOfferRef.current = showExitOffer;

  const designerSince = useRef(Date.now());
  const offerSeenAt = useRef<number | null>(null);
  const boughtTapped = useRef(false);
  useEffect(() => {
    const onScroll = () => {
      const seen = offerSeenAt.current;
      // Scrolling back up is usually to keep designing: only count it once
      // they've sat on the price a while AND stopped editing for 45s.
      if (!seen || boughtTapped.current || Date.now() - seen < 20_000 || Date.now() - lastEditAt.current < 45_000) return;
      const el = document.getElementById("plan-tiers");
      // Offer now entirely below the screen: they scrolled back up past it.
      if (el && el.getBoundingClientRect().top > window.innerHeight + 40) showExitOfferRef.current("hesitate");
    };
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (
        hiddenAt &&
        Date.now() - hiddenAt > 5_000 &&
        Date.now() - designerSince.current > 30_000 &&
        Date.now() - lastEditAt.current > 20_000 &&
        !boughtTapped.current
      ) {
        showExitOfferRef.current("return");
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Arrived in Safari / Chrome from the in-app escape: open payment once we
  // know this isn't a Pro / admin (whose plans are free).
  const autoPayRan = useRef(false);
  useEffect(() => {
    if (!autoPay || autoPayRan.current || freeAccess === null || inApp) return;
    if (hasFree || member) return;
    autoPayRan.current = true;
    trackPlanEvent("autopay");
    handleBuy("auto");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPay, freeAccess, hasFree, inApp, member]);

  // Reached the $19 offer (scrolled to it, or the sticky bar disappeared).
  useEffect(() => {
    const el = document.getElementById("plan-tiers");
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        trackPlanEvent("offer_seen");
        // Scrolled down to the card after shaping the rack: sized (AddToCart)
        if (lastEditAt.current) trackPlanEvent("size_done", undefined, { product: metaProduct.current });
        offerSeenAt.current ??= Date.now();
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Which designer layout this visit saw, so the funnel can compare them.
  useEffect(() => trackPlanEvent("layout", "one_screen"), []);

  // Arrived to pay or with a design made earlier: start at the buy card.
  useEffect(() => {
    if (!arrivedToPay) return;
    const t = window.setTimeout(() => {
      document.getElementById("plan-tiers")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 400);
    return () => window.clearTimeout(t);
  }, [arrivedToPay]);

  /** "Not ready? Email this design to yourself": saves the email and design (plan_design_leads), emails a link back to it. */
  const sendDesign = async (email: string) => {
    let visitorId: string | null = null;
    try {
      visitorId = localStorage.getItem("sn_vid");
    } catch {
      /* storage blocked */
    }
    const r = await emailMyDesign({ email, design, offer: isMini ? null : readOffer()?.code ?? null, visitorId });
    if (r.ok) trackPlanEvent("email_design", "card");
    return r;
  };

  // The in-card buy button: the bar shows while it's off screen.
  const [buyInView, setBuyInView] = useState(true);
  useEffect(() => {
    const el = document.getElementById("plan-buy");
    if (!el) {
      setBuyInView(true);
      return;
    }
    const io = new IntersectionObserver(([e]) => setBuyInView(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [freeAccess, member, memberMini]);

  // All-Access owners: generate this design's plan at no charge and open it.
  const handleIncluded = async () => {
    if (!activeMember) return;
    setBuying(true);
    setError("");
    const result = await createIncludedPlan(activeMember.token, design);
    if (result.ok) {
      window.location.href = `/plans/build?token=${result.token}`;
      return;
    }
    setBuying(false);
    if (result.verify) {
      setMemberNote({ text: result.error, href: `/plans/library?token=${result.verify.token}` });
    } else {
      setError(result.error);
    }
  };

  // Prices on the two tote cards: what THIS visitor would pay for each product
  // (sale, offer, owner price), so the card they're on matches the buy button.
  const fullCardCents = saleOn ? TOTE_PLAN_FLASH_SALE.price : !isMini ? priceCents : TOTE_PLAN_ALL_ACCESS.price;
  const miniCardCents = saleOn ? TOTE_PLAN_FLASH_SALE.price : isMini ? priceCents : miniPrice.price;
  const regularCents = isMini ? miniPrice.regularPrice : TOTE_PLAN_ALL_ACCESS.price;
  const priceTag = saleOn
    ? `Cyber Monday price. Regular ${formatPlanPrice(regularCents)}.`
    : friendApplied
      ? `From ${friend!.name}: ${formatPlanPrice(FRIEND_DISCOUNT_CENTS)} off`
      : isMini
        ? miniPrice.ownerDiscount
          ? "All-Access owner price"
          : undefined
        : promo
          ? `${promo.label}: ${offerOffLabel(promo.price)}`
          : offer
            ? offerIncludesInventory(offer.code)
              ? `${offerOffLabel(priceCents)}, plus ${DIY_INVENTORY.name} free`
              : offerIncludesLadderJig(offer.code)
                ? `${offerOffLabel(priceCents)}, plus the jig plans free`
                : `${offerOffLabel(priceCents)} for 24 hours`
            : undefined;
  const includedFull = hasFree || !!member;
  const includedMini = hasFree || !!memberMini;
  const plansIncluded = hasFree || !!activeMember;
  // ── Welcome back ──────────────────────────────────────────────────────
  // A rack they designed on an earlier visit, and no other design in the
  // link: open the designer on it and say so, once per visit. Only for
  // visitors who'd pay; a buyer's device has its plan link (MEMBER_KEY).
  useEffect(() => {
    if (freeAccess === null || plansIncluded || proPdf || arrivedToPay || linkedDesign || lastEditAt.current || memberTokenRef.current) return;
    const saved = takeSavedDesign();
    if (!saved) return;
    setDesign(saved);
    setSelected(0);
    setWelcomeOpen(true);
    trackPlanEvent("return_banner_shown");
    // Decided once, when we know who they are
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freeAccess]);
  const closeWelcome = useCallback(() => {
    trackPlanEvent("return_banner_click", "keep");
    setWelcomeOpen(false);
  }, []);
  /** The buy bar: only for visitors who'd pay (not Pro / admin / owners), and not while checkout is open */
  const showBuyBar = !plansIncluded && !checkout;
  const dollars = (n: number) => `$${Math.round(n).toLocaleString()}`;

  /** "4×4 rack" / "3 racks": what the bar is selling */
  const rackLabel = multi ? `${design.units.length} racks` : `${unitSizeName(unit)}${isMiniUnit(unit) ? " mini" : ""} rack`;

  return (
    // One raised panel: the rack on top (beside the controls on desktop),
    // then its size and options, then the buy card. Nothing to tap through.
    <div
      ref={panelRef}
      className="overflow-clip rounded-3xl border border-[#2A3D5E] bg-[#15243A] shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)] lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]"
    >
      <div className="bg-[#EEF2F7] px-3 pb-2 pt-2 text-[#1B2A40] lg:px-5 lg:pb-5 lg:pt-5">
        <div className="lg:sticky lg:top-5">
          {/* ── The rack, first thing on the screen ── */}
          <div className="relative h-52 sm:h-80 lg:h-[460px] [@media(max-height:620px)]:h-36">
            {/* A floor under the rack, so it reads as a thing in a room */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 top-[58%] rounded-b-2xl bg-gradient-to-b from-transparent via-[#E2E8F0] to-[#D3DBE6]" aria-hidden />
            <div className="absolute inset-x-0 bottom-6 top-0 lg:bottom-8">
              {/* Every unit, built the way the plan builds it: 2×4 ripped rails, stacked tiers */}
              <PlanRack3D design={design} />
            </div>
            {/* All three measurements, read the same way, on the floor under the rack */}
            <p className="pointer-events-none absolute inset-x-0 bottom-0 text-center text-[15px] font-semibold tabular-nums text-[#3F5068] lg:text-base">
              {formatLengthIn(size.widthIn, units)} wide, {formatLengthIn(size.heightIn, units)} tall, {formatLengthIn(size.depthIn, units)} deep
              {multi ? ` (${design.units.length} racks)` : ""}
            </p>
            {!isMini && (
              <button
                type="button"
                onClick={() => {
                  trackPlanEvent("bestsellers");
                  setPickerOpen(true);
                }}
                className="absolute right-0 top-0 flex min-h-11 items-center gap-1.5 rounded-full border border-[#C9D3E0] bg-white/90 px-3.5 text-base font-bold text-[#1B2A40] shadow-sm backdrop-blur transition hover:border-[#F0B200]"
              >
                <Star className="h-4 w-4 fill-[#FFC42E] text-[#F0B200]" aria-hidden /> Bestsellers
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-col px-4 pb-6 pt-4 sm:px-5 lg:px-6 lg:pt-6">
        {/* ── Size: right under the rack, so every tap shows on it ── */}
        <section aria-labelledby="designer-size">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 id="designer-size" className="text-xl font-extrabold sm:text-2xl">
              How many totes?
            </h2>
            <UnitsToggle />
          </div>
          {multi && (
            <div className="mb-3 rounded-2xl bg-[#0E1A2B]/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-lg font-bold">
                  Editing rack <span className="text-[#FFC42E]">{letter}</span>
                </p>
                <button
                  type="button"
                  onClick={removeUnit}
                  className="flex min-h-12 items-center gap-1.5 rounded-xl px-3 text-base font-semibold text-[#C3CEDD] hover:text-red-300"
                >
                  <Trash2 className="h-4 w-4" aria-hidden /> Remove it
                </button>
              </div>
              <SystemMap
                design={design}
                highlight={(m) => m.unitIndex === unitIndex}
                onSelectUnit={setSelected}
                className="mx-auto mt-2 h-24 min-w-0 max-w-full"
                title="Your racks: tap one to edit it"
              />
              <p className="mt-1 text-center text-base text-[#C3CEDD]">Tap a rack to edit it</p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 min-[380px]:gap-3">
            <BigStepper
              label="Across"
              value={unit.cols}
              min={TOTE_PLAN_LIMITS.minCols}
              max={TOTE_PLAN_LIMITS.maxCols}
              onChange={(cols) => updateUnit({ cols })}
            />
            <BigStepper
              label="High"
              value={unit.rows}
              min={TOTE_PLAN_LIMITS.minRows}
              max={isMiniUnit(unit) ? TOTE_PLAN_LIMITS.maxRowsMini : TOTE_PLAN_LIMITS.maxRows}
              onChange={(rows) => updateUnit({ rows })}
            />
          </div>
          {note && <p className="mt-3 rounded-2xl bg-[#FFC42E]/10 px-4 py-3 text-base leading-snug text-[#FDE7A6]">{note}</p>}
          <div className="mt-2">
            <WallFit
              key={slope && inSlope(unitIndex) ? "slope" : unitIndex}
              unit={unit}
              wall={walls[unitIndex]}
              slope={slope && inSlope(unitIndex) ? slope : undefined}
              onFit={fitToWall}
              onFitSlope={fitToSlope}
            />
          </div>
          {design.units.length < TOTE_PLAN_LIMITS.maxUnits && (
            <button type="button" onClick={addUnit} className="flex min-h-12 items-center gap-2 text-lg font-bold text-[#C3CEDD] underline underline-offset-4 hover:text-white">
              <Plus className="h-5 w-5" aria-hidden /> Add another rack
            </button>
          )}
        </section>

        {/* ── Options: each one a single tap, already set to the bestseller's ── */}
        <section aria-label="Options" className="mt-5 space-y-5 border-t border-[#2A3D5E] pt-5">
          {slope && inSlope(unitIndex) && (
            <p className="rounded-2xl bg-[#FFC42E]/10 px-4 py-3 text-base leading-snug text-[#FDE7A6]" aria-live="polite">
              Fit under your sloped ceiling: {sectionsLabel(slope.sections)}. These apply to every rack in the row, and it refits as you
              change them.
            </p>
          )}
          {walls[unitIndex] && (
            <p className="rounded-2xl bg-[#FFC42E]/10 px-4 py-3 text-base leading-snug text-[#FDE7A6]" aria-live="polite">
              Fit to your {walls[unitIndex].w}&quot; × {walls[unitIndex].h}&quot; wall: {unit.cols} wide × {unit.rows} tall. It refits as
              you change these.
            </p>
          )}
          <div>
            <Choice
              question="Which totes?"
              value={isMiniUnit(unit)}
              onChange={(mini) => {
                if (mini === isMiniUnit(unit)) return;
                updateUnit({ toteType: mini ? "MINI" : "HDX" });
              }}
              options={[
                { value: false, label: "27-gallon", hint: `Most brands · ${includedFull ? "included" : formatPlanPrice(fullCardCents)}` },
                { value: true, label: "Mini 6.5 qt", hint: `HDX clear · ${includedMini ? "included" : formatPlanPrice(miniCardCents)}` },
              ]}
            />
            <p className="mt-2 text-base leading-snug text-[#C3CEDD]">
              {isMiniUnit(unit)
                ? `Bays are ${toFraction(MINI.opening)}" between uprights, sized for HDX 6.5 qt totes.`
                : 'The 21" bay fits most 27-gallon totes. Measure one of yours before you build.'}
            </p>
          </div>
          {!isMiniUnit(unit) && (
            <Choice
              question="Wheels"
              value={unit.hasWheels}
              onChange={(hasWheels) => updateUnit({ hasWheels })}
              options={[
                { value: true, label: "Rolling" },
                { value: false, label: "Stays put" },
              ]}
            />
          )}
          <Choice
            question="Top"
            value={unit.hasTop}
            onChange={(hasTop) => updateUnit({ hasTop })}
            options={[
              { value: true, label: "Plywood worktop" },
              { value: false, label: "Open" },
            ]}
          />
          <Choice
            question="Which way do the totes face?"
            value={unit.sideways === true}
            onChange={(sideways) => updateUnit({ sideways: sideways || undefined })}
            options={[
              { value: false, label: "Short end out", hint: `${unitDepthIn(false, isMiniUnit(unit))}" deep` },
              { value: true, label: "Long side out", hint: `${unitDepthIn(true, isMiniUnit(unit))}" deep` },
            ]}
          />
          {!isMiniUnit(unit) && unit.sideways && (
            <>
              {/* Sideways bays span the tote's long side, which differs by brand
                  more than the rails absorb — the plan is cut for one (@/lib/rails2x4). */}
              <Choice
                question="Which brand of totes? (long side out)"
                value={unit.toteType === "GM" ? "GM" : "HDX"}
                onChange={(toteType) => updateUnit({ toteType })}
                options={[
                  { value: "HDX", label: "HDX size", hint: `HDX, Performax: ${toFraction(bayOpeningSidewaysIn("HDX"))}" bays` },
                  { value: "GM", label: "Greenmade size", hint: `Greenmade, Project Source, Hyper Tough: ${toFraction(bayOpeningSidewaysIn("GM"))}" bays` },
                ]}
              />
              <p className="rounded-2xl bg-amber-400/10 px-4 py-3 text-base leading-snug text-amber-200">
                Long-side-out bays are cut for one brand. A Greenmade-size tote won&apos;t drop into an HDX bay, and an HDX
                tote falls through a Greenmade bay. Pick the totes you&apos;ll actually use.
              </p>
            </>
          )}
        </section>

        {/* ── The plans: one buy card, then what the build takes ── */}
        <section aria-label="Get the plans" className="mt-8">
          {cancelled && (
            <p className="mb-4 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-lg text-amber-200">
              Checkout was cancelled. Your design is still here.
            </p>
          )}
          {error && (
            <p role="alert" className="mb-4 rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-lg text-red-300">
              {error}
            </p>
          )}
              <div id="plan-tiers" className="mt-4 scroll-mt-60 lg:scroll-mt-6">
                {proPdf && (
                  <div className="mb-4 flex flex-col gap-3 rounded-3xl border-2 border-emerald-500/50 bg-emerald-500/5 p-5 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-lg font-bold text-emerald-300">
                        <Crown className="h-5 w-5" aria-hidden />
                        Included with Pro: the PDF plan
                      </p>
                      <p className="mt-1 text-base text-[#C3CEDD]">Cut list, shopping list and steps. The 3D build guide comes with a purchased plan.</p>
                    </div>
                    <Link
                      href={`/plans/build?access=pro&design=${encodeTotePlanDesign(design)}${design.name ? `&name=${encodeURIComponent(design.name)}` : ""}`}
                      className="flex min-h-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 px-5 text-lg font-extrabold text-white transition hover:bg-emerald-500"
                    >
                      Open the PDF plan
                    </Link>
                  </div>
                )}
                {hasFree ? (
                  <div className="rounded-3xl border-[3px] border-emerald-500/60 bg-emerald-500/5 p-6 text-center">
                    <p className="flex items-center justify-center gap-2 text-lg font-bold text-emerald-300">
                      <Crown className="h-5 w-5" aria-hidden />
                      {freeAccess?.reason === "admin" ? "Admin access" : "Included with Pro"}
                    </p>
                    <p className="mb-5 mt-1 text-lg text-[#C3CEDD]">{freeAccess?.reason === "admin" ? "Every plan, with the PDF and the 3D guide, at no charge." : "Every plan's PDF, at no charge."}</p>
                    <Link
                      href={`/plans/build?access=pro&design=${encodeTotePlanDesign(design)}${design.name ? `&name=${encodeURIComponent(design.name)}` : ""}`}
                      className="flex min-h-16 w-full items-center justify-center rounded-2xl bg-emerald-600 text-xl font-extrabold text-white transition hover:bg-emerald-500"
                    >
                      Open my build plan
                    </Link>
                    {freeAccess?.reason === "admin" && (
                      <button
                        type="button"
                        onClick={() => setCustomerView(true)}
                        className="mt-3 text-sm font-semibold text-stone-400 underline hover:text-stone-200"
                      >
                        View as a customer
                      </button>
                    )}
                  </div>
                ) : activeMember ? (
                  <IncludedPlanCard emailHint={activeMember.emailHint} loading={buying} onGenerate={handleIncluded} mini={isMini} />
                ) : (
                  <>
                    {adminAsVisitor && (
                      <p className="mb-4 rounded-2xl border border-slate-600 bg-slate-800/60 px-4 py-3 text-base text-stone-300">
                        Customer view: this is what a visitor who hasn&apos;t bought sees.{" "}
                        <button type="button" onClick={() => setCustomerView(false)} className="font-semibold text-yellow-400 underline hover:text-yellow-300">
                          Back to admin view
                        </button>
                      </p>
                    )}
                    {memberNote && (
                      <p className="mb-4 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-lg text-amber-200">
                        {memberNote.text}{" "}
                        {memberNote.href && (
                          <a href={memberNote.href} className="font-bold underline">
                            Confirm now
                          </a>
                        )}
                      </p>
                    )}
                    <div className="rounded-3xl border-[3px] border-[#FFC42E] bg-[#1B2D48] p-5 sm:p-6">
                      {/* The value first: lifetime, every size. A sale is a footnote to it. */}
                      <div className="flex items-end justify-between gap-3">
                        <div>
                          <p className="text-2xl font-extrabold leading-tight">Lifetime access</p>
                          <p className="text-lg text-[#C3CEDD]">Every {isMini ? "mini rack" : "size"} you design, for life</p>
                        </div>
                        <div className="shrink-0 text-right">
                          {priceCents < regularCents && (
                            <p className="text-lg font-bold leading-none text-[#C3CEDD] line-through">{formatPlanPrice(regularCents)}</p>
                          )}
                          <p className="text-5xl font-extrabold leading-none">{formatPlanPrice(priceCents)}</p>
                        </div>
                      </div>
                      {priceTag && <p className="mt-2 text-base font-semibold text-[#FFC42E]">{priceTag}</p>}
                      {needs && (
                        <p className="mt-2 text-base text-[#C3CEDD]">
                          Plans {formatPlanPrice(priceCents)} · typical materials ≈ {dollars(needs.materialsTotal)} at the hardware store
                        </p>
                      )}
                      <ul className="my-4 space-y-2">
                        {[
                          "Cut list and shopping list",
                          "3D step-by-step guide on your phone",
                          "Printable PDF",
                          `Plans for any other ${isMini ? "mini rack" : "size"}, free`,
                        ].map((item) => (
                          <li key={item} className="flex items-start gap-3 text-lg leading-snug">
                            <Check className="mt-0.5 h-6 w-6 shrink-0 text-[#FFC42E]" strokeWidth={3} aria-hidden />
                            {item}
                          </li>
                        ))}
                      </ul>
                      {bundleOffered && (
                        <label
                          className={`mb-4 flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 transition ${
                            bundleOn ? "border-[#FFC42E] bg-[#FFC42E]/10" : "border-[#2A3D5E] bg-[#13233A] hover:border-[#3F5068]"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={bundleOn}
                            onChange={(e) => {
                              setBundleMini(e.target.checked);
                              trackPlanEvent(e.target.checked ? "bundle_on" : "bundle_off");
                            }}
                            className="mt-1 h-6 w-6 shrink-0 accent-[#FFC42E]"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                              <span className="text-lg font-extrabold leading-snug">Add the Mini Tote Rack Plans</span>
                              <span className="whitespace-nowrap text-lg font-extrabold">
                                <span className="mr-1.5 text-base font-bold text-[#C3CEDD] line-through">{formatPlanPrice(TOTE_PLAN_MINI.price)}</span>
                                +{formatPlanPrice(TOTE_PLAN_MINI_BUNDLE.price)}
                              </span>
                            </span>
                            <span className="mt-1 block text-base leading-snug text-[#C3CEDD]">
                              Small racks for 6.5 qt totes: hardware, crafts, the pantry. Every mini size, for life.{" "}
                              <span className="font-semibold text-[#FFC42E]">Save {formatPlanPrice(TOTE_PLAN_MINI_BUNDLE.discount)} together.</span>
                            </span>
                          </span>
                        </label>
                      )}
                      <button
                        id="plan-buy"
                        type="button"
                        onClick={() => handleBuy("offer")}
                        disabled={buying}
                        className="flex min-h-16 w-full items-center justify-center gap-2 rounded-2xl bg-[#FFC42E] px-3 text-xl font-extrabold text-[#0E1A2B] shadow-[0_2px_0_#F0B200] transition hover:bg-[#FFD35C] active:translate-y-px disabled:opacity-60"
                      >
                        {buying && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
                        {buying ? "Opening checkout…" : `Get the plans for ${multi ? "these racks" : "this rack"} — ${formatPlanPrice(orderCents)}`}
                      </button>
                      <p className="mt-2 text-center text-base text-[#C3CEDD]">Instant access after payment. All sales final.</p>
                      {inApp && inApp.os !== "other" && (
                        <div className="mt-1">
                          <WalletEscape inApp={inApp} buildUrl={escapeUrl} variant="link" />
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          trackPlanEvent("sample", "interactive");
                          setSampleTier("interactive");
                        }}
                        className="mt-3 min-h-14 w-full rounded-2xl border-2 border-[#4A6087] px-3 text-lg font-bold transition hover:bg-[#2A3D5E]"
                      >
                        See a sample guide first
                      </button>
                      <EmailDesignLink onSend={sendDesign} />

                      {needs && <CutListPreview cuts={needs.cutPreview} />}

                      {/* Proof, at the moment of deciding */}
                      <div className="mt-4 border-t border-[#2A3D5E] pt-4">
                        {proof.quote && (
                          <figure className="m-0">
                            <div className="flex gap-0.5" role="img" aria-label={`${proof.quote.rating} out of 5 stars`}>
                              {Array.from({ length: 5 }, (_, i) => (
                                <Star key={i} className={`h-5 w-5 ${i < proof.quote!.rating ? "fill-[#FFC42E] text-[#FFC42E]" : "text-[#2A3D5E]"}`} aria-hidden />
                              ))}
                            </div>
                            <blockquote className="mt-1.5 text-lg leading-snug">&ldquo;{proof.quote.text}&rdquo;</blockquote>
                            <figcaption className="mt-1 text-base text-[#C3CEDD]">
                              {/^verified buyer$/i.test(proof.quote.name) ? "Verified buyer" : `${proof.quote.name}, verified buyer`}{proof.quote.meta ? `. ${proof.quote.meta}` : ""}
                            </figcaption>
                          </figure>
                        )}
                        <p className={`${proof.quote ? "mt-3" : ""} text-base text-[#C3CEDD]`}>
                          <strong className="text-white">{proof.buyers} homeowners</strong> bought these plans.{" "}
                          <strong className="text-white">{proof.proInstalls} racks</strong> built by our pros.
                          {ratings && (isMini ? ratings.mini : ratings.tote).total >= 3 && (
                            <>
                              {" "}
                              <strong className="text-white">{(isMini ? ratings.mini : ratings.tote).average.toFixed(1)} of 5</strong> from{" "}
                              {(isMini ? ratings.mini : ratings.tote).total} verified builders.
                            </>
                          )}
                        </p>
                      </div>

                      <div className="mt-3 grid gap-1 border-t border-[#2A3D5E] pt-3 text-lg">
                        <div className="flex flex-wrap gap-x-6">
                          <button type="button" onClick={() => { trackPlanEvent("sample", "pdf"); setSampleTier("pdf"); }} className="min-h-12 font-bold underline underline-offset-4 hover:text-[#FFC42E]">
                            See a sample PDF
                          </button>
                        </div>
                        {!isMini && !saleOn && TOTE_PLAN_FRIDAY.active && (
                          <PromoCode
                            promo={promo}
                            retentionActive={!!offer}
                            onApply={applyPromo}
                            onRemove={removePromo}
                            prefillCode={prefillPromo}
                          />
                        )}
                      </div>
                    </div>
                    <p className="mt-3 text-base text-[#C3CEDD]">
                      Already own the plans? Open any of your plans and tap &ldquo;Build another plan&rdquo;.
                    </p>
                  </>
                )}
              </div>
          <div className="mt-6">
            <BuildNeedsCard needs={needs} loading={needsLoading} />
          </div>
          <div className="mt-6">
            {/* Back to an installer: the referring one, or a local pro by ZIP */}
            <BuildItForMe
              design={design}
              referral={ref}
              onBackToPlans={() => document.getElementById("plan-tiers")?.scrollIntoView({ behavior: "smooth" })}
            />
          </div>
        </section>

        {/* ── The buy bar: pinned to the bottom from the first second, with the
            rack and what it costs to build, so anyone already sold can buy.
            Hides while the card's own button is on screen. ── */}
        {showBuyBar && !buyInView && !exitOpen && !lastChanceOpen && !welcomeOpen && (
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#2A3D5E] bg-[#0E1A2B]/95 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-12px_30px_-12px_rgba(0,0,0,0.8)] backdrop-blur">
            <div className="mx-auto flex max-w-3xl items-center gap-3 px-4">
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-lg font-extrabold">Your {rackLabel}</p>
                <p className="truncate text-[15px] text-[#C3CEDD]" aria-live="polite">
                  {needs ? `Materials ≈ ${dollars(needs.materialsTotal)}` : "Every size, for life"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleBuy("sticky")}
                disabled={buying}
                className="flex min-h-14 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-[#FFC42E] px-4 text-[17px] font-extrabold text-[#0E1A2B] shadow-[0_2px_0_#F0B200] transition hover:bg-[#FFD35C] active:translate-y-px disabled:opacity-60 sm:px-6 sm:text-xl"
              >
                {buying && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
                {buying ? "Opening…" : `Get the plans — ${formatPlanPrice(orderCents)}`}
              </button>
            </div>
            {error && (
              <p role="alert" className="mx-auto mt-1 max-w-3xl px-4 text-base text-red-300">
                {error}
              </p>
            )}
          </div>
        )}

        <BestsellersLightbox
          open={pickerOpen}
          currentName={design.name}
          currentUnitCount={design.units.length}
          onClose={() => setPickerOpen(false)}
          onPick={pickBestseller}
        />

        {sampleTier && <PlanSampleLightbox tier={sampleTier} onClose={() => setSampleTier(null)} />}
        {welcomeOpen && !plansIncluded && (
          <WelcomeBack
            title={`Your ${rackLabel} ${multi ? "are" : "is"} still here`}
            size={`${formatLengthIn(size.widthIn, units)} wide, ${formatLengthIn(size.heightIn, units)} tall, ${formatLengthIn(size.depthIn, units)} deep`}
            materials={needs && !needsLoading ? dollars(needs.materialsTotal) : null}
            price={formatPlanPrice(orderCents)}
            buying={buying}
            onKeep={closeWelcome}
            onBuy={async () => {
              trackPlanEvent("return_banner_click", "buy");
              await handleBuy("offer");
              setWelcomeOpen(false);
            }}
            onEmail={async (email) => {
              const r = await sendDesign(email);
              if (r.ok) trackPlanEvent("return_banner_click", "email");
              return r;
            }}
          />
        )}
        {exitOpen && (
          <ExitOffer
            designName={totePlanName(design)}
            price={formatPlanPrice(totePlanOfferPrice(offer?.code ?? TOTE_PLAN_EXIT_OFFER.code))}
            wasPrice={formatPlanPrice(TOTE_PLAN_ALL_ACCESS.price)}
            off={offerOffLabel(totePlanOfferPrice(offer?.code ?? TOTE_PLAN_EXIT_OFFER.code))}
            wallet={inApp && inApp.os !== "other" ? <WalletEscape inApp={inApp} buildUrl={escapeUrl} /> : undefined}
            buying={buying}
            onBuy={async () => {
              trackPlanEvent("exit_offer_buy");
              await handleBuy("offer");
              setExitOpen(false);
            }}
            onEmail={async (email) => {
              let visitorId: string | null = null;
              try {
                visitorId = localStorage.getItem("sn_vid");
              } catch {
                /* storage blocked */
              }
              const r = await emailMyDesign({ email, design, offer: offer?.code ?? TOTE_PLAN_EXIT_OFFER.code, visitorId });
              if (r.ok) trackPlanEvent("exit_offer_email");
              return r;
            }}
            onClose={() => {
              trackPlanEvent("exit_offer_dismiss", "close");
              setExitOpen(false);
              showLastChance();
            }}
            onDecline={() => {
              trackPlanEvent("exit_offer_dismiss", "no_thanks");
              setExitOpen(false);
              showLastChance();
            }}
          />
        )}
        {lastChanceOpen && (
          <ExitOffer
            designName={totePlanName(design)}
            price={formatPlanPrice(TOTE_PLAN_FINAL_OFFER.price)}
            wasPrice={formatPlanPrice(TOTE_PLAN_ALL_ACCESS.price)}
            off={offerOffLabel(TOTE_PLAN_FINAL_OFFER.price)}
            eyebrow="Okay, one last thing"
            headline={`${offerOffLabel(TOTE_PLAN_FINAL_OFFER.price)}, plus the jig plans free`}
            badge="Final offer"
            bonus={
              <ul className="mt-3 space-y-2 [@media(min-height:700px)]:mt-4 [@media(min-height:700px)]:space-y-2.5">
                <li className="flex items-start gap-3 rounded-2xl border border-yellow-400/30 bg-yellow-400/[0.06] p-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-yellow-400/15">
                    <Box className="h-5 w-5 text-yellow-300" aria-hidden />
                  </span>
                  <span className="min-w-0 text-sm leading-snug text-stone-300">
                    <b className="block text-white">The only tote rack plans with a 3D build guide</b>
                    Turn, zoom and step through every cut. Made for first-timers and pros alike.
                  </span>
                </li>
                <li className="flex items-start gap-3 rounded-2xl border border-slate-700 bg-slate-800/40 p-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-400/15">
                    <MessageCircle className="h-5 w-5 text-sky-300" aria-hidden />
                  </span>
                  <span className="min-w-0 text-sm leading-snug text-stone-300">
                    <b className="block text-white">Ask a builder</b>
                    Stuck on a step? Ask from your plan, and a real builder answers when you need one.
                  </span>
                </li>
                <li className="flex items-start gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-400/[0.07] p-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-400/15">
                    <Gift className="h-5 w-5 text-emerald-300" aria-hidden />
                  </span>
                  <span className="min-w-0 text-sm leading-snug text-stone-300">
                    <span className="flex flex-wrap items-baseline gap-x-2 font-bold text-white">
                      {LADDER_JIG_NAME} plans
                      <span className="text-xs font-semibold text-stone-500 line-through">{formatPlanPrice(LADDER_JIG_PRICE)}</span>
                      <span className="text-xs font-bold text-emerald-300">Free</span>
                    </span>
                    Every ladder square and identical, faster. Only with this offer.
                  </span>
                </li>
              </ul>
            }
            wallet={inApp && inApp.os !== "other" ? <WalletEscape inApp={inApp} buildUrl={escapeUrl} /> : undefined}
            buying={buying}
            onBuy={async () => {
              trackPlanEvent("last_chance_buy");
              await handleBuy("offer");
              setLastChanceOpen(false);
            }}
            onEmail={async (email) => {
              let visitorId: string | null = null;
              try {
                visitorId = localStorage.getItem("sn_vid");
              } catch {
                /* storage blocked */
              }
              const r = await emailMyDesign({ email, design, offer: TOTE_PLAN_FINAL_OFFER.code, visitorId });
              if (r.ok) trackPlanEvent("exit_offer_email", "last_chance");
              return r;
            }}
            onClose={() => {
              trackPlanEvent("last_chance_dismiss");
              setLastChanceOpen(false);
            }}
          />
        )}
        {checkout && (
          <EmbeddedCheckoutPanel
            clientSecret={checkout.clientSecret}
            onClose={closeCheckout}
            notice={
              <>
                {inApp && inApp.os !== "other" && <WalletEscape inApp={inApp} buildUrl={escapeUrl} variant="bar" />}
              </>
            }
          />
        )}

      </div>
    </div>
  );
}

// ── Pieces of the designer ───────────────────────────────────────────────

function BigStepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  const btn =
    "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-[#2A3D5E] bg-[#1B2D48] text-white transition hover:border-[#FFC42E] disabled:opacity-30 min-[380px]:h-12 min-[380px]:w-12 sm:h-14 sm:w-14";
  return (
    <div className="rounded-2xl bg-[#0E1A2B]/60 p-2 min-[380px]:p-2.5 sm:p-3">
      <p className="text-center text-lg font-bold">{label}</p>
      <div className="mt-2 flex items-center justify-between">
        <button type="button" aria-label={`Fewer: ${label}`} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} className={btn}>
          <Minus className="h-6 w-6" aria-hidden />
        </button>
        <output className="min-w-[2ch] text-center text-2xl font-extrabold tabular-nums min-[380px]:text-3xl" aria-live="polite">
          {value}
        </output>
        <button type="button" aria-label={`More: ${label}`} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} className={btn}>
          <Plus className="h-6 w-6" aria-hidden />
        </button>
      </div>
    </div>
  );
}

function Choice<T extends string | boolean>({
  question,
  value,
  options,
  onChange,
}: {
  question: string;
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-lg font-bold">{question}</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map((opt) => {
          const on = opt.value === value;
          return (
            <button
              key={String(opt.value)}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(opt.value)}
              className={`min-h-14 rounded-xl px-4 py-2 text-left text-lg font-bold leading-snug transition ${
                on ? "border-[3px] border-[#FFC42E] bg-[#1B2D48]" : "border-2 border-[#2A3D5E] bg-[#15243A] text-[#E1E7EF] hover:border-[#4A6087]"
              }`}
            >
              {opt.label}
              {opt.hint && <span className="block text-base font-normal text-[#C3CEDD]">{opt.hint}</span>}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** The designer, for /plans. Reads the URL (?design=, ?offer=…), so it renders in the browser. */
export default function PlansDesignerSection({ proof }: { proof: DesignerProof }) {
  return (
    <Suspense
      fallback={
        <div className="flex h-[480px] items-center justify-center rounded-3xl bg-[#EEF2F7]">
          <Loader2 className="h-8 w-8 animate-spin text-[#1B2A40]" aria-label="Loading the designer" />
        </div>
      }
    >
      <PlansDesigner proof={proof} />
    </Suspense>
  );
}
