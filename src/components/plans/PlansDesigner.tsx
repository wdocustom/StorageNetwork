"use client";

// ═══════════════════════════════════════════════════════════════════════════
// DIY PLANS DESIGNER — the heart of /plans: design a tote rack, see what it
// takes, buy its plans. Three steps beside a pinned 3D view (Your totes →
// Size and options → Get the plans); each choice and each price appears once.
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
import Link from "next/link";
import { BadgeCheck, Check, ChevronRight, Crown, Gift, Loader2, Minus, Plus, Ruler, Star, Trash2 } from "lucide-react";
import { useCustomerView } from "@/lib/customer-view";
import Stars from "@/components/reviews/Stars";
import { DIY_INVENTORY } from "@/lib/diy-inventory";
import { createDIYPlanCheckout, checkDIYPlanAccess, checkPlanPromo, checkFriendCode, getMiniPlanPrice } from "@/app/actions/diy-plan-checkout";
import SystemMap from "@/components/plans/SystemMap";
import UnitsToggle from "@/components/plans/UnitsToggle";
import { formatLengthIn, useUnits } from "@/lib/measure-units";
import PlanRack3D from "@/components/plans/PlanRack3D";
import BuildNeedsCard, { useBuildNeeds } from "@/components/plans/BuildNeedsCard";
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
import { toFraction } from "@/lib/utils";
import { metaTrack } from "@/lib/meta-pixel";
import {
  DEFAULT_TOTE_PLAN_DESIGN,
  DEFAULT_TOTE_PLAN_UNIT,
  TOTE_PLAN_LIMITS,
  designFromSearchParams,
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
  type TotePlanDesign,
  type TotePlanTier,
  type TotePlanUnit,
  unitLetter,
} from "@/lib/tote-plans";



// ── Controls ─────────────────────────────────────────────────────────────

/** A wall the customer fit a rack to (inches). The designer remembers it per
 *  rack and refits whenever an option that changes the rack's size changes. */
type Wall = { w: number; h: number };

function WallFit({
  unit,
  wall,
  onFit,
}: {
  unit: TotePlanUnit;
  /** The wall this rack is fit to, if any (kept by the designer across steps) */
  wall?: Wall;
  onFit: (wall: Wall, size: { cols: number; rows: number }) => void;
}) {
  const [open, setOpen] = useState(!!wall);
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
      <div className="mb-3 text-lg text-[#C3CEDD]">Measure the space you have, in inches.</div>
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

/** The designer's steps, in order: the biggest choice first, the buy last. */
const STEPS = ["Totes", "Size", "Options", "Plans"] as const;
type Step = 1 | 2 | 3 | 4;
/** Each Next button says what comes next. */
const NEXT_LABEL: Record<1 | 2 | 3, string> = {
  1: "Next: pick my size",
  2: "Next: options",
  3: "See my plans & price",
};
/** Links that bring back a design someone already made: open on the Plans step. */
const RETURNING_SOURCES = new Set(["design_email", "design_sale", "design_comeback", "quote_page", "quote_email"]);

/** Proof shown beside the price (from the server: real reviews, floor counts). */
export interface DesignerProof {
  quote: { text: string; name: string; meta: string | null; rating: number } | null;
  buyers: string;
  proInstalls: string;
}

/** This device's All-Access plan link, once the buyer has used it here. */
const MEMBER_KEY = "sn_plan_member";

// ── Page ─────────────────────────────────────────────────────────────────

function PlansDesigner({ proof }: { proof: DesignerProof }) {
  const searchParams = useSearchParams();
  // One step at a time. Arriving to pay (wallet hand-off, an offer or code
  // link, a cancelled checkout) or with a design made earlier (emailed,
  // quoted) opens on the Plans step; everyone else starts with their totes.
  const [startStep] = useState<Step>(() =>
    searchParams.get("pay") === "1" ||
    searchParams.get("cancelled") === "1" ||
    isRetentionOffer(searchParams.get("offer")) ||
    !!searchParams.get("promo") ||
    RETURNING_SOURCES.has(searchParams.get("utm_source") ?? "")
      ? 4
      : 1,
  );
  const [step, setStep] = useState<Step>(startStep);
  const [furthest, setFurthest] = useState<Step>(startStep);
  const panelRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const goTo = (n: Step) => {
    if (n === step) return;
    setStep(n);
    setFurthest((f) => (n > f ? n : f));
    trackPlanEvent("step", STEPS[n - 1]);
    // Went on from the size step: the rack is sized (once per visit)
    if (step === 2 && n > 2) trackPlanEvent("size_done");
    // Past the first step, the page headline has done its job: collapse it on
    // phones (see .plans-intro on /plans) so the rack and steps get the room.
    document.documentElement.dataset.planDesigning = "1";
    // The new step's controls start just below the pinned rack + progress
    // (phones); on desktop, only bring the panel back if its top scrolled away.
    requestAnimationFrame(() => {
      const beside = window.matchMedia("(min-width: 1024px)").matches;
      if (beside) {
        const top = panelRef.current?.getBoundingClientRect().top ?? 0;
        if (top < 0) window.scrollTo({ top: top + window.scrollY - 24, behavior: "smooth" });
        return;
      }
      const el = controlsRef.current;
      if (!el) return;
      const offset = viewerRef.current?.offsetHeight ?? 0;
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset, behavior: "smooth" });
    });
  };
  const [design, setDesign] = useState<TotePlanDesign>(
    () => designFromSearchParams(searchParams) ?? DEFAULT_TOTE_PLAN_DESIGN,
  );
  const [selected, setSelected] = useState(0);
  // Walls the customer fit racks to, by rack index. Options that change a
  // rack's footprint (tote direction, brand, wheels) refit it to its wall;
  // sizing it by hand lets the wall go.
  const [walls, setWalls] = useState<Record<number, Wall>>({});
  // Materials and tools for this design, live: shown under the 3D on every step.
  const { needs, loading: needsLoading } = useBuildNeeds(design);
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
        units: d.units.map(({ bestseller: _b, ...u }, i) =>
          refit(i, { ...u, toteType, rows: Math.min(u.rows, maxRows), hasWheels: mini ? false : u.hasWheels }),
        ),
      }));
      return;
    }
    if ("cols" in patch || "rows" in patch) {
      // Sized by hand: it's no longer fit to a wall.
      setWalls(({ [unitIndex]: _gone, ...rest }) => rest);
      setDesign((d) => ({ units: normalizeBestsellers(d.units.map((u, i) => (i === unitIndex ? { ...u, ...patch } : u))) }));
      return;
    }
    setDesign((d) => ({ units: normalizeBestsellers(d.units.map((u, i) => (i === unitIndex ? refit(i, { ...u, ...patch }) : u))) }));
  };
  /** The rack, resized to the wall it was fit to (if any) for its current options */
  const refit = (i: number, u: TotePlanUnit): TotePlanUnit => {
    const wall = walls[i];
    const size = wall && fitTotePlanToWall(wall.w, wall.h, u);
    return size ? { ...u, ...size } : u;
  };
  const fitToWall = (wall: Wall, size: { cols: number; rows: number }) => {
    lastEditAt.current = Date.now();
    trackPlanEvent("edit_size", "cols");
    trackPlanEvent("edit_size", "rows");
    setWalls((ws) => ({ ...ws, [unitIndex]: wall }));
    setDesign((d) => ({ units: normalizeBestsellers(d.units.map((u, i) => (i === unitIndex ? { ...u, ...size } : u))) }));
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
      setSelected(0);
    }
    setPickerOpen(false);
  };
  const multi = design.units.length > 1;
  const letter = unitLetter(unitIndex);

  const size = useMemo(() => designOuterSize(design), [design]);
  const units = useUnits();
  const hasFree = freeAccess?.hasFreeAccess === true;
  // Admin "customer view": the owner's wording instead of "Admin access" (see lib/customer-view)
  const [customerView, setCustomerView] = useCustomerView();
  const asCustomer = customerView && freeAccess?.reason === "admin";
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
    // Bought from the bar while sizing: that's the rack, sized.
    if (from === "sticky" && step === 2) trackPlanEvent("size_done");
    // Which step the bar's buy came from (step 1 = bought before designing)
    trackPlanEvent("buy_click", from === "sticky" ? `sticky_step${step}` : from);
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
      trackPlanEvent("checkout_open", from);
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
  }, [step]);

  /** "Not ready? Email this design to yourself": saves the email and design (plan_design_leads), emails a link back to it. */
  const sendDesign = async (email: string) => {
    let visitorId: string | null = null;
    try {
      visitorId = localStorage.getItem("sn_vid");
    } catch {
      /* storage blocked */
    }
    const r = await emailMyDesign({ email, design, offer: isMini ? null : readOffer()?.code ?? null, visitorId });
    if (r.ok) trackPlanEvent("email_design", `step${step}`);
    return r;
  };

  // The in-card buy button: the bar on the Plans step shows while it's off screen.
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
  }, [step, freeAccess, member, memberMini]);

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
  /** The buy bar: only for visitors who'd pay (not Pro / admin / owners), and not while checkout is open */
  const showBuyBar = !plansIncluded && !checkout;
  const dollars = (n: number) => `$${Math.round(n).toLocaleString()}`;

  return (
    // One raised panel: progress and the rack (pinned) on top, the current
    // step's controls and Next underneath (beside it on desktop).
    <div
      ref={panelRef}
      className="overflow-clip rounded-3xl border border-[#2A3D5E] bg-[#15243A] shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)] lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]"
    >
      <div ref={viewerRef} className="sticky top-0 z-20 bg-[#EEF2F7] px-3 pb-2 pt-3 text-[#1B2A40] shadow-[0_10px_20px_-14px_rgba(0,0,0,0.6)] lg:static lg:px-5 lg:pb-4 lg:pt-5 lg:shadow-none">
        <div className="lg:sticky lg:top-5">
          {/* ── Progress: small circles (tap a done one to go back) and this step's name ── */}
          <nav aria-label="Steps" className="flex items-center gap-3">
            <ol className="flex shrink-0 items-center">
              {STEPS.map((label, i) => {
                const n = (i + 1) as Step;
                const reached = n <= furthest;
                const current = n === step;
                return (
                  <li key={label} className="flex items-center">
                    {i > 0 && <span className={`h-0.5 w-4 sm:w-6 ${n <= furthest ? "bg-[#F0B200]" : "bg-[#C9D3E0]"}`} aria-hidden />}
                    <button
                      type="button"
                      onClick={() => goTo(n)}
                      disabled={!reached}
                      aria-current={current ? "step" : undefined}
                      aria-label={`Step ${n} of ${STEPS.length}: ${label}${current ? " (this step)" : ""}`}
                      className={`flex h-8 w-8 items-center justify-center rounded-full text-base font-extrabold transition ${
                        current
                          ? "bg-[#FFC42E] text-[#0E1A2B] ring-[3px] ring-[#FFC42E]/35"
                          : reached
                            ? "bg-[#FFC42E] text-[#0E1A2B] hover:ring-[3px] hover:ring-[#FFC42E]/25"
                            : "border-2 border-[#B9C5D6] bg-white text-[#56657B]"
                      }`}
                    >
                      {reached && !current ? <Check className="h-4 w-4" strokeWidth={3.5} aria-hidden /> : n}
                    </button>
                  </li>
                );
              })}
            </ol>
            <p className="min-w-0 truncate text-base font-bold" aria-live="polite">
              <span className="font-semibold text-[#3F5068]">
                <span className="hidden sm:inline">Step </span>
                {step} of {STEPS.length}:
              </span>{" "}
              {STEPS[step - 1]}
            </p>
          </nav>

          {/* ── The rack, with all three measurements read the same way ── */}
          <div className="relative mt-1 h-64 sm:h-80 lg:h-[460px]">
            {/* A floor under the rack, so it reads as a thing in a room */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 top-[58%] rounded-b-2xl bg-gradient-to-b from-transparent via-[#E2E8F0] to-[#D3DBE6]" aria-hidden />
            <div className="absolute inset-0">
              {/* Every unit, built the way the plan builds it: 2×4 ripped rails, stacked tiers */}
              <PlanRack3D design={design} />
            </div>
          </div>
          <p className="text-center text-base font-semibold tabular-nums text-[#3F5068]">
            {formatLengthIn(size.widthIn, units)} wide, {formatLengthIn(size.heightIn, units)} tall, {formatLengthIn(size.depthIn, units)} deep
            {multi ? ` (${design.units.length} racks)` : ""}
          </p>
        {/* Live cost, on every step: no surprise at the end */}
        <p className="mt-2 flex items-center justify-center gap-2 border-t border-[#D5DDE8] pt-2 text-base text-[#3F5068] lg:text-lg" aria-live="polite">
          {/* "For this size", and flashed when it changes, so a new number reads
              as "this size costs that", not as a glitch. */}
          <style>{`@keyframes snCostFlash{0%{background:#FFE08A}100%{background:transparent}}.sn-cost-flash{animation:snCostFlash 1s ease-out;border-radius:6px;padding:0 2px}@media (prefers-reduced-motion:reduce){.sn-cost-flash{animation:none}}`}</style>
          <span>
            Plans <strong className="text-[#1B2A40]">{plansIncluded ? "included" : formatPlanPrice(priceCents)}</strong>, materials{" "}
            <strong key={needs ? Math.round(needs.materialsTotal) : "loading"} className={`text-[#1B2A40] ${needs ? "sn-cost-flash" : ""}`}>
              {needs ? `≈ ${dollars(needs.materialsTotal)}` : "…"}
            </strong>{" "}
            for this size
          </span>
          {needsLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        </p>
        </div>
      </div>

      <div ref={controlsRef} className="flex flex-col px-4 pt-5 sm:px-5 lg:px-6 lg:pb-6 lg:pt-6">

        <div>
          {cancelled && step === 4 && (
            <p className="mb-4 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-lg text-amber-200">
              Checkout was cancelled. Your design is still here.
            </p>
          )}

          {/* ── 1. Totes: the biggest choice first, with its price ── */}
          {step === 1 && (
            <section aria-label="Your totes">
              <h2 className="mb-3 text-2xl font-extrabold">Which totes do you have?</h2>
              <div role="radiogroup" aria-label="Your totes" className="grid grid-cols-2 gap-3">
                <ToteCard
                  checked={!isMiniUnit(unit)}
                  onPick={() => {
                    if (!isMiniUnit(unit)) return;
                    updateUnit({ toteType: "HDX" });
                  }}
                  title="27-gallon"
                  fit="HDX, Greenmade and most brands"
                  priceCents={fullCardCents}
                  regularCents={TOTE_PLAN_ALL_ACCESS.price}
                  included={includedFull}
                />
                <ToteCard
                  checked={isMiniUnit(unit)}
                  onPick={() => {
                    if (isMiniUnit(unit)) return;
                    updateUnit({ toteType: "MINI" });
                  }}
                  title="Mini 6.5 qt"
                  fit="HDX 6.5 qt clear totes"
                  priceCents={miniCardCents}
                  regularCents={miniPrice.regularPrice}
                  included={includedMini}
                />
              </div>
              <p className="mt-3 text-base leading-snug text-[#C3CEDD]">
                {isMiniUnit(unit)
                  ? `Bays are ${toFraction(MINI.opening)}" between uprights, sized for HDX 6.5 qt totes. Measure one of yours before you build.`
                  : 'The 21" bay fits most 27-gallon totes. Measure one of yours before you build.'}
              </p>
            </section>
          )}

          {/* ── 2. Size ── */}
          {step === 2 && (
            <section aria-label="Size">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="text-2xl font-extrabold">How many totes?</h2>
                <UnitsToggle large />
              </div>
              {multi && (
                <div className="mb-4 rounded-2xl bg-[#15243A] p-3">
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
              <div className="grid grid-cols-2 gap-3">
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
                <WallFit key={unitIndex} unit={unit} wall={walls[unitIndex]} onFit={fitToWall} />
              </div>
              <div className="flex flex-wrap gap-x-6">
                {design.units.length < TOTE_PLAN_LIMITS.maxUnits && (
                  <button type="button" onClick={addUnit} className="flex min-h-12 items-center gap-2 text-lg font-bold text-[#C3CEDD] underline underline-offset-4 hover:text-white">
                    <Plus className="h-5 w-5" aria-hidden /> Add another rack
                  </button>
                )}
                {!isMini && (
                  <button
                    type="button"
                    onClick={() => {
                      trackPlanEvent("bestsellers");
                      setPickerOpen(true);
                    }}
                    className="flex min-h-12 items-center gap-2 text-lg font-bold text-[#C3CEDD] underline underline-offset-4 hover:text-white"
                  >
                    <Star className="h-5 w-5" aria-hidden /> Start from a bestseller
                  </button>
                )}
              </div>
            </section>
          )}

          {/* ── 3. Options ── */}
          {step === 3 && (
            <section aria-label="Options" className="space-y-5">
              {walls[unitIndex] && (
                <p className="rounded-2xl bg-[#FFC42E]/10 px-4 py-3 text-base leading-snug text-[#FDE7A6]" aria-live="polite">
                  Fit to your {walls[unitIndex].w}&quot; × {walls[unitIndex].h}&quot; wall: {unit.cols} wide × {unit.rows} tall. It refits as
                  you change these.
                </p>
              )}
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
              {!plansIncluded && <EmailDesignLink onSend={sendDesign} quiet />}
            </section>
          )}

          {/* ── 4. Plans: what it takes, then the one buy card ── */}
          {step === 4 && (
            <section aria-label="Get the plans">
              <BuildNeedsCard needs={needs} loading={needsLoading} />
              {error && (
                <p role="alert" className="mt-4 rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-lg text-red-300">
                  {error}
                </p>
              )}
              <div id="plan-tiers" className="mt-4 scroll-mt-60 lg:scroll-mt-6">
                {hasFree && asCustomer ? (
                  <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/5 p-5 text-center sm:p-6">
                    <p className="flex items-center justify-center gap-1.5 text-sm font-bold text-emerald-300">
                      <BadgeCheck className="h-4 w-4" aria-hidden /> Included with your All-Access plans
                    </p>
                    <p className="mx-auto mt-2 max-w-md text-sm text-stone-300">
                      You own unlimited tote organizer plans. Generate this design&apos;s plan, with the 3D guide and the PDF,
                      at no charge.
                    </p>
                    <Link
                      href={`/plans/build?access=pro&design=${encodeTotePlanDesign(design)}${design.name ? `&name=${encodeURIComponent(design.name)}` : ""}`}
                      className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-sm font-black uppercase tracking-wider text-white transition hover:bg-emerald-500"
                    >
                      Generate this plan — included
                    </Link>
                  </div>
                ) : hasFree ? (
                  <div className="rounded-3xl border-[3px] border-emerald-500/60 bg-emerald-500/5 p-6 text-center">
                    <p className="flex items-center justify-center gap-2 text-lg font-bold text-emerald-300">
                      <Crown className="h-5 w-5" aria-hidden />
                      {freeAccess?.reason === "admin" ? "Admin access" : "Included with Pro"}
                    </p>
                    <p className="mb-5 mt-1 text-lg text-[#C3CEDD]">Every plan, with the PDF and the 3D guide, at no charge.</p>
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
                      <button
                        id="plan-buy"
                        type="button"
                        onClick={() => handleBuy("offer")}
                        disabled={buying}
                        className="flex min-h-16 w-full items-center justify-center gap-2 rounded-2xl bg-[#FFC42E] px-3 text-xl font-extrabold text-[#0E1A2B] shadow-[0_2px_0_#F0B200] transition hover:bg-[#FFD35C] active:translate-y-px disabled:opacity-60"
                      >
                        {buying && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
                        {buying ? "Opening checkout…" : `Get lifetime access — ${formatPlanPrice(priceCents)}`}
                      </button>
                      <p className="mt-2 text-center text-base text-[#C3CEDD]">Instant access. Download the PDF right away.</p>
                      {inApp && inApp.os !== "other" && (
                        <div className="mt-1">
                          <WalletEscape inApp={inApp} buildUrl={escapeUrl} variant="link" />
                        </div>
                      )}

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
                              {proof.quote.name}, verified buyer{proof.quote.meta ? `. ${proof.quote.meta}` : ""}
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
                          <button type="button" onClick={() => { trackPlanEvent("sample", "interactive"); setSampleTier("interactive"); }} className="min-h-12 font-bold underline underline-offset-4 hover:text-[#FFC42E]">
                            See a sample guide
                          </button>
                          <button type="button" onClick={() => { trackPlanEvent("sample", "pdf"); setSampleTier("pdf"); }} className="min-h-12 font-bold underline underline-offset-4 hover:text-[#FFC42E]">
                            See a sample PDF
                          </button>
                        </div>
                        {!isMini && !saleOn && (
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
                    <EmailDesignLink onSend={sendDesign} />
                    <p className="mt-3 text-base text-[#C3CEDD]">
                      Already own the plans? Open any of your plans and tap &ldquo;Build another plan&rdquo;.
                    </p>
                  </>
                )}
              </div>
              <div className="mb-5 mt-6 lg:mb-0">
              {/* Back to an installer: the referring one, or a local pro by ZIP */}
              <BuildItForMe
                design={design}
                referral={ref}
                onBackToPlans={() => document.getElementById("plan-tiers")?.scrollIntoView({ behavior: "smooth" })}
              />
              </div>
            </section>
          )}
        </div>

        {/* ── Pinned to the bottom on phones so it's always in reach: one yellow
            Next, and under it a small "or get the plans now" for anyone already
            sold (the plans cover every size, so they can design after buying).
            On the Plans step, a buy button shows while the card's is off screen ── */}
        {(step < 4 || (showBuyBar && !buyInView)) && (
          <div
            className={`sticky bottom-0 z-30 -mx-4 mt-5 border-t border-[#2A3D5E] bg-[#15243A]/95 px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:-mx-5 sm:px-5 lg:static lg:mx-0 lg:mt-6 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none ${
              step === 4 ? "lg:hidden" : ""
            }`}
          >
            {step < 4 && error && (
              <p role="alert" className="mb-2 text-base text-red-300">
                {error}
              </p>
            )}
            {step < 4 ? (
              <>
                <button
                  type="button"
                  onClick={() => goTo((step + 1) as Step)}
                  className="flex min-h-16 w-full items-center justify-center gap-2 rounded-2xl bg-[#FFC42E] text-xl font-extrabold text-[#0E1A2B] shadow-[0_2px_0_#F0B200] transition hover:bg-[#FFD35C] active:translate-y-px"
                >
                  {NEXT_LABEL[step as 1 | 2 | 3]}
                  <ChevronRight className="h-6 w-6" aria-hidden />
                </button>
                {showBuyBar && (
                  <button
                    type="button"
                    onClick={() => handleBuy("sticky")}
                    disabled={buying}
                    className="mx-auto flex min-h-11 items-center justify-center gap-2 text-base font-semibold text-[#C3CEDD] underline underline-offset-4 hover:text-white disabled:opacity-60"
                  >
                    {buying && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                    {buying ? "Opening checkout…" : `or get the plans now — ${formatPlanPrice(priceCents)}`}
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => handleBuy("sticky")}
                disabled={buying}
                className="mb-1 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#FFC42E] text-xl font-extrabold text-[#0E1A2B] shadow-[0_2px_0_#F0B200] transition hover:bg-[#FFD35C] disabled:opacity-60"
              >
                {buying && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
                {buying ? "Opening checkout…" : `Get the plans — ${formatPlanPrice(priceCents)}`}
              </button>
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

      </div>
    </div>
  );
}

// ── Pieces of the designer ───────────────────────────────────────────────

function StepHeading({ id, n, children }: { id: string; n: number; children: React.ReactNode }) {
  return (
    <h2 id={id} className="mb-4 flex items-center gap-3 text-2xl font-extrabold leading-tight sm:text-[28px]">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FFC42E] text-xl text-[#0E1A2B]" aria-hidden>
        {n}
      </span>
      {children}
    </h2>
  );
}

function ToteCard({
  checked,
  onPick,
  title,
  fit,
  priceCents,
  regularCents,
  included,
}: {
  checked: boolean;
  onPick: () => void;
  title: string;
  fit: string;
  priceCents: number;
  regularCents: number;
  included: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onPick}
      className={`relative flex flex-col items-start rounded-2xl p-3 text-left transition sm:p-4 ${
        checked ? "border-[3px] border-[#FFC42E] bg-[#1B2D48]" : "border-2 border-[#2A3D5E] bg-[#15243A] hover:border-[#4A6087]"
      }`}
    >
      <span
        className={`absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full border-[3px] ${checked ? "border-[#FFC42E] bg-[#FFC42E]" : "border-[#2A3D5E]"}`}
        aria-hidden
      >
        {checked && <Check className="h-4 w-4 text-[#0E1A2B]" strokeWidth={4} />}
      </span>
      <span className="whitespace-nowrap pr-8 text-lg font-extrabold leading-tight sm:text-xl">{title}</span>
      <span className="mt-1 text-base leading-snug text-[#C3CEDD]">{fit}</span>
      <span className="mt-auto pt-3 text-3xl font-extrabold leading-none">
        {included ? (
          <span className="text-xl text-emerald-300">Included</span>
        ) : (
          <>
            {formatPlanPrice(priceCents)}
            {priceCents < regularCents && (
              <span className="ml-2 text-lg font-bold text-[#C3CEDD] line-through">{formatPlanPrice(regularCents)}</span>
            )}
          </>
        )}
      </span>
    </button>
  );
}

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
    "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 border-[#2A3D5E] bg-[#1B2D48] text-white transition hover:border-[#FFC42E] disabled:opacity-30 sm:h-14 sm:w-14";
  return (
    <div className="rounded-2xl bg-[#0E1A2B]/60 p-2.5 sm:p-3">
      <p className="text-center text-lg font-bold">{label}</p>
      <div className="mt-2 flex items-center justify-between">
        <button type="button" aria-label={`Fewer: ${label}`} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} className={btn}>
          <Minus className="h-6 w-6" aria-hidden />
        </button>
        <output className="min-w-[2ch] text-center text-3xl font-extrabold tabular-nums" aria-live="polite">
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
