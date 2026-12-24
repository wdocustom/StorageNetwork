"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BadgeDollarSign,
  CalendarDays,
  Camera,
  Check,
  ChevronRight,
  Compass,
  Copy,
  CreditCard,
  ExternalLink,
  Gift,
  Handshake,
  Loader2,
  LogOut,
  MoreHorizontal,
  Plus,
  Printer,
  QrCode,
  Settings,
  Star,
  Store,
  Trophy,
  Hammer,
} from "lucide-react";
import QrLightbox from "@/components/qr/QrLightbox";
import { ToteStacks } from "@/components/totes/ToteArt";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import TotesPanel from "./TotesPanel";
import ReviewsPanel from "./ReviewsPanel";
import BlueprintPanel from "./BlueprintPanel";
import LaunchCallCard from "./LaunchCallCard";
import BookingsPanel from "./BookingsPanel";
import { AreaBar, localToday, weekDay } from "./area-ui";
import { bookingsTile, type TileLine } from "@/lib/tote-agenda";
import { followUps, type SalesGlance } from "@/lib/tote-sales";
import { PushPrompt } from "@/components/dashboard/PushNotifications";
import PricingPanel from "./PricingPanel";
import SalesPanel from "./SalesPanel";
import { BLUEPRINT_PRICE_CENTS, blueprintFreeForBusinesses } from "@/lib/tote-blueprint";
import RentalsTour, { tourSeen } from "./RentalsTour";
import { MyPlanBill, useMyPlanBill } from "./MyPlanBill";
import MaxMarketing from "./MaxMarketing";
import PrefilledCard from "./PrefilledCard";
import { useFirstLook } from "./SiteLookCard";
import SettingsArea from "./SettingsArea";
import { deliveryLine, readSection, type SettingsId } from "@/lib/rental-settings";
import { getMySiteDomain } from "@/app/actions/site-domain";
import type { SiteDomain } from "@/lib/site-domain";

import type { Prefilled } from "@/lib/pack-prefilled";
import { leaveToteNetwork, type MyNetworkMembership } from "@/app/actions/tote-network";
import type { CityPageLink } from "@/lib/server/tote-rental-cities";
import {
  openToteBusinessBillingPortal,
  setToteBusinessLive,
  getMyCityPages,
  setToteBusinessGiftSettings,
  setToteBusinessPlan,
  setTotePaydownPercent,
  getTotePaydown,
  startToteBusinessSubscription,
  uploadToteBusinessLogo,
  type ToteBusiness,
  type ToteBusinessBooking,
  type ToteBusinessPackage,
} from "@/app/actions/tote-business";
import {
  NETWORK_BRAND,
  TOTE_BUSINESS_PLANS,
  planPriceCents,
  INSTALLER_TOTE_PRICE_CENTS,
  storefrontUrl,
  displayName,
  formatCents,
  subscriptionAllowsLive,
  billingAllowsLive,
  PAYDOWN_PERCENTS,
  INTRO_OFFER,
  maxIncludesPlan,
  inIntro,
  introCents,
  type ToteBusinessPlan,
} from "@/lib/tote-business";
import { listInstallerToteJobs, markGiftDelivered, markGiftReturned, type InstallerToteJob } from "@/app/actions/realtor-gift-fulfillment";

const input =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-yellow-400";
const card = "rounded-2xl border border-slate-800 bg-slate-900/60 p-4";

/** A screen of the dashboard; null is home. */
type Area = "bookings" | "pricing" | "totes" | "settings" | "sales" | "reviews" | "gifts" | "blueprint";
const AREAS: Area[] = ["bookings", "pricing", "totes", "settings", "sales", "reviews", "gifts", "blueprint"];
/** Older links (?tab=packages from emails) still land in the right place. */
const OLD_TABS: Record<string, Area> = { packages: "pricing", business: "settings" };
const readArea = (): Area | null => {
  const t = new URLSearchParams(window.location.search).get("tab") ?? "";
  const a = OLD_TABS[t] ?? t;
  return AREAS.includes(a as Area) ? (a as Area) : null;
};

/** What's open inside Bookings or Sales: ?tab=bookings#<id> */
const readPage = (): string | null => {
  try {
    return decodeURIComponent(window.location.hash.slice(1)) || null;
  } catch {
    return null;
  }
};

const AREA_TITLE: Record<Area, string> = {
  bookings: "Bookings",
  pricing: "Pricing",
  totes: "Totes",
  settings: "Settings",
  sales: "Sales",
  reviews: "Reviews",
  gifts: "Gifts",
  blueprint: "Blueprint",
};

const nice = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const today = () => new Date().toISOString().slice(0, 10);

/** "Thurs Dec 3rd" */
const DAY_ABBR = ["Sun", "Mon", "Tues", "Wed", "Thurs", "Fri", "Sat"];
function headerDate(d: Date): string {
  const n = d.getDate();
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${DAY_ABBR[d.getDay()]} ${d.toLocaleDateString("en-US", { month: "short" })} ${n}${suffix}`;
}

export default function RentalsDashboard({
  initialBusiness,
  initialPackages,
  initialBookings,
  links,
  previewKey,
  builderArea,
  initialCityPages,
  installer = false,
  network = null,
  leadPack = null,
  prefilled = null,
  initialSales,
}: {
  initialBusiness: ToteBusiness;
  initialPackages: ToteBusinessPackage[];
  initialBookings: ToteBusinessBooking[];
  links: { subdomain: string; path: string };
  /** Signed key: the Preview button shows the site even before it's live */
  previewKey: string;
  /** The owner's installer service area, if they're a builder too */
  builderArea: { homeZip: string; radius: number } | null;
  initialCityPages: CityPageLink[];
  /** Also an installer: show the way back to the installer dashboard */
  installer?: boolean;
  /** A location in a parent company's network */
  network?: MyNetworkMembership | null;
  /** They signed up from a lead pack: how many of its partners are in Sales */
  leadPack?: { partners: number } | null;
  /** Settings we filled in for them, to check */
  prefilled?: Prefilled | null;
  initialSales: SalesGlance;
}) {
  const [biz, setBiz] = useState(initialBusiness);
  const makingLook = useFirstLook(biz, setBiz);
  const [cityPages, setCityPages] = useState(initialCityPages);
  const [packages, setPackages] = useState(initialPackages);
  const [bookings, setBookings] = useState(initialBookings);
  const [sales, setSales] = useState(initialSales);
  const [moreSite, setMoreSite] = useState(false);
  const [area, setArea] = useState<Area | null>(null);
  const [date, setDate] = useState("");
  // Their own today, once we're in their browser
  const [t, setT] = useState(today);
  // The settings page that's open (null: the menu), and pages with changes not saved yet
  const [section, setSection] = useState<SettingsId | null>(null);
  // The same for Bookings and Sales: the booking, contact or list that's open, and the page it was opened from
  const [page, setPage] = useState<{ id: string | null; from: string | null }>({ id: null, from: null });
  const [unsaved, setUnsaved] = useState<SettingsId[]>([]);
  // Their own domain, when it's offered (null: it isn't, or not looked up yet). Asked fresh each time that page opens.
  const [siteDomain, setSiteDomain] = useState<{ domain: SiteDomain | null } | null>(null);
  const onDomain = area === "settings" && section === "domain";
  useEffect(() => {
    if (!onDomain) return;
    let on = true;
    setSiteDomain(null);
    getMySiteDomain()
      .then((d) => on && setSiteDomain(d))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [onDomain]);
  // Each tile opens its own screen; the address bar and Back button follow.
  useEffect(() => {
    const read = () => {
      setArea(readArea());
      setSection(readSection(window.location));
      setPage({ id: readPage(), from: window.history.state?.from ?? null });
    };
    read();
    setDate(headerDate(new Date()));
    setT(localToday());
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  /** `to`: a settings page, or what to open inside the others */
  const go = (a: Area | null, to?: string) => {
    const url = new URL(window.location.href);
    if (a) url.searchParams.set("tab", a);
    else url.searchParams.delete("tab");
    url.hash = to ?? "";
    window.history.pushState({ fromHome: area === null }, "", url);
    setArea(a);
    setSection(a === "settings" ? ((to as SettingsId | undefined) ?? null) : null);
    setPage({ id: a !== "settings" ? (to ?? null) : null, from: null });
    // After the new screen renders
    requestAnimationFrame(() => window.scrollTo({ top: 0 }));
  };
  /** Move around inside Settings. "swap" trades one page for another without adding a step to Back. */
  const goSection = (to: SettingsId | null, swap = false) => {
    const url = new URL(window.location.href);
    url.hash = to ?? "";
    const from = window.history.state ?? {};
    if (!to && from.fromMenu) return window.history.back();
    if (!to || swap) window.history.replaceState({ fromHome: !!from.fromHome, fromMenu: !!to && !!from.fromMenu }, "", url);
    else window.history.pushState({ fromMenu: section === null }, "", url);
    setSection(to);
  };
  /** Open a booking, contact or list inside Bookings or Sales; closePage goes back to wherever it was opened from. */
  const openPage = (id: string) => {
    const url = new URL(window.location.href);
    url.hash = id;
    window.history.pushState({ inside: true, from: page.id }, "", url);
    setPage({ id, from: page.id });
  };
  const closePage = () => {
    if (window.history.state?.inside) return window.history.back();
    // Straight here from a link: nothing behind it but the list
    const url = new URL(window.location.href);
    url.hash = "";
    window.history.replaceState({}, "", url);
    setPage({ id: null, from: null });
  };
  const goHome = () => (window.history.state?.fromHome ? window.history.back() : go(null));
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveError, setLiveError] = useState("");
  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  // First visit: walk them through the dashboard
  const [touring, setTouring] = useState(false);
  // Here for MAX (from signup or its checkout): that opens instead of the tour, which waits for the next visit
  const [forMax] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("max"));
  useEffect(() => {
    if (!forMax && !tourSeen() && !readArea()) setTouring(true);
  }, [forMax]);
  const startTour = () => {
    if (area) go(null);
    setTouring(true);
  };

  const live = biz.status === "live";
  // Their own domain once it's connected
  const siteUrl = storefrontUrl(biz.slug, biz.custom_domain);
  const pathUrl = links.path.replace(/\/t\/[^/]+$/, `/t/${biz.slug}`);
  // With the owner's preview key, so it opens whether or not the site is public yet
  const viewUrl = `${pathUrl}?preview=${previewKey}`;
  // What Copy and the QR code hand out: the public address only once it opens for everyone
  const isPublic = live && billingAllowsLive(biz);
  const shareUrl = isPublic ? siteUrl : viewUrl;
  const lid = biz.plan === "network" ? NETWORK_BRAND.color : biz.brand_color;

  const toggleLive = async () => {
    // Nothing to pay with yet: the plan comes first
    if (!live && !billingAllowsLive(biz)) {
      if (area) go(null);
      setLiveError("Start your plan to go live.");
      setTimeout(() => document.getElementById("billing")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
      return;
    }
    if (live && !window.confirm("Take your booking site offline? Customers can't book until you go live again.")) return;
    setLiveBusy(true);
    setLiveError("");
    const res = await setToteBusinessLive(!live).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setLiveBusy(false);
    if (!res.ok) setLiveError(res.error);
    else setBiz((b) => ({ ...b, status: res.status }));
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* blocked */
    }
  };
  const signOut = async () => {
    await getSupabaseBrowserClient()
      .auth.signOut()
      .catch(() => {});
    window.location.replace("/login?redirect=/rentals/dashboard");
  };

  const paidUp = billingAllowsLive(biz);
  const checklist: { done: boolean; label: string; fix: () => void }[] = [
    // Only before going live: make it theirs, then see it work
    ...(!live && biz.plan === "own_brand" && !biz.network_id ? [{ done: !!biz.logo_url, label: "Add your logo", fix: () => go("settings", "design") }] : []),
    ...(!live ? [{ done: bookings.length > 0, label: "Place a test booking on your preview", fix: () => void window.open(viewUrl, "_blank", "noopener") }] : []),
    {
      done: paidUp,
      label: biz.network_covers_plan
        ? paidUpLabel(network?.name)
        : maxIncludesPlan(biz)
          ? "MAX with Marketing active"
          : "Monthly plan active",
      fix: () => document.getElementById("billing")?.scrollIntoView({ behavior: "smooth", block: "start" }),
    },
    { done: !!biz.contact_email, label: "Contact email for booking requests", fix: () => go("settings", "profile") },
    { done: packages.some((p) => p.active), label: "At least one active package", fix: () => go("pricing") },
    { done: !!biz.home_zip, label: "Service area", fix: () => go("settings", "service-area") },
    { done: !!biz.legal_name, label: "Rental agreement: your legal business name", fix: () => go("settings", "agreement") },
  ];
  const setupDone = checklist.every((c) => c.done);

  // What each tile shows at a glance
  const { due } = followUps(sales.contacts, t);
  const salesLines: TileLine[] = [
    ...(sales.ready ? [{ n: sales.ready, text: "ready to book", urgent: true }] : []),
    ...(due.length ? [{ n: due.length, text: "to follow up" }] : []),
  ];
  if (!salesLines.length) salesLines.push({ text: sales.contacts.length ? "No one to call today" : "Add who sends you moves" });
  const activePkgs = packages.filter((p) => p.active);
  const fromCents = activePkgs.length ? Math.min(...activePkgs.flatMap((p) => p.pricing_tiers.map((x) => x.price_cents))) : 0;
  const blueprintFree = blueprintFreeForBusinesses();

  const siteExtras = (
    <>
      <button type="button" onClick={() => setQrOpen(true)} className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700">
        <QrCode className="h-4 w-4" /> {isPublic ? "QR code" : "Preview QR code"}
      </button>
      <Link href="/rentals/kit" className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700">
        <Printer className="h-4 w-4" /> Branding kit
      </Link>
    </>
  );
  const goLive = (
      <button
        type="button"
        data-tour="golive"
        onClick={toggleLive}
        disabled={liveBusy}
        className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-bold disabled:opacity-60 ${
          live ? "bg-slate-800 text-slate-200 hover:bg-slate-700" : "bg-yellow-400 text-slate-950 hover:bg-yellow-300"
        }`}
      >
        {liveBusy && <Loader2 className="h-4 w-4 animate-spin" />}
        {live ? "Take offline" : "Go live"}
      </button>
  );
  const siteActions = (
    <>
      <button type="button" onClick={copy} className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700">
        {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
        {copied ? "Copied" : isPublic ? "Copy" : "Copy preview link"}
      </button>
      <a href={viewUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700">
        <ExternalLink className="h-4 w-4" /> {isPublic ? "View" : "Preview"}
      </a>
      {siteExtras}
      {goLive}
    </>
  );

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <header className="border-b border-slate-800 bg-slate-950/90">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          {biz.network_id ? (
            <NetworkLogo biz={biz} />
          ) : biz.plan === "own_brand" ? (
            <HeaderLogo biz={biz} setBiz={setBiz} />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-lg font-black" style={{ background: NETWORK_BRAND.color, color: NETWORK_BRAND.navy }}>
              {displayName(biz).replace(/^Storage Network /, "").charAt(0).toUpperCase()}
            </div>
          )}
          <button type="button" onClick={() => go(null)} className="min-w-0 flex-1 text-left" aria-label="Dashboard home">
            <span className="block truncate text-lg font-extrabold leading-tight">{displayName(biz)}</span>
            <span className="block truncate text-xs text-slate-400" suppressHydrationWarning>
              {date || " "}
            </span>
          </button>
          <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${live ? "bg-emerald-400/15 text-emerald-300" : "bg-slate-800 text-slate-300"}`}>{live ? "Live" : "Draft"}</span>
          {installer && (
            <Link
              href="/dashboard"
              title="Installer dashboard"
              aria-label="Installer dashboard"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <Hammer className="h-5 w-5" />
            </Link>
          )}
          <button
            type="button"
            data-tour="tour"
            onClick={startTour}
            title="Take the tour"
            aria-label="Take the tour"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <Compass className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={signOut}
            title="Sign out"
            aria-label="Sign out"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5">
        {area === null ? (
          <div className="space-y-4">
            {/* Setting up: the booking site and its checklist come first. After that it's a slim bar under the tiles. */}
            {!setupDone && (
              <>
                <section className={card} data-tour="site">
                  <div className="flex items-center gap-3">
                    <Store className="h-5 w-5 shrink-0 text-yellow-400" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-300">Your booking site</p>
                      <p className="break-all font-mono text-sm">{siteUrl.replace(/^https:\/\/(www\.)?/, "")}</p>
                    </div>
                  </div>
                  {!isPublic && (
                    <p className="mt-2 text-sm text-yellow-200">Anyone with your preview link can see your draft. Your public address works once you go live.</p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">{siteActions}</div>
                  <p className="mt-4 text-sm font-bold">
                    {live ? "Finish setup" : "Make it yours"} <span className="font-normal text-slate-400">{checklist.filter((c) => c.done).length} of {checklist.length}</span>
                  </p>
                  <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                    {checklist.map((c) => (
                      <li key={c.label}>
                        {c.done ? (
                          <span className="flex items-center gap-1.5 py-1 text-sm text-emerald-300">
                            <Check className="h-4 w-4" /> {c.label}
                          </span>
                        ) : (
                          <button type="button" onClick={c.fix} className="flex w-full items-center gap-1.5 rounded-lg py-1 text-left text-sm text-slate-300 hover:text-white">
                            <span className="h-4 w-4 shrink-0 rounded-full border-2 border-slate-600" aria-hidden />
                            <span className="flex-1">{c.label}</span>
                            <ChevronRight className="h-4 w-4 text-slate-500" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
                {!paidUp && (
                  <div id="billing" className="scroll-mt-4">
                    {biz.network_covers_plan ? (
                      <CoveredPlanCard biz={biz} network={network} />
                    ) : maxIncludesPlan(biz) ? (
                      <MaxPlanCard biz={biz} setBiz={setBiz} onOpenPayments={() => go("settings", "payments")} />
                    ) : (
                      <BillingCard biz={biz} setBiz={setBiz} onOpenPayments={() => go("settings", "payments")} />
                    )}
                  </div>
                )}
              </>
            )}
            {liveError && <p className="text-sm text-red-400" role="alert">{liveError}</p>}
            {network && <NetworkCard network={network} />}
            {prefilled && !prefilled.seen && (
              <PrefilledCard prefilled={{ ...prefilled, samplePrices: prefilled.samplePrices && packages === initialPackages }} biz={biz} onOpen={go} />
            )}
            {leadPack && !live && (
              <button type="button" onClick={() => go("sales")} className={`${card} flex w-full items-center gap-3 text-left hover:border-yellow-400/60`}>
                <Handshake className="h-5 w-5 shrink-0 text-yellow-400" />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">Your lead pack is in Sales</span>
                  <span className="block text-sm text-slate-400">
                    {leadPack.partners} local {leadPack.partners === 1 ? "partner" : "partners"}, with a few to follow up with each day. We haven&apos;t contacted anyone.
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
              </button>
            )}

            {/* Until the first real booking: a 15-minute launch call with us */}
            <LaunchCallCard show={!bookings.some((b) => b.status !== "cancelled")} />
            <PushPrompt app="rentals" />

            {/* Sized by how often you need them: every day, every week, now and then */}
            <div data-tour="tiles" className="grid grid-cols-2 gap-3">
              <BigTile onClick={() => go("bookings")} icon={<CalendarDays className="h-5 w-5" />} title="Bookings" lines={bookingsTile(bookings, t, weekDay)} />
              <BigTile onClick={() => go("sales")} icon={<Handshake className="h-5 w-5" />} title="Sales" lines={salesLines} />
              <Tile onClick={() => go("totes")} title="Totes" tour="totes" icon={<ToteStacks lid={lid} className="h-9" />} light>
                {biz.rental_tote_stock ? `${biz.rental_tote_stock.toLocaleString("en-US")} to rent` : "Count and track"}
              </Tile>
              <Tile onClick={() => go("pricing")} title="Pricing" icon={<BadgeDollarSign className="h-5 w-5" />}>
                {activePkgs.length ? `From ${formatCents(fromCents)}` : <span className="text-yellow-400">Add a package</span>}
              </Tile>
            </div>
            <div data-tour="more" className="grid grid-cols-4 gap-2 sm:gap-3">
              <SmallTile onClick={() => go("settings")} icon={<Settings className="h-5 w-5" />} title="Settings" tour="settings" />
              <SmallTile onClick={() => go("reviews")} icon={<Star className="h-5 w-5" />} title="Reviews" />
              <SmallTile onClick={() => go("gifts")} icon={<Gift className="h-5 w-5" />} title="Gifts" />
              <SmallTile
                onClick={() => go("blueprint")}
                icon={<Trophy className="h-5 w-5" />}
                title="Blueprint"
                tour="blueprint"
                badge={!biz.blueprint_claimed_at ? (blueprintFree ? "Free" : formatCents(BLUEPRINT_PRICE_CENTS)) : undefined}
              />
            </div>

            {setupDone && (
              <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5" data-tour="site" aria-label="Your booking site">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">Your booking site</p>
                    <p className="truncate text-sm text-slate-400">{siteUrl.replace(/^https:\/\/(www\.)?/, "")}</p>
                  </div>
                  <button type="button" onClick={copy} aria-label={copied ? "Copied" : "Copy link"} title="Copy link" className={siteIcon}>
                    {copied ? <Check className="h-5 w-5 text-emerald-400" /> : <Copy className="h-5 w-5" />}
                  </button>
                  <a href={viewUrl} target="_blank" rel="noopener noreferrer" aria-label={isPublic ? "View your site" : "Preview your site"} title={isPublic ? "View" : "Preview"} className={siteIcon}>
                    <ExternalLink className="h-5 w-5" />
                  </a>
                  <button type="button" onClick={() => setMoreSite((x) => !x)} aria-expanded={moreSite || touring} aria-label="More for your site" title="More" className={siteIcon}>
                    <MoreHorizontal className="h-5 w-5" />
                  </button>
                </div>
                {(moreSite || touring || !live) && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(moreSite || touring) && siteExtras}
                    {goLive}
                  </div>
                )}
              </section>
            )}

            <MaxMarketing name={displayName(biz)} initialStatus={biz.max_marketing_status} />
          </div>
        ) : area === "settings" ? null : area === "bookings" ? (
          <BookingsPanel
            bookings={bookings}
            setBookings={setBookings}
            live={live}
            slug={biz.slug}
            packages={packages}
            timeWindows={biz.time_windows ?? []}
            paysOnline={biz.payments_enabled}
            onSchedule={() => go("settings", "schedule")}
            page={page.id}
            onPage={openPage}
            onBack={closePage}
            onHome={goHome}
          />
        ) : area === "sales" ? (
          <SalesPanel bookings={bookings} page={page.id} from={page.from} onPage={openPage} onBack={closePage} onHome={goHome} onGlance={(g) => setSales((x) => ({ ...x, ...g }))} />
        ) : area === "pricing" ? (
          <PricingPanel
            packages={packages}
            setPackages={setPackages}
            extras={biz.extras ?? []}
            onExtras={(extras) => setBiz((b) => ({ ...b, extras }))}
            windows={biz.time_windows ?? []}
            onWindows={(time_windows) => setBiz((b) => ({ ...b, time_windows }))}
            deliveryLine={deliveryLine(biz.distance_fees)}
            onDelivery={() => go("settings", "delivery-fees")}
            page={page.id}
            onPage={openPage}
            onBack={closePage}
            onHome={goHome}
          />
        ) : area === "totes" ? (
          <TotesPanel
            bookings={bookings}
            stock={biz.rental_tote_stock}
            lid={lid}
            page={page.id}
            from={page.from}
            onPage={openPage}
            onBack={closePage}
            onHome={goHome}
            onBooking={(id) => go("bookings", id)}
            onStock={() => go("settings", "stock")}
          />
        ) : (
          <div>
            <AreaBar back="Home" onBack={goHome} />
            <h1 className="mb-4 text-2xl font-black">{AREA_TITLE[area]}</h1>

            {area === "reviews" && <ReviewsPanel slug={biz.slug} />}
            {area === "blueprint" && (
              <BlueprintPanel
                lid={lid}
                onGo={(tab) => go(tab === "packages" ? "pricing" : tab === "business" ? "settings" : (tab as Area))}
              />
            )}
            {area === "gifts" && <GiftsPanel biz={biz} setBiz={setBiz} />}
          </div>
        )}

        {/* Stays around, out of sight, while it holds changes they haven't saved */}
        {(area === "settings" || unsaved.length > 0) && (
          <div hidden={area !== "settings"}>
            <SettingsArea
              biz={biz}
              setBiz={setBiz}
              section={section}
              onSection={goSection}
              onHome={goHome}
              unsaved={unsaved}
              setUnsaved={setUnsaved}
              bookings={bookings}
              packages={packages}
              cityPages={cityPages}
              onAreaSaved={() => getMyCityPages().then(setCityPages).catch(() => {})}
              builderArea={builderArea}
              previewKey={previewKey}
              siteUrl={shareUrl}
              listed={live && paidUp}
              makingLook={makingLook}
              siteDomain={siteDomain}
              networkCard={network ? <NetworkCard network={network} leave /> : null}
              networkName={network?.name ?? null}
              billing={
                biz.network_covers_plan ? (
                  <CoveredPlanCard biz={biz} network={network} />
                ) : maxIncludesPlan(biz) ? (
                  <MaxPlanCard biz={biz} setBiz={setBiz} onOpenPayments={() => goSection("payments")} />
                ) : (
                  <BillingCard biz={biz} setBiz={setBiz} onOpenPayments={() => goSection("payments")} />
                )
              }
            />
          </div>
        )}

        {qrOpen && (
          <QrLightbox value={shareUrl} title={isPublic ? "Your booking site QR code" : "Your preview QR code"} filename={`${biz.slug}-${isPublic ? "booking" : "preview"}-qr`} onClose={() => setQrOpen(false)}>
            <p className="mt-3 text-center text-sm text-slate-600">
              {isPublic ? "Put it on your vehicle, flyers and business cards. It opens your booking site." : "It opens your draft, to show someone. Don't print this one: your booking QR code is here once you go live."}
            </p>
          </QrLightbox>
        )}

        <RentalsTour open={touring} onClose={() => setTouring(false)} />

        <p className="pt-8 text-center text-xs text-slate-500">
          Need help? <Link href="/support" className="underline">Contact Storage Network</Link>
        </p>
      </main>
    </div>
  );
}

// ── Home tiles ───────────────────────────────────────────────────────────

const tileBase =
  "group relative min-w-0 rounded-2xl border border-slate-800 text-left transition-colors hover:border-yellow-400/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400";
const siteIcon = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-slate-200 hover:bg-slate-700";

/** Every day: says what's waiting before it's opened */
function BigTile({ onClick, icon, title, lines }: { onClick: () => void; icon: React.ReactNode; title: string; lines: TileLine[] }) {
  return (
    <button type="button" onClick={onClick} className={`${tileBase} flex min-h-[12.5rem] flex-col bg-[#0E1A2B] p-3.5 sm:p-5`}>
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-yellow-400 text-slate-950">{icon}</span>
      <ChevronRight className="absolute right-3 top-3.5 h-4 w-4 text-slate-600 group-hover:text-yellow-400 sm:right-4 sm:top-5" aria-hidden />
      <span className="mt-3 block text-xl font-black leading-tight sm:text-2xl">{title}</span>
      <span className="mt-1.5 block space-y-0.5">
        {lines.map((l) => (
          <span key={l.text} className={`block text-sm leading-snug ${l.urgent ? "font-semibold text-amber-300" : l.n ? "text-white" : "text-slate-400"}`}>
            {l.n !== undefined && <b className="text-lg font-black tabular-nums">{l.n}</b>} {l.text}
          </span>
        ))}
      </span>
    </button>
  );
}

/** Most weeks: one line on where it stands */
function Tile({ onClick, icon, title, children, light, tour }: { onClick: () => void; icon: React.ReactNode; title: string; children: React.ReactNode; light?: boolean; tour?: string }) {
  return (
    <button type="button" onClick={onClick} data-tour={tour} className={`${tileBase} flex min-h-[5rem] items-center gap-3 bg-[#0E1A2B] p-3 sm:px-5`}>
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl ${light ? "bg-gradient-to-b from-[#EEF2F7] to-[#C9D3DF]" : "bg-slate-800 text-yellow-400"}`}>{icon}</span>
      <span className="min-w-0">
        <span className="block font-extrabold leading-tight sm:text-lg">{title}</span>
        <span className="mt-0.5 block truncate text-sm text-slate-400">{children}</span>
      </span>
    </button>
  );
}

/** Now and then */
function SmallTile({ onClick, icon, title, badge, tour }: { onClick: () => void; icon: React.ReactNode; title: string; badge?: string; tour?: string }) {
  return (
    <button type="button" onClick={onClick} data-tour={tour} className={`${tileBase} flex min-h-[4.5rem] flex-col items-center justify-center gap-1.5 bg-slate-900/60 px-1 py-3`}>
      <span className="text-slate-300 group-hover:text-yellow-400">{icon}</span>
      <span className="max-w-full truncate text-[13px] font-semibold sm:text-sm">{title}</span>
      {badge && <span className="absolute -top-2 right-1 rounded-full bg-yellow-400 px-2 py-0.5 text-[11px] font-bold text-slate-950">{badge}</span>}
    </button>
  );
}

// ── Header logo (own brand: click to upload) ─────────────────────────────

function HeaderLogo({ biz, setBiz }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const upload = async (file: File) => {
    setBusy(true);
    setError("");
    const fd = new FormData();
    fd.append("file", file);
    const res = await uploadToteBusinessLogo(fd).catch(() => ({ ok: false as const, error: "Upload failed." }));
    setBusy(false);
    if (!res.ok) setError(res.error);
    else setBiz({ ...biz, logo_url: res.url });
  };
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={busy}
        title={biz.logo_url ? "Change your logo" : "Upload your logo"}
        aria-label={biz.logo_url ? "Change your logo" : "Upload your logo"}
        className="group relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-lg text-lg font-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400"
        style={{ background: biz.brand_color, color: "#0F172A" }}
      >
        {biz.logo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={biz.logo_url} alt="" className="h-10 w-10 bg-white object-contain" />
        ) : (
          biz.name.charAt(0).toUpperCase()
        )}
        <span
          className={`absolute inset-0 flex items-center justify-center bg-slate-950/70 text-white transition-opacity ${busy ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"}`}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
        </span>
      </button>
      {/* No logo yet: a small badge says the square is clickable */}
      {!biz.logo_url && !busy && (
        <span className="pointer-events-none absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-yellow-400 text-slate-950 ring-2 ring-slate-950" aria-hidden>
          <Plus className="h-3 w-3" />
        </span>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) upload(f);
          e.target.value = "";
        }}
      />
      {error && (
        <p className="absolute left-0 top-12 z-20 w-56 rounded-lg bg-red-950 px-3 py-2 text-xs text-red-200 ring-1 ring-red-800" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

// ── Network locations ────────────────────────────────────────────────────

function paidUpLabel(name: string | undefined): string {
  return `Plan paid by ${name ?? "your network"}`;
}

/** A network location's logo: the parent's, not changeable here. */
function NetworkLogo({ biz }: { biz: ToteBusiness }) {
  return biz.logo_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={biz.logo_url} alt="" className="h-10 w-10 shrink-0 rounded-lg bg-white object-contain" />
  ) : (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-lg font-black text-slate-950" style={{ background: biz.brand_color }}>
      {biz.name.charAt(0).toUpperCase()}
    </div>
  );
}

/** The network this location belongs to, and its terms. */
function NetworkCard({ network, leave = false }: { network: MyNetworkMembership; leave?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const doLeave = async () => {
    if (!window.confirm(`Leave ${network.name}? Your site keeps running with your packages and bookings. ${network.coversPlan ? "You'll pick and pay your own plan." : ""}`)) return;
    setBusy(true);
    const res = await leaveToteNetwork().catch(() => ({ ok: false as const, error: "Something went wrong." }));
    if (!res.ok) {
      setBusy(false);
      return setError(res.error);
    }
    window.location.reload();
  };
  return (
    <section className={`${card} flex flex-wrap items-center gap-3`}>
      <Handshake className="h-5 w-5 shrink-0 text-yellow-400" />
      <p className="min-w-0 flex-1 text-sm text-slate-300">
        Part of <b className="text-white">{network.name}</b>. {network.name} receives {network.cutLabel}
        {network.coversPlan ? ` and pays your Storage Network plan.` : "."}
      </p>
      {leave && (
        <button type="button" onClick={doLeave} disabled={busy} className="text-sm font-semibold text-slate-400 hover:text-red-400 disabled:opacity-60">
          {busy ? "Leaving…" : "Leave network"}
        </button>
      )}
      {error && <p className="w-full text-sm text-red-400" role="alert">{error}</p>}
    </section>
  );
}

/** Billing for a location whose network pays its plan. */
/** MAX with Marketing is the plan: nothing else to pay. */
function MaxPlanCard({ biz, setBiz, onOpenPayments }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void; onOpenPayments?: () => void }) {
  const late = biz.max_marketing_status === "past_due";
  const bill = useMyPlanBill();
  return (
    <section className={card}>
      <p className="mb-1 text-sm font-semibold text-slate-400">How you pay</p>
      <MyPlanBill bill={bill} />
      <p className="mt-3 text-sm text-slate-400">
        {late
          ? "Update your card from MAX with Marketing on your dashboard home to keep your site live."
          : "It includes your Storage Network plan, so there's no separate monthly plan. Customers' card payments go into your own Stripe account."}
      </p>
      {!late && <PaydownSetting biz={biz} setBiz={setBiz} onOpenPayments={onOpenPayments} />}
    </section>
  );
}

function CoveredPlanCard({ biz, network }: { biz: ToteBusiness; network: MyNetworkMembership | null | undefined }) {
  const name = network?.name ?? "Your network";
  const on = subscriptionAllowsLive(biz.subscription_status);
  return (
    <section className={card}>
      <p className="font-bold">{on ? `${name} pays your plan` : `Waiting on ${name} to start your plan`}</p>
      <p className="mt-1 text-sm text-slate-400">
        {on
          ? "Nothing to pay Storage Network. Customers' card payments go into your own Stripe account."
          : `${name} covers your Storage Network plan. Once they start it, you can go live. Everything else you can set up now.`}
      </p>
    </section>
  );
}

// ── Billing ──────────────────────────────────────────────────────────────

const SUB_LABEL: Record<string, string> = {
  none: "Not subscribed",
  trialing: "Trial",
  active: "Active",
  past_due: "Payment due",
  canceled: "Canceled",
};

/**
 * Booking pay-down: a share of each card booking pays toward the plan, up to
 * the next charge. Shown with the plan (Core or MAX with Marketing).
 */
function PaydownSetting({ biz, setBiz, onOpenPayments }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void; onOpenPayments?: () => void }) {
  const [busy, setBusy] = useState<number | "off" | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<{ nextChargeCents: number; coveredCents: number; periodEnd: string } | null>(null);
  const on = biz.paydown_percent ?? null;
  useEffect(() => {
    if (!on) return setStatus(null);
    let live = true;
    getTotePaydown()
      .then((s) => live && setStatus(s))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [on]);
  const pick = async (p: number | null) => {
    if (p === on) return;
    setBusy(p ?? "off");
    setError("");
    const res = await setTotePaydownPercent(p).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(null);
    if (!res.ok) setError(res.error);
    else setBiz(res.business);
  };
  const choices: (number | null)[] = [null, ...PAYDOWN_PERCENTS];
  const pct = status && status.nextChargeCents > 0 ? Math.min(100, Math.round((status.coveredCents / status.nextChargeCents) * 100)) : 0;
  return (
    <div className="mt-4 rounded-xl border border-slate-800 p-3">
      <p className="font-bold">Pay down your plan with bookings</p>
      <p className="mt-1 text-sm text-slate-400">
        A share of each card booking goes toward your next plan charge, and the rest is charged to your card. Once your bookings cover the charge, we stop taking a share until your next bill.
      </p>
      {biz.payments_enabled ? (
        <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Share of each booking">
          {choices.map((p) => {
            const sel = p === on;
            return (
              <button
                key={p ?? "off"}
                type="button"
                role="radio"
                aria-checked={sel}
                onClick={() => pick(p)}
                disabled={busy !== null}
                className={`flex items-center gap-1 rounded-lg border px-3 py-1.5 text-sm font-bold disabled:opacity-60 ${sel ? "border-yellow-400 bg-yellow-400/10 text-yellow-300" : "border-slate-700 text-slate-300 hover:border-slate-500"}`}
              >
                {busy === (p ?? "off") && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {p === null ? "Off" : `${p}%`}
              </button>
            );
          })}
        </div>
      ) : (
        <button type="button" onClick={onOpenPayments} className="mt-3 rounded-lg bg-slate-800 px-3 py-1.5 text-sm font-semibold hover:bg-slate-700">
          Turn on card payments to use this
        </button>
      )}
      {on && status && (
        <div className="mt-3">
          <div className="h-2 overflow-hidden rounded-full bg-slate-800" aria-hidden>
            <div className="h-full rounded-full bg-emerald-400" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1.5 text-sm text-slate-300">
            {formatCents(status.coveredCents)} of your next {formatCents(status.nextChargeCents)} charge covered by bookings
            {status.coveredCents >= status.nextChargeCents ? ". Fully covered: no share taken until your next bill." : `. ${formatCents(status.nextChargeCents - status.coveredCents)} left to charge your card.`}
          </p>
        </div>
      )}
      {error && <p className="mt-2 text-sm text-red-400" role="alert">{error}</p>}
    </div>
  );
}

function BillingCard({ biz, setBiz, onOpenPayments }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void; onOpenPayments: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [returned, setReturned] = useState<"success" | "cancelled" | null>(null);
  const plan = TOTE_BUSINESS_PLANS[biz.plan];
  const priceCents = planPriceCents(biz);
  const planName = biz.installer_rate ? "Installer rate" : plan.name;
  const subscribed = subscriptionAllowsLive(biz.subscription_status);
  const bill = useMyPlanBill();
  const canSwitch = biz.subscription_status === "none" || biz.subscription_status === "canceled";
  const intro = inIntro(biz.intro_ends_at);
  const monthly = intro ? (
    <>
      <s className="font-semibold opacity-60">{formatCents(priceCents)}</s> {formatCents(introCents(priceCents))}/month
    </>
  ) : (
    `${formatCents(priceCents)}/month`
  );

  useEffect(() => {
    const b = new URLSearchParams(window.location.search).get("billing");
    if (b === "success" || b === "cancelled") setReturned(b);
  }, []);

  const go = async (kind: "start" | "portal") => {
    setBusy(kind);
    setError("");
    const res = await (kind === "start" ? startToteBusinessSubscription() : openToteBusinessBillingPortal()).catch(() => ({
      ok: false as const,
      error: "Something went wrong.",
    }));
    if (!res.ok) {
      setBusy(null);
      setError(res.error);
      return;
    }
    window.location.href = res.url;
  };
  const switchPlan = async (p: ToteBusinessPlan) => {
    setBusy(p);
    setError("");
    const res = await setToteBusinessPlan(p).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(null);
    if (!res.ok) setError(res.error);
    else setBiz(res.business);
  };
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center gap-3">
        <CreditCard className="h-5 w-5 shrink-0 text-yellow-400" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-400">How you pay</p>
          {subscribed ? (
            <MyPlanBill bill={bill} />
          ) : (
            <p className="font-bold">
              {planName} · {monthly}
            </p>
          )}
          {!subscribed && intro && (
            <p className="text-sm font-semibold text-yellow-400">
              Intro offer: {INTRO_OFFER.percentOff}% off until {new Date(biz.intro_ends_at!).toLocaleDateString("en-US", { month: "long", day: "numeric" })}
            </p>
          )}
          {!subscribed && (
            <span className="mt-1 inline-block whitespace-nowrap rounded-full bg-slate-800 px-2 py-0.5 text-xs font-bold text-slate-300">{SUB_LABEL[biz.subscription_status] ?? biz.subscription_status}</span>
          )}
        </div>
        {(subscribed || biz.subscription_status === "canceled") && bill?.kind !== "free" && (
          <button type="button" onClick={() => go("portal")} disabled={!!busy} className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700 disabled:opacity-60">
            {busy === "portal" && <Loader2 className="h-4 w-4 animate-spin" />} Manage billing
          </button>
        )}
      </div>

      {!subscribed && (
        <div className="mt-4">
          <button type="button" onClick={() => go("start")} disabled={!!busy} className="flex items-center gap-1.5 rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
            {busy === "start" && <Loader2 className="h-4 w-4 animate-spin" />} Start monthly plan
          </button>
        </div>
      )}

      {subscribed && !biz.installer_rate && biz.installer_rate_from && (
        <p className="mt-3 text-sm text-emerald-300">
          Installer rate: your plan drops to {formatCents(INSTALLER_TOTE_PRICE_CENTS)}/month from your first bill after{" "}
          {new Date(biz.installer_rate_from).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}.
        </p>
      )}
      <PaydownSetting biz={biz} setBiz={setBiz} onOpenPayments={onOpenPayments} />
      {canSwitch && (
        <p className="mt-3 text-sm text-slate-400">
          {biz.plan === "network" ? "Want your own name and logo instead? " : "Rather run as Storage Network in your city? "}
          <button
            type="button"
            onClick={() => switchPlan(biz.plan === "network" ? "own_brand" : "network")}
            disabled={!!busy}
            className="font-semibold text-yellow-400 underline disabled:opacity-60"
          >
            Switch to {TOTE_BUSINESS_PLANS[biz.plan === "network" ? "own_brand" : "network"].name}
          </button>
        </p>
      )}
      {returned === "success" && !subscribed && (
        <p className="mt-2 text-sm text-emerald-300" role="status">Payment received. Your plan activates in a moment; refresh if it still says not subscribed.</p>
      )}
      {returned === "cancelled" && !subscribed && <p className="mt-2 text-sm text-slate-400">Checkout cancelled. Start whenever you&apos;re ready.</p>}
      {error && <p className="mt-2 text-sm text-red-400" role="alert">{error}</p>}
    </section>
  );
}

// ── Realtor closing-gift jobs ────────────────────────────────────────────

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "To be scheduled";

function GiftsPanel({ biz, setBiz }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void }) {
  const [f, setF] = useState({ optIn: biz.realtor_gifts_opt_in, stock: String(biz.gift_tote_stock), capacity: String(biz.gift_capacity) });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [jobs, setJobs] = useState<InstallerToteJob[] | null>(null);
  const [jobBusy, setJobBusy] = useState<string | null>(null);
  const [jobError, setJobError] = useState("");

  useEffect(() => {
    listInstallerToteJobs()
      .then(setJobs)
      .catch(() => setJobs([]));
  }, []);

  const save = async (optIn = f.optIn) => {
    setBusy(true);
    setMsg(null);
    const res = await setToteBusinessGiftSettings({ optIn, stock: Number(f.stock), capacity: Number(f.capacity) }).catch(() => ({
      ok: false as const,
      error: "Something went wrong.",
    }));
    setBusy(false);
    if (!res.ok) {
      setMsg({ ok: false, text: res.error });
      return;
    }
    setBiz(res.business);
    setF((x) => ({ ...x, optIn: res.business.realtor_gifts_opt_in }));
    setMsg({ ok: true, text: res.business.realtor_gifts_opt_in ? "You're in the realtor gift pool." : "Saved." });
  };

  const flip = async (job: InstallerToteJob, to: "delivered" | "returned") => {
    setJobBusy(job.id);
    setJobError("");
    const res = await (to === "delivered" ? markGiftDelivered(job.id) : markGiftReturned(job.id)).catch(() => ({ ok: false, error: "Something went wrong." }));
    setJobBusy(null);
    if (!res.ok) setJobError(res.error ?? "Couldn't update the job.");
    else setJobs((all) => (all ?? []).map((j) => (j.id === job.id ? { ...j, status: to } : j)));
  };

  const subscribed = billingAllowsLive(biz);
  const open = (jobs ?? []).filter((j) => j.status === "assigned" || j.status === "delivered");
  const done = (jobs ?? []).filter((j) => j.status === "returned");

  return (
    <div className="space-y-4">
      <section className={card}>
        <div className="mb-2 flex items-center gap-2">
          <Gift className="h-4 w-4 text-yellow-400" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-white">Realtor closing gifts</h2>
          {biz.realtor_gifts_opt_in && <span className="ml-auto rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">In the pool</span>}
        </div>
        <p className="text-sm text-slate-400">
          Realtors on Storage Network send clients tote rentals as closing gifts. Gifts in your service area come to you, priced from your own packages
          (and your delivery charges): drop the totes off, pick them up, and you&apos;re paid your full price to your Stripe account when they&apos;re
          returned. The totes you set aside here come back to your gift count after each job.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label>
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-400">Totes available for gift jobs</span>
            <input className={input} inputMode="numeric" value={f.stock} onChange={(e) => setF((x) => ({ ...x, stock: e.target.value.replace(/\D/g, "") }))} />
          </label>
          <label>
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-400">Gift jobs at once (max)</span>
            <input className={input} inputMode="numeric" value={f.capacity} onChange={(e) => setF((x) => ({ ...x, capacity: e.target.value.replace(/\D/g, "") }))} />
          </label>
        </div>
        {!subscribed && <p className="mt-3 text-sm text-amber-300">Gift jobs start once your monthly plan is active.</p>}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {biz.realtor_gifts_opt_in ? (
            <>
              <button type="button" onClick={() => save(true)} disabled={busy} className="flex items-center gap-2 rounded-lg bg-yellow-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
              </button>
              <button type="button" onClick={() => save(false)} disabled={busy} className="rounded-lg bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-700 disabled:opacity-60">
                Stop taking gift jobs
              </button>
            </>
          ) : (
            <button type="button" onClick={() => save(true)} disabled={busy} className="flex items-center gap-2 rounded-lg bg-yellow-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Take gift jobs
            </button>
          )}
          {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
        </div>
      </section>

      {jobError && <p className="text-sm text-red-400" role="alert">{jobError}</p>}
      {jobs === null ? (
        <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-500" />
      ) : jobs.length === 0 ? (
        <div className={`${card} text-center text-sm text-slate-400`}>No gift jobs yet. New ones show up here and in your email.</div>
      ) : (
        <>
          {open.length > 0 && (
            <ul className="space-y-3">
              {open.map((j) => (
                <li key={j.id} className={card}>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-extrabold">{j.recipient_name}</p>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${j.status === "assigned" ? "bg-sky-400/15 text-sky-300" : "bg-emerald-400/15 text-emerald-300"}`}>
                          {j.status === "assigned" ? "to deliver" : "to pick up"}
                        </span>
                        {j.pickup_early_requested_at && j.status === "delivered" && (
                          <span className="rounded-full bg-yellow-400/15 px-2 py-0.5 text-xs font-bold text-yellow-300">ready early</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-sm text-slate-300">
                        {j.package_name} · {j.tote_count} totes · {j.duration_days} days · you earn {formatCents(j.payout_cents)}
                      </p>
                      <p className="mt-1 text-sm">
                        {j.status === "assigned" ? "Drop-off" : "Pickup"}{" "}
                        <strong>{when(j.status === "assigned" ? j.delivery_window_start : j.pickup_window_start)}</strong>
                      </p>
                      {j.delivery_address && <p className="mt-1 text-sm text-slate-400">{j.delivery_address}</p>}
                    </div>
                    <button
                      type="button"
                      disabled={jobBusy === j.id}
                      onClick={() => flip(j, j.status === "assigned" ? "delivered" : "returned")}
                      className="flex items-center gap-1.5 self-start rounded-lg bg-yellow-400 px-3 py-2 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
                    >
                      {jobBusy === j.id && <Loader2 className="h-4 w-4 animate-spin" />}
                      {j.status === "assigned" ? "Mark delivered" : "Mark picked up"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {done.length > 0 && (
            <div className={card}>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Completed</p>
              <ul className="divide-y divide-slate-800 text-sm">
                {done.map((j) => (
                  <li key={j.id} className="flex items-center justify-between py-2">
                    <span>
                      {j.recipient_name} · {j.tote_count} totes
                    </span>
                    <span className={j.paid_at ? "text-emerald-300" : "text-slate-400"}>
                      {formatCents(j.payout_cents)} {j.paid_at ? "paid" : "pending"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
