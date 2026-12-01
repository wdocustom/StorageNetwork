"use client";

// ═══════════════════════════════════════════════════════════════════════════
// DIY PLANS — design a tote organizer system and buy its plans on one page
//
// Customers size each unit (any size the designer allows — big walls are
// split into 8'-stock modules automatically) against a live 3D preview and
// a module map, with the two plan tiers right underneath.
//
// Arrives pre-filled from every hand-off point:
//   ?design=H2x4t.H2x2t.H2x4t&name=Indiana%20Joe   designer / quote / email
//   ?config={…}                                     legacy single-unit links
//   &utm_source=designer|quote_page|quote_email…    carried to Stripe metadata
//
// Pro subscribers and admins skip Stripe; /plans/build re-verifies them.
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
import Image from "next/image";
import Link from "next/link";
import { Crown, Gift, Layers, Loader2, Plus, Ruler, Trash2 } from "lucide-react";
import { DIY_INVENTORY } from "@/lib/diy-inventory";
import { createDIYPlanCheckout, checkDIYPlanAccess, checkPlanPromo, checkFriendCode, getMiniPlanPrice } from "@/app/actions/diy-plan-checkout";
import SystemMap from "@/components/plans/SystemMap";
import UnitsToggle from "@/components/plans/UnitsToggle";
import { formatLengthIn, useUnits } from "@/lib/measure-units";
import { Segmented, Stepper } from "@/components/designer/controls";
import PlanRack3D from "@/components/plans/PlanRack3D";
import BuildNeedsCard from "@/components/plans/BuildNeedsCard";
import BuildItForMe from "@/components/plans/BuildItForMe";
import EmbeddedCheckoutPanel from "@/components/payments/EmbeddedCheckoutPanel";
import { AllAccessOffer, IncludedPlanCard } from "@/components/plans/AllAccessOffer";
import StickyPlanCta from "@/components/plans/StickyPlanCta";
import { checkAllAccess, createIncludedPlan } from "@/app/actions/tote-plan-access";
import { PlanSampleLightbox, PlanSampleThumb } from "@/components/plans/PlanSample";
import { BestsellersButton, BestsellersLightbox } from "@/components/plans/PlanBestsellers";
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
import { toFraction } from "@/lib/utils";
import { metaTrack } from "@/lib/meta-pixel";
import {
  DEFAULT_TOTE_PLAN_DESIGN,
  DEFAULT_TOTE_PLAN_UNIT,
  TOTE_PLAN_LIMITS,
  designFromSearchParams,
  designModules,
  designOuterSize,
  encodeTotePlanDesign,
  fitTotePlanToWall,
  normalizeBestsellers,
  splitHeight,
  splitWidth,
  totePlanDesignHref,
  TOTE_PLAN_ALL_ACCESS,
  TOTE_PLAN_MINI,
  isMiniDesign,
  isMiniUnit,
  unitDepthIn,
  bayOpeningSidewaysIn,
  type TotePlanToteType,
  TOTE_PLAN_EXIT_OFFER,
  TOTE_PLAN_FLASH_SALE,
  planFlashSaleOn,
  TOTE_PLAN_LAST_CHANCE,
  isRetentionOffer,
  normalizePromoCode,
  offerIncludesInventory,
  offerIncludesLadderJig,
  offerOffLabel,
  totePlanOfferPrice,
  formatPlanPrice,
  totePlanName,
  totePlanSummary,
  type TotePlanDesign,
  type TotePlanTier,
  type TotePlanUnit,
  unitLetter,
} from "@/lib/tote-plans";



// ── Controls ─────────────────────────────────────────────────────────────

function WallFit({
  unit,
  onFit,
}: {
  unit: TotePlanUnit;
  onFit: (size: { cols: number; rows: number }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [w, setW] = useState("");
  const [h, setH] = useState("");
  const [msg, setMsg] = useState("");

  const fit = () => {
    const result = fitTotePlanToWall(Number(w), Number(h), unit);
    if (!result) {
      setMsg("That space is too small for even one tote.");
      return;
    }
    onFit(result);
    trackPlanEvent("wall_fit");
    setMsg(`Fits ${result.cols} wide × ${result.rows} tall.`);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 text-xs font-semibold text-yellow-400 hover:text-yellow-300"
      >
        <Ruler className="h-3.5 w-3.5" />
        Not sure? Fit it to my wall
      </button>
    );
  }

  return (
    <div className="rounded-xl border border-slate-700 bg-slate-800/40 p-3">
      <div className="mb-2 text-xs text-stone-400">Measure the space you have, in inches.</div>
      <div className="flex gap-2">
        <input
          inputMode="decimal"
          value={w}
          onChange={(e) => setW(e.target.value)}
          placeholder="Width"
          aria-label="Wall width in inches"
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-stone-600 focus:border-yellow-400"
        />
        <input
          inputMode="decimal"
          value={h}
          onChange={(e) => setH(e.target.value)}
          placeholder="Height"
          aria-label="Wall height in inches"
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-stone-600 focus:border-yellow-400"
        />
        <button
          type="button"
          onClick={fit}
          disabled={!w || !h}
          className="shrink-0 rounded-lg bg-yellow-400 px-4 text-sm font-bold text-gray-950 transition hover:bg-yellow-300 disabled:opacity-50"
        >
          Fit
        </button>
      </div>
      {msg && <p className="mt-2 text-xs text-stone-400">{msg}</p>}
    </div>
  );
}

function moduleNote(unit: TotePlanUnit): string | null {
  const mini = isMiniUnit(unit);
  const widths = splitWidth(unit.cols, unit.sideways, mini);
  const tiers = splitHeight(unit.rows, mini);
  if (widths.length === 1 && tiers.length === 1) return null;
  const parts: string[] = [];
  if (widths.length > 1) parts.push(`${widths.length} modules side by side (${widths.join(" + ")} wide)`);
  if (tiers.length > 1) parts.push(`${tiers.length} stacked tiers (${tiers.join(" + ")} tall)`);
  return `Built as ${parts.join(" and ")} so every part fits an 8' board. Your plan walks you through each module.`;
}

/** This device's All-Access plan link, once the buyer has used it here. */
const MEMBER_KEY = "sn_plan_member";

// ── Page ─────────────────────────────────────────────────────────────────

function PlansDesigner() {
  const searchParams = useSearchParams();
  const [design, setDesign] = useState<TotePlanDesign>(
    () => designFromSearchParams(searchParams) ?? DEFAULT_TOTE_PLAN_DESIGN,
  );
  const [selected, setSelected] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [buying, setBuying] = useState(false);
  // Open checkout panel: Stripe's form, embedded in this page.
  const [checkout, setCheckout] = useState<{ clientSecret: string } | null>(null);
  // All-Access owner: their plan link (from ?member= or this device), checked server-side.
  const [member, setMember] = useState<{ token: string; emailHint: string } | null>(null);
  const [memberNote, setMemberNote] = useState<{ text: string; href?: string } | null>(null);
  // Mini Tote Rack Plans are their own product: owned separately, and 27-gal
  // owners pay the owner price (both checked server-side from the plan link).
  const isMini = isMiniDesign(design);
  const [memberMini, setMemberMini] = useState<{ token: string; emailHint: string } | null>(null);
  // The flash sale beats every other price (createDIYPlanCheckout prices it).
  // Read from the clock after mount: the page HTML can be prerendered.
  const [saleOn, setSaleOn] = useState(false);
  useEffect(() => setSaleOn(planFlashSaleOn()), []);
  const [miniPrice, setMiniPrice] = useState<{ price: number; regularPrice: number; ownerDiscount: boolean }>({
    price: TOTE_PLAN_MINI.price,
    regularPrice: TOTE_PLAN_MINI.price,
    ownerDiscount: false,
  });
  const memberTokenRef = useRef<string | null>(null);
  /** The owner whose plans cover THIS design (mini or 27-gal) */
  const activeMember = isMini ? memberMini : member;
  const [sampleTier, setSampleTier] = useState<TotePlanTier | null>(null);
  const [error, setError] = useState("");
  const [freeAccess, setFreeAccess] = useState<{ hasFreeAccess: boolean; reason?: "pro" | "admin" } | null>(null);
  // Read once: the URL is rewritten as the design changes
  const [cancelled] = useState(() => searchParams.get("cancelled") === "1");
  const [source] = useState(() => searchParams.get("utm_source") ?? undefined);
  // Keep the rest of the visit's tags (e.g. which video: utm_campaign) in the
  // URL as it's rewritten, so page-view analytics still sees them.
  const [keptUtm] = useState(() =>
    ["utm_medium", "utm_campaign"]
      .map((k) => [k, searchParams.get(k)] as const)
      .filter(([, v]) => v)
      .map(([k, v]) => `&${k}=${encodeURIComponent(v!.slice(0, 60))}`)
      .join(""),
  );
  // Installer whose link brought the customer here — remembered (no expiry)
  // so they're credited even if the customer buys on a later visit.
  const [ref] = useState(() => cleanReferralId(searchParams.get("ref")));
  // Arrived from Facebook / Instagram's "Buy with Apple / Google Pay": open
  // the payment form straight away (read once; the URL is rewritten below).
  const [autoPay] = useState(() => searchParams.get("pay") === "1");
  // When the visitor last changed their design: the exit offer never
  // interrupts someone who is still designing.
  const lastEditAt = useRef(0);
  // Facebook / Instagram's in-app browser hides Apple Pay and Google Pay.
  const [inApp, setInApp] = useState<InAppBrowser | null>(null);
  useEffect(() => {
    setInApp(detectInAppBrowser(navigator.userAgent));
    metaTrack("ViewContent", { content_name: "Tote rack designer", currency: "USD", value: 19 });
  }, []);

  // The retention offer ($3 off): active in this browser for 24h once
  // shown, or when opened from an "email me my design" link (?offer=save3;
  // older links carry save5 and keep their $5 off).
  const [offer, setOffer] = useState<ActiveOffer | null>(null);
  const [exitOpen, setExitOpen] = useState(false);
  // The last-chance offer, after "No thanks" on the exit offer (see showLastChance).
  const [lastChanceOpen, setLastChanceOpen] = useState(false);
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
    } else if (code) {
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

  useEffect(() => {
    checkDIYPlanAccess().then(setFreeAccess);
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
  }, [design, source, ref, keptUtm]);

  const unitIndex = Math.min(selected, design.units.length - 1);
  const unit = design.units[unitIndex];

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
      setDesign((d) => ({
        units: d.units.map(({ bestseller: _b, ...u }) => ({ ...u, toteType, rows: Math.min(u.rows, maxRows), hasWheels: mini ? false : u.hasWheels })),
      }));
      return;
    }
    setDesign((d) => ({ units: normalizeBestsellers(d.units.map((u, i) => (i === unitIndex ? { ...u, ...patch } : u))) }));
  };
  const addUnit = () => {
    lastEditAt.current = Date.now();
    trackPlanEvent("add_unit");
    setDesign((d) => {
      const { bestseller: _copied, ...last } = d.units[d.units.length - 1] ?? DEFAULT_TOTE_PLAN_UNIT;
      return { units: [...d.units, last] };
    });
    setSelected(design.units.length);
  };
  const removeUnit = () => {
    setDesign((d) => ({ units: normalizeBestsellers(d.units.filter((_, i) => i !== unitIndex)) }));
    setSelected(Math.max(0, unitIndex - 1));
  };
  const pickBestseller = (picked: TotePlanDesign, mode: "replace" | "add") => {
    if (mode === "add") {
      setSelected(design.units.length);
      setDesign((d) => ({ units: normalizeBestsellers([...d.units, ...picked.units]) }));
    } else {
      setDesign(picked);
      setSelected(0);
    }
    setPickerOpen(false);
  };
  const multi = design.units.length > 1;
  const letter = unitLetter(unitIndex);

  const size = useMemo(() => designOuterSize(design), [design]);
  const moduleCount = useMemo(() => designModules(design).modules.length, [design]);
  const units = useUnits();
  const hasFree = freeAccess?.hasFreeAccess === true;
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
    return `${window.location.origin}${totePlanDesignHref(design, source, ref)}&pay=1${offerParam}${vid ? `&vid=${vid}` : ""}`;
  };

  const handleBuy = async (from: "offer" | "sticky" | "auto" = "offer") => {
    trackPlanEvent("buy_click", from);
    boughtTapped.current = true;
    setBuying(true);
    setError("");
    let visitorId: string | null = null;
    try {
      visitorId = localStorage.getItem("sn_vid"); // same id as page-view analytics
    } catch {
      /* storage blocked — the click still counts, just not per person */
    }
    // A dropped connection must not leave the button spinning forever.
    // One offer per checkout: the promo code if applied, else a retention offer.
    const result = await (isMini
      ? // Mini: one price, no offers or codes; the plan link earns the owner price
        createDIYPlanCheckout(design, source, ref, visitorId, undefined, undefined, memberTokenRef.current, friend?.code)
      : promo
        ? createDIYPlanCheckout(design, source, ref, visitorId, promo.code, promo.email, undefined, friend?.code)
        : createDIYPlanCheckout(design, source, ref, visitorId, readOffer()?.code, undefined, undefined, friend?.code)
    ).catch(() => ({
      success: false as const,
      clientSecret: undefined,
      error: "We couldn't open checkout. Check your connection and try again.",
    }));
    setBuying(false);
    if (result.success && result.clientSecret) {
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
    if (!canOffer || exitOpen || lastChanceOpen || (checkout && trigger !== "closed") || offerAlreadySeen()) return;
    setOffer(activateOffer());
    setExitOpen(true);
    trackPlanEvent("exit_offer_shown", trigger);
  };
  // ── The last-chance offer ─────────────────────────────────────────────
  // Right after "No thanks" on the $3-off offer: same $16, plus Smart
  // Inventory free. Once per browser. Never for anyone with a promo code,
  // or holding an older, better offer (a $5-off link).
  const showLastChance = () => {
    if (!canOffer || lastChanceSeen()) return;
    const current = readOffer();
    if (current && totePlanOfferPrice(current.code) < TOTE_PLAN_LAST_CHANCE.price) return;
    // A come-back link's free jig plans beat the last-chance add-on: keep it.
    if (current && offerIncludesLadderJig(current.code)) return;
    markLastChanceSeen();
    setOffer(activateOffer(TOTE_PLAN_LAST_CHANCE.code));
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
    if (freeAccess.hasFreeAccess || member) return;
    autoPayRan.current = true;
    trackPlanEvent("autopay");
    handleBuy("auto");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPay, freeAccess, inApp, member]);

  // Reached the $19 offer (scrolled to it, or the sticky bar disappeared).
  useEffect(() => {
    const el = document.getElementById("plan-tiers");
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        trackPlanEvent("offer_seen");
        offerSeenAt.current ??= Date.now();
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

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

  return (
    <main className="min-h-screen bg-slate-950">
      <header className="border-b border-slate-800 bg-slate-900 px-4 py-4">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <a href="/plans">
            <Image src="/landing_page_logo.png" alt="Storage Network" width={36} height={36} className="rounded" />
          </a>
          <div className="flex-1">
            <h1 className="text-sm font-bold text-white">Tote Organizer Plans</h1>
            <p className="text-[10px] text-stone-500">Design it · Get the plans · Build it yourself</p>
          </div>
          <Link href="/plans" className="text-[11px] font-semibold text-stone-500 transition hover:text-stone-300">
            All plans
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        {cancelled && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-400">
            Checkout was cancelled. Your design is still here.
          </div>
        )}

        {/* ── Step 1: design ── */}
        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
          <div className="relative h-64 bg-white sm:h-80">
            {/* Every unit, built the way the plan builds it: 2×4 ripped rails, stacked tiers */}
            <PlanRack3D design={design} />
            <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
              <div className="pointer-events-none rounded-lg bg-slate-900/85 px-3 py-1.5 backdrop-blur">
                <p className="font-mono text-[11px] text-stone-300">
                  {formatLengthIn(size.widthIn, units)} W × {formatLengthIn(size.heightIn, units)} H × {formatLengthIn(size.depthIn, units)} D
                </p>
              </div>
              <UnitsToggle />
            </div>
            <div className={`absolute right-3 top-3 ${isMini ? "hidden" : ""}`}>
              <BestsellersButton
                onClick={() => {
                  trackPlanEvent("bestsellers");
                  setPickerOpen(true);
                }}
              />
            </div>
          </div>

          {/* Whole system */}
          <div className="border-b border-slate-800 bg-slate-950/40 px-4 py-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold text-white">
                <Layers className="h-3.5 w-3.5 text-yellow-400" />
                {totePlanName(design)}
              </p>
              <p className="shrink-0 font-mono text-[11px] text-stone-400">
                {design.units.length} unit{multi ? "s" : ""} · {moduleCount} module{moduleCount === 1 ? "" : "s"}
              </p>
            </div>
            <div className="flex items-end justify-center gap-2">
              <SystemMap
                design={design}
                highlight={(m) => multi && m.unitIndex === unitIndex}
                onSelectUnit={setSelected}
                className="h-24 min-w-0 max-w-full"
                title="Your units — tap one to edit it"
              />
              {design.units.length < TOTE_PLAN_LIMITS.maxUnits && (
                <button
                  type="button"
                  onClick={addUnit}
                  aria-label="Add a unit"
                  title="Add a unit"
                  className="mb-1 flex h-14 w-9 shrink-0 items-center justify-center rounded-md border border-dashed border-slate-600 text-stone-400 transition hover:border-yellow-400 hover:text-yellow-400"
                >
                  <Plus className="h-4 w-4" />
                </button>
              )}
            </div>
            {multi && <p className="mt-1 text-center text-[10px] text-stone-600">Tap a unit to edit it</p>}
          </div>

          <div className="space-y-4 p-4">
            {multi && (
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-white">
                  Editing Unit <span className="text-yellow-400">{letter}</span>
                </p>
                <button
                  type="button"
                  onClick={removeUnit}
                  className="flex items-center gap-1 text-[11px] font-semibold text-stone-500 transition hover:text-red-400"
                >
                  <Trash2 className="h-3 w-3" />
                  Remove unit
                </button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Stepper
                label="Totes wide"
                value={unit.cols}
                min={TOTE_PLAN_LIMITS.minCols}
                max={TOTE_PLAN_LIMITS.maxCols}
                onChange={(cols) => updateUnit({ cols })}
              />
              <Stepper
                label="Totes tall"
                value={unit.rows}
                min={TOTE_PLAN_LIMITS.minRows}
                max={isMiniUnit(unit) ? TOTE_PLAN_LIMITS.maxRowsMini : TOTE_PLAN_LIMITS.maxRows}
                onChange={(rows) => updateUnit({ rows })}
              />
            </div>
            {note && <p className="rounded-xl bg-yellow-400/5 px-3 py-2 text-[11px] text-yellow-200/80">{note}</p>}
            <WallFit unit={unit} onFit={updateUnit} />
            <Segmented
              label="Totes"
              // One universal 27-gal bay: older Greenmade designs show as 27 gallon too
              value={isMiniUnit(unit) ? "MINI" : "HDX"}
              onChange={(toteType) => {
                if (toteType === "HDX" && unit.toteType === "GM") return;
                updateUnit({ toteType });
              }}
              options={[
                { value: "HDX", label: "27 gallon", hint: "HDX, Greenmade & most brands" },
                { value: "MINI", label: "Mini 6.5 qt", hint: "HDX 6.5 qt · Mini Tote Rack" },
              ]}
            />
            <p className="-mt-1 text-[11px] leading-snug text-stone-500">
              {isMiniUnit(unit)
                ? `Bays are ${toFraction(MINI.opening)}" between uprights, sized for HDX 6.5 qt totes (8" × 12-3/4" lid). Measure yours before you build.`
                : unit.sideways
                  ? "Sideways bays are sized to your tote brand: pick it below. (Standard-direction racks use a universal 21\" opening that fits most 27-gallon brands.)"
                  : 'The 21" opening between uprights is universal: it should fit most brands of 27-gallon totes (HDX, Greenmade and others). Double-check your totes\' measurements before you build.'}
            </p>
            <Segmented
              label="Tote direction"
              value={unit.sideways === true}
              onChange={(sideways) => updateUnit({ sideways: sideways || undefined })}
              options={[
                { value: false, label: "Standard", hint: `Short end out · ${unitDepthIn(false, isMiniUnit(unit))}" deep` },
                { value: true, label: "Sideways", hint: `Long side out · ${unitDepthIn(true, isMiniUnit(unit))}" deep` },
              ]}
            />
            {!isMiniUnit(unit) && unit.sideways && (
              <>
                {/* Sideways bays span the tote's long side, which differs by brand
                    more than the rails absorb — the plan is cut for one (@/lib/rails2x4). */}
                <Segmented
                  label="Tote brand (sideways)"
                  value={unit.toteType === "GM" ? "GM" : "HDX"}
                  onChange={(toteType) => updateUnit({ toteType })}
                  options={[
                    { value: "HDX", label: "HDX size", hint: `HDX · Performax · ${toFraction(bayOpeningSidewaysIn("HDX"))}" bays` },
                    { value: "GM", label: "Greenmade size", hint: `Greenmade · Lowe's Project Source · Hyper Tough · ${toFraction(bayOpeningSidewaysIn("GM"))}" bays` },
                  ]}
                />
                <p className="-mt-1 rounded-xl bg-amber-400/10 px-3 py-2 text-[11px] leading-snug text-amber-200/90">
                  Sideways bays are cut for one brand. A Greenmade-size tote won&apos;t drop into an HDX bay, and an HDX tote falls
                  through a Greenmade bay. Pick the totes you&apos;ll actually use, and use only those in sideways units.
                </p>
              </>
            )}
            <div className={`grid grid-cols-1 gap-4 ${isMiniUnit(unit) ? "" : "sm:grid-cols-2"}`}>
              {!isMiniUnit(unit) && (
              <Segmented
                label="Casters"
                value={unit.hasWheels}
                onChange={(hasWheels) => updateUnit({ hasWheels })}
                options={[
                  { value: true, label: "Rolling" },
                  { value: false, label: "Stationary" },
                ]}
              />
              )}
              <Segmented
                label="Top"
                value={unit.hasTop}
                onChange={(hasTop) => updateUnit({ hasTop })}
                options={[
                  { value: true, label: "Plywood worktop" },
                  { value: false, label: "Open" },
                ]}
              />
            </div>
            <p className="text-[11px] text-stone-600">{totePlanSummary(design)}</p>
          </div>
        </section>

        <BestsellersLightbox
          open={pickerOpen}
          currentName={design.name}
          currentUnitCount={design.units.length}
          onClose={() => setPickerOpen(false)}
          onPick={pickBestseller}
        />

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">{error}</div>
        )}

        {/* What the build takes: materials (cost at the store) and tools */}
        <BuildNeedsCard design={design} planCents={hasFree || activeMember ? 0 : priceCents} />

        {/* ── Step 2: pick a plan ── */}
        <div id="plan-tiers" className="scroll-mt-4">
        {hasFree ? (
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-6 text-center">
            <div className="mb-2 flex items-center justify-center gap-1.5 text-sm font-semibold text-emerald-400">
              <Crown className="h-4 w-4" />
              {freeAccess?.reason === "admin" ? "Admin access" : "Included with Pro"}
            </div>
            <p className="mb-4 text-xs text-stone-400">Every plan, with the PDF and the interactive build guide, no charge.</p>
            <Link
              href={`/plans/build?access=pro&design=${encodeTotePlanDesign(design)}${design.name ? `&name=${encodeURIComponent(design.name)}` : ""}`}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-sm font-bold uppercase tracking-wider text-white transition hover:bg-emerald-500"
            >
              Open My Build Plan
            </Link>
          </div>
        ) : activeMember ? (
          <IncludedPlanCard emailHint={activeMember.emailHint} loading={buying} onGenerate={handleIncluded} mini={isMini} />
        ) : (
          <>
            {memberNote && (
              <p className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-200">
                {memberNote.text}{" "}
                {memberNote.href && (
                  <a href={memberNote.href} className="font-bold underline">
                    Confirm now
                  </a>
                )}
              </p>
            )}
            <AllAccessOffer
              loading={buying}
              onBuy={() => handleBuy("offer")}
              onSample={(tier) => {
                trackPlanEvent("sample", tier);
                setSampleTier(tier);
              }}
              wallet={inApp && inApp.os !== "other" ? <WalletEscape inApp={inApp} buildUrl={escapeUrl} /> : undefined}
              mini={isMini}
              offerPrice={
                isMini
                  ? priceCents < miniPrice.regularPrice
                    ? formatPlanPrice(priceCents)
                    : undefined
                  : priceCents < TOTE_PLAN_ALL_ACCESS.price
                    ? formatPlanPrice(priceCents)
                    : undefined
              }
              offerTag={
                saleOn
                  ? `Cyber Monday · ${formatPlanPrice((isMini ? miniPrice.regularPrice : TOTE_PLAN_ALL_ACCESS.price) - priceCents)} off`
                  : friendApplied
                  ? `From ${friend!.name} · ${formatPlanPrice(FRIEND_DISCOUNT_CENTS)} off`
                  : isMini
                  ? miniPrice.ownerDiscount
                    ? "All-Access owner price"
                    : undefined
                  : promo
                  ? `${promo.label} · ${offerOffLabel(promo.price)}`
                  : offer
                    ? offerIncludesInventory(offer.code)
                      ? `${offerOffLabel(priceCents)} + ${DIY_INVENTORY.name} free`
                      : offerIncludesLadderJig(offer.code)
                        ? `${offerOffLabel(priceCents)} + jig plans free`
                        : `${offerOffLabel(priceCents)} · 24 hours`
                    : undefined
              }
              promo={isMini || saleOn ? null : promo}
              onApplyPromo={isMini || saleOn ? undefined : applyPromo}
              onRemovePromo={isMini || saleOn ? undefined : removePromo}
              prefillPromo={isMini || saleOn ? undefined : prefillPromo}
              rating={ratings ? (isMini ? ratings.mini : ratings.tote) : null}
              retentionActive={!!offer && !isMini && !saleOn}
            />
            <EmailDesignLink
              onSend={async (email) => {
                let visitorId: string | null = null;
                try {
                  visitorId = localStorage.getItem("sn_vid");
                } catch {
                  /* storage blocked */
                }
                const r = await emailMyDesign({ email, design, offer: isMini ? null : readOffer()?.code ?? null, visitorId });
                if (r.ok) trackPlanEvent("email_design");
                return r;
              }}
            />
          </>
        )}
        </div>

        {sampleTier && <PlanSampleLightbox tier={sampleTier} onClose={() => setSampleTier(null)} />}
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
              trackPlanEvent("exit_offer_dismiss");
              setExitOpen(false);
            }}
            onDecline={() => {
              trackPlanEvent("exit_offer_dismiss");
              setExitOpen(false);
              showLastChance();
            }}
          />
        )}
        {lastChanceOpen && (
          <ExitOffer
            designName={totePlanName(design)}
            price={formatPlanPrice(TOTE_PLAN_LAST_CHANCE.price)}
            wasPrice={formatPlanPrice(TOTE_PLAN_ALL_ACCESS.price)}
            off={offerOffLabel(TOTE_PLAN_LAST_CHANCE.price)}
            eyebrow="Okay, one last thing"
            headline={`${offerOffLabel(TOTE_PLAN_LAST_CHANCE.price)} + ${DIY_INVENTORY.name}, free`}
            badge="Last chance"
            bonus={
              <div className="mt-4 flex items-start gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-400/[0.07] p-3.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-400/15">
                  <Gift className="h-5 w-5 text-emerald-300" aria-hidden />
                </span>
                <span className="min-w-0 text-sm leading-snug text-stone-300">
                  <span className="flex flex-wrap items-baseline gap-x-2 font-bold text-white">
                    {DIY_INVENTORY.name} included
                    <span className="text-xs font-semibold text-stone-500 line-through">{formatPlanPrice(DIY_INVENTORY.price)}</span>
                    <span className="text-xs font-bold text-emerald-300">Free</span>
                  </span>
                  Snap a photo of each tote and search &ldquo;camping stove&rdquo; to find it. Yours for life, for every rack.
                </span>
              </div>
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
              const r = await emailMyDesign({ email, design, offer: TOTE_PLAN_LAST_CHANCE.code, visitorId });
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

        {/* Buy from anywhere on this long page; hides while the offer itself is on screen. */}
        {!hasFree && (
          <StickyPlanCta
            watchId="plan-tiers"
            price={activeMember ? "Included" : `${formatPlanPrice(priceCents)} for life`}
            note={activeMember ? (isMini ? "with your Mini Tote Rack Plans" : "with your All-Access plans") : isMini ? "Every mini rack you design" : "This plan + every one after"}
            label={activeMember ? "Generate free" : "Get my plans"}
            onClick={
              activeMember
                ? handleIncluded
                : inApp && inApp.os !== "other"
                  ? // In Facebook / Instagram: go to the offer, where Apple / Google Pay leads
                    () => document.getElementById("plan-tiers")?.scrollIntoView({ behavior: "smooth", block: "center" })
                  : () => handleBuy("sticky")
            }
            loading={buying}
          />
        )}

        {/* Back to an installer: the referring one, or a local pro by ZIP */}
        <BuildItForMe
          design={design}
          referral={ref}
          onBackToPlans={() => document.getElementById("plan-tiers")?.scrollIntoView({ behavior: "smooth" })}
        />

        <p className="pb-4 text-center text-[11px] text-stone-600">
          {isMini
            ? `One price, every mini: ${TOTE_PLAN_MINI.name} cover this plan and every mini tote rack you design after it, for life (${formatPlanPrice(TOTE_PLAN_MINI.ownerPrice)} if you own All-Access).`
            : "One price, every design: All-Access covers this plan and every tote organizer you design after it, for life."}{" "}
          Already own it? Open any of your plans and tap &ldquo;Build another plan&rdquo;.
        </p>
      </div>
      {/* Room for the sticky bar so it never covers the last content. */}
      <div className="h-24" aria-hidden />
    </main>
  );
}

export default function PlansDesignerPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-950">
          <Loader2 className="h-8 w-8 animate-spin text-yellow-400" />
        </main>
      }
    >
      <PlansDesigner />
    </Suspense>
  );
}
