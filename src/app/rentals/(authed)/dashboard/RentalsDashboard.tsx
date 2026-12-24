"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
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
  MapPin,
  Phone,
  Plus,
  Printer,
  QrCode,
  Settings,
  Star,
  Store,
  Target,
  Trophy,
  Upload,
  Hammer,
} from "lucide-react";
import QrLightbox from "@/components/qr/QrLightbox";
import { ToteStacks } from "@/components/totes/ToteArt";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import TotesPanel from "./TotesPanel";
import ReviewsPanel from "./ReviewsPanel";
import AgreementCard from "./AgreementCard";
import StorefrontInfoCard from "./StorefrontInfoCard";
import GoogleProfileCard from "./GoogleProfileCard";
import ExtrasCard from "./ExtrasCard";
import BlueprintPanel from "./BlueprintPanel";
import LaunchCallCard from "./LaunchCallCard";
import BookingCard from "./BookingCard";
import { PushPrompt } from "@/components/dashboard/PushNotifications";
import NotificationsCard from "./NotificationsCard";
import PricingPanel from "./PricingPanel";
import ScheduleCard from "./ScheduleCard";
import SalesPanel from "./SalesPanel";
import { BLUEPRINT_PRICE_CENTS, blueprintFreeForBusinesses } from "@/lib/tote-blueprint";
import TimeWindowsCard from "./TimeWindowsCard";
import DiscountsCard from "./DiscountsCard";
import RentalsTour, { tourSeen } from "./RentalsTour";
import DispatchScanner from "./DispatchScanner";
import NewBookingSheet, { dayRun, fitFor } from "./NewBookingSheet";
import { MyPlanBill, useMyPlanBill } from "./MyPlanBill";
import MaxMarketing from "./MaxMarketing";
import PrefilledCard from "./PrefilledCard";
import SiteLookCard, { useFirstLook } from "./SiteLookCard";
import SiteDomainCard from "./SiteDomainCard";
import { getMySiteDomain } from "@/app/actions/site-domain";
import type { SiteDomain } from "@/lib/site-domain";
import { hasOwnLook } from "@/lib/site-look";
import type { Prefilled } from "@/lib/pack-prefilled";
import { getOrderScanCounts } from "@/app/actions/tote-manager";
import { leaveToteNetwork, type MyNetworkMembership } from "@/app/actions/tote-network";
import type { CityPageLink } from "@/lib/server/tote-rental-cities";
import {
  openToteBusinessBillingPortal,
  setBookingStatus,
  approveToteBooking,
  getMyToteDailyUse,
  type ToteDailyUse,
  setToteBusinessLive,
  setToteBusinessServiceArea,
  setToteDistanceFees,
  connectToteBusinessStripe,
  getMyCityPages,
  getToteBusinessPaymentStatus,
  setToteBusinessPayments,
  setToteBusinessGiftSettings,
  setToteBusinessPlan,
  setTotePaydownPercent,
  getTotePaydown,
  startToteBusinessSubscription,
  updateToteBusiness,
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
  TOTE_BUSINESS_ROOT_DOMAIN,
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
  type BookingStatus,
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
const inDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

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
}) {
  const [biz, setBiz] = useState(initialBusiness);
  const makingLook = useFirstLook(biz, setBiz);
  const [cityPages, setCityPages] = useState(initialCityPages);
  const [packages, setPackages] = useState(initialPackages);
  const [bookings, setBookings] = useState(initialBookings);
  const [area, setArea] = useState<Area | null>(null);
  // Their own domain, when it's offered (null: it isn't)
  const [siteDomain, setSiteDomain] = useState<{ domain: SiteDomain | null } | null>(null);
  useEffect(() => {
    if (area !== "settings") return;
    getMySiteDomain().then(setSiteDomain).catch(() => {});
  }, [area]);
  const [date, setDate] = useState("");
  // Each tile opens its own screen; the address bar and Back button follow.
  useEffect(() => {
    setArea(readArea());
    setDate(headerDate(new Date()));
    // A link to a section (?tab=settings#google, from the welcome email): there once it renders
    const anchor = window.location.hash.slice(1);
    if (anchor) setTimeout(() => document.getElementById(anchor)?.scrollIntoView({ block: "start" }), 300);
    const onPop = () => setArea(readArea());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const go = (a: Area | null, anchor?: string) => {
    const url = new URL(window.location.href);
    if (a) url.searchParams.set("tab", a);
    else url.searchParams.delete("tab");
    url.hash = "";
    window.history.pushState(null, "", url);
    setArea(a);
    // After the new screen renders: its top, or the section asked for
    requestAnimationFrame(() => {
      const el = anchor ? document.getElementById(anchor) : null;
      if (el) el.scrollIntoView({ block: "start" });
      else window.scrollTo({ top: 0 });
    });
  };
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

  const pending = bookings.filter((b) => b.status === "requested").length;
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
    ...(!live && biz.plan === "own_brand" && !biz.network_id ? [{ done: !!biz.logo_url, label: "Add your logo", fix: () => go("settings", "profile") }] : []),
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
  const t = today();
  const upcoming = bookings
    .filter((b): b is ToteBusinessBooking & { delivery_date: string } => b.status === "confirmed" && !!b.delivery_date && b.delivery_date >= t)
    .sort((a, b) => a.delivery_date.localeCompare(b.delivery_date));
  const activePkgs = packages.filter((p) => p.active);
  const fromCents = activePkgs.length ? Math.min(...activePkgs.flatMap((p) => p.pricing_tiers.map((x) => x.price_cents))) : 0;
  const blueprintFree = blueprintFreeForBusinesses();

  const siteActions = (
    <>
      <button type="button" onClick={copy} className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700">
        {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
        {copied ? "Copied" : isPublic ? "Copy" : "Copy preview link"}
      </button>
      <a href={viewUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700">
        <ExternalLink className="h-4 w-4" /> {isPublic ? "View" : "Preview"}
      </a>
      <button type="button" onClick={() => setQrOpen(true)} className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700">
        <QrCode className="h-4 w-4" /> {isPublic ? "QR code" : "Preview QR code"}
      </button>
      <Link href="/rentals/kit" className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700">
        <Printer className="h-4 w-4" /> Branding kit
      </Link>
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
            {/* Booking site: the setup checklist until it's done, then one slim bar */}
            {setupDone ? (
              <section className={`${card} flex flex-wrap items-center gap-2 !py-3`} data-tour="site">
                <span className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:flex-1">
                  <Store className="h-4 w-4 shrink-0 text-yellow-400" />
                  <span className="truncate font-mono text-sm">{siteUrl.replace(/^https:\/\/(www\.)?/, "")}</span>
                </span>
                {siteActions}
              </section>
            ) : (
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

            {/* The four you use most: two big on the left, Totes and Settings on the right */}
            <div data-tour="tiles" className="grid grid-cols-[1.55fr_1fr] grid-rows-[repeat(6,minmax(2.6rem,auto))] gap-3 sm:grid-cols-[7fr_3fr] sm:grid-rows-[repeat(6,3.4rem)]">
              <Tile onClick={() => go("bookings")} className="row-span-3" icon={<CalendarDays className="h-5 w-5" />} title="Bookings" big>
                {pending > 0 ? (
                  <span className="text-yellow-400">
                    <b className="text-2xl font-black">{pending}</b> new {pending === 1 ? "request" : "requests"}
                  </span>
                ) : upcoming[0] ? (
                  <>Next drop-off {nice(upcoming[0].delivery_date)}</>
                ) : (
                  <>No upcoming moves</>
                )}
              </Tile>
              <Tile onClick={() => go("totes")} className="row-span-4" icon={
                  <span className="flex h-24 w-full items-end justify-center rounded-xl bg-gradient-to-b from-[#EEF2F7] to-[#C9D3DF] pb-2 pt-3 sm:h-32">
                    <ToteStacks lid={lid} className="h-full" />
                  </span>
                }
                title="Totes"
                plainIcon
                tour="totes"
              />
              <Tile onClick={() => go("pricing")} className="row-span-3" icon={<BadgeDollarSign className="h-5 w-5" />} title="Pricing" big>
                {activePkgs.length ? (
                  <>
                    {activePkgs.length} {activePkgs.length === 1 ? "package" : "packages"}, from {formatCents(fromCents)}
                  </>
                ) : (
                  <span className="text-yellow-400">Add your first package</span>
                )}
              </Tile>
              <Tile onClick={() => go("settings")} className="row-span-2" icon={<Settings className="h-5 w-5" />} title="Settings" compact tour="settings" />
            </div>

            {/* Everything else, side by side */}
            <div data-tour="more" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <SmallTile onClick={() => go("sales")} icon={<Handshake className="h-5 w-5" />} title="Sales" />
              <SmallTile onClick={() => go("reviews")} icon={<Star className="h-5 w-5" />} title="Reviews" />
              <SmallTile onClick={() => go("gifts")} icon={<Gift className="h-5 w-5" />} title="Gifts" />
              <SmallTile
                onClick={() => go("blueprint")}
                icon={<Trophy className="h-5 w-5" />}
                title="Blueprint"
                tour="blueprint"
                badge={!biz.blueprint_claimed_at ? (blueprintFree ? "FREE" : formatCents(BLUEPRINT_PRICE_CENTS)) : undefined}
              />
            </div>

            <MaxMarketing name={displayName(biz)} initialStatus={biz.max_marketing_status} />
          </div>
        ) : (
          <div>
            <div className="mb-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => (window.history.length > 1 && readArea() === area ? window.history.back() : go(null))}
                className="-ml-2 flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-400 hover:bg-slate-900 hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" /> Home
              </button>
            </div>
            <h1 className="mb-4 text-2xl font-black">{AREA_TITLE[area]}</h1>

            {area === "bookings" && (
              <div className="space-y-5">
                <BookingsPanel
                  bookings={bookings}
                  setBookings={setBookings}
                  live={live}
                  slug={biz.slug}
                  packages={packages}
                  timeWindows={biz.time_windows ?? []}
                  paysOnline={biz.payments_enabled}
                  onSchedule={() => go("settings", "schedule")}
                />
              </div>
            )}
            {area === "pricing" && (
              <div className="space-y-5">
                <PricingPanel packages={packages} setPackages={setPackages} />
                <ExtrasCard extras={biz.extras ?? []} onSaved={(extras) => setBiz({ ...biz, extras })} />
                <TimeWindowsCard windows={biz.time_windows ?? []} onSaved={(time_windows) => setBiz({ ...biz, time_windows })} />
                <DiscountsCard />
              </div>
            )}
            {area === "totes" && <TotesPanel slug={biz.slug} name={displayName(biz)} lid={lid} intro={inIntro(biz.intro_ends_at)} />}
            {area === "sales" && <SalesPanel bookings={bookings} />}
            {area === "reviews" && <ReviewsPanel slug={biz.slug} />}
            {area === "blueprint" && (
              <BlueprintPanel
                lid={lid}
                onGo={(tab) => go(tab === "packages" ? "pricing" : tab === "business" ? "settings" : (tab as Area))}
              />
            )}
            {area === "gifts" && <GiftsPanel biz={biz} setBiz={setBiz} />}
            {area === "settings" && (
              <div className="space-y-5">
                <nav className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" aria-label="Settings sections">
                  {(
                    [
                      ["schedule", "Schedule"],
                      ["service-area", "Service area"],
                      ["billing", "Billing"],
                      ["payments", "Payments"],
                      ["agreement", "Agreement"],
                      ["storefront", "Booking site"],
                      ...(hasOwnLook(biz) ? ([["design", "Site design"]] as const) : []),
                      ...(siteDomain ? ([["domain", "Your domain"]] as const) : []),
                      ["google", "Google"],
                      ["profile", "Profile"],
                      ["notifications", "Notifications"],
                      ...(network ? ([["network", "Network"]] as const) : []),
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
                      className="shrink-0 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
                    >
                      {label}
                    </button>
                  ))}
                </nav>
                <SettingsSection id="schedule" title="Schedule">
                  <ScheduleCard bookings={bookings} editable />
                </SettingsSection>
                <SettingsSection id="service-area" title="Service area">
                  <ServiceAreaCard biz={biz} setBiz={setBiz} builderArea={builderArea} onSaved={() => getMyCityPages().then(setCityPages).catch(() => {})} />
                  <CityPagesCard pages={cityPages} listed={live && paidUp} onSetArea={() => document.getElementById("service-area")?.scrollIntoView({ behavior: "smooth" })} />
                </SettingsSection>
                <SettingsSection id="billing" title="Billing">
                  {biz.network_covers_plan ? (
                    <CoveredPlanCard biz={biz} network={network} />
                  ) : maxIncludesPlan(biz) ? (
                    <MaxPlanCard biz={biz} setBiz={setBiz} onOpenPayments={() => document.getElementById("payments")?.scrollIntoView({ behavior: "smooth" })} />
                  ) : (
                    <BillingCard biz={biz} setBiz={setBiz} onOpenPayments={() => document.getElementById("payments")?.scrollIntoView({ behavior: "smooth" })} />
                  )}
                </SettingsSection>
                <SettingsSection id="payments" title="Payments">
                  <PaymentsCard biz={biz} setBiz={setBiz} />
                </SettingsSection>
                <SettingsSection id="agreement" title="Rental agreement">
                  <AgreementCard biz={biz} setBiz={setBiz} previewKey={previewKey} />
                </SettingsSection>
                <SettingsSection id="storefront" title="Booking site">
                  <StorefrontInfoCard biz={biz} setBiz={setBiz} />
                </SettingsSection>
                {hasOwnLook(biz) && (
                  <SettingsSection id="design" title="Site design">
                    <SiteLookCard biz={biz} setBiz={setBiz} packages={packages} making={makingLook} url={shareUrl} />
                  </SettingsSection>
                )}
                {siteDomain && (
                  <SettingsSection id="domain" title="Your own domain">
                    <SiteDomainCard biz={biz} setBiz={setBiz} start={siteDomain.domain} />
                  </SettingsSection>
                )}
                <SettingsSection id="google" title="Google Business Profile">
                  <GoogleProfileCard
                    biz={biz}
                    cities={cityPages}
                    onAddLink={() => {
                      const el = document.getElementById("google-reviews-link");
                      el?.scrollIntoView({ behavior: "smooth", block: "center" });
                      el?.focus({ preventScroll: true });
                    }}
                  />
                </SettingsSection>
                <SettingsSection id="profile" title="Profile">
                  <BusinessPanel biz={biz} setBiz={setBiz} />
                </SettingsSection>
                <SettingsSection id="notifications" title="Notifications">
                  <NotificationsCard />
                </SettingsSection>
                {network && (
                  <SettingsSection id="network" title="Network">
                    <NetworkCard network={network} leave />
                  </SettingsSection>
                )}
              </div>
            )}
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

function Tile({
  onClick,
  className = "",
  icon,
  title,
  children,
  big,
  compact,
  plainIcon,
  tour,
}: {
  onClick: () => void;
  className?: string;
  icon: React.ReactNode;
  title: string;
  children?: React.ReactNode;
  big?: boolean;
  compact?: boolean;
  plainIcon?: boolean;
  tour?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-tour={tour}
      className={`group relative flex min-w-0 rounded-2xl border border-slate-800 bg-[#0E1A2B] text-left transition-colors hover:border-yellow-400/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 ${
        compact ? "flex-row items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4" : "flex-col justify-between p-3.5 sm:p-5"
      } ${className}`}
    >
      <span
        className={`flex shrink-0 items-center justify-center ${
          plainIcon ? "w-full" : `rounded-xl bg-yellow-400 text-slate-950 ${compact ? "h-8 w-8" : "h-10 w-10"}`
        }`}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className={`block font-black leading-tight ${big ? "text-xl sm:text-2xl" : compact ? "text-sm sm:text-base" : "text-lg sm:text-xl"}`}>{title}</span>
        {children && <span className="mt-1 block text-sm text-slate-400">{children}</span>}
      </span>
      {!compact && !plainIcon && <ChevronRight className="absolute right-3 top-3.5 h-4 w-4 text-slate-600 transition-colors group-hover:text-yellow-400 sm:right-4 sm:top-5" aria-hidden />}
    </button>
  );
}

function SmallTile({ onClick, icon, title, badge, tour }: { onClick: () => void; icon: React.ReactNode; title: string; badge?: string; tour?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-tour={tour}
      className="relative flex items-center gap-2.5 rounded-2xl border border-slate-800 bg-slate-900/60 px-3.5 py-3.5 text-left transition-colors hover:border-yellow-400/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400"
    >
      <span className="text-yellow-400">{icon}</span>
      <span className="min-w-0 flex-1 truncate font-bold">{title}</span>
      {badge && <span className="absolute -top-2 right-2 rounded-full bg-yellow-400 px-2 py-0.5 text-[11px] font-black text-slate-950 shadow">{badge}</span>}
    </button>
  );
}

function SettingsSection({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 space-y-3" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className="pt-2 text-lg font-extrabold">
        {title}
      </h2>
      {children}
    </section>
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
      <p className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-400">How you pay</p>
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

// ── City pages ───────────────────────────────────────────────────────────

const CITY_CHIPS = 8;

/** The /tote-rentals/<city> pages this business is listed on. */
function CityPagesCard({ pages, listed, onSetArea }: { pages: CityPageLink[]; listed: boolean; onSetArea: () => void }) {
  const [all, setAll] = useState(false);
  const [home, ...rest] = pages;
  const shown = all ? rest : rest.slice(0, CITY_CHIPS);
  return (
    <section className={card}>
      <div className="flex items-center gap-2">
        <MapPin className="h-4 w-4 text-yellow-400" />
        <h2 className="text-sm font-bold uppercase tracking-wider text-white">Your city pages</h2>
        {pages.length > 0 && <span className="ml-auto text-xs font-semibold text-slate-400">{pages.length.toLocaleString()} {pages.length === 1 ? "city" : "cities"}</span>}
      </div>
      {!home ? (
        <p className="mt-2 text-sm text-slate-400">
          Set your service area and you&apos;ll be listed on the moving-tote page for every city you deliver to.{" "}
          <button type="button" onClick={onSetArea} className="font-semibold text-yellow-400 underline">
            Set service area
          </button>
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-slate-400">
            {listed
              ? "People looking for moving totes in these cities find you here. Share them like your booking link."
              : "You'll be listed on these pages once you're live with an active subscription."}
          </p>
          <a
            href={`/tote-rentals/${home.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 flex items-center gap-2 rounded-xl bg-slate-800 px-3 py-2.5 hover:bg-slate-700"
          >
            <span className="min-w-0 flex-1">
              <span className="block font-bold">
                Moving totes in {home.city}, {home.stateCode}
              </span>
              <span className="block truncate font-mono text-xs text-slate-400">storage-network.app/tote-rentals/{home.slug}</span>
            </span>
            <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" />
          </a>
          {rest.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {shown.map((c) => (
                <a
                  key={c.slug}
                  href={`/tote-rentals/${c.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-700 hover:text-white"
                >
                  {c.city}, {c.stateCode}
                </a>
              ))}
              {rest.length > CITY_CHIPS && (
                <button type="button" onClick={() => setAll(!all)} className="rounded-full px-3 py-1 text-xs font-semibold text-yellow-400 underline">
                  {all ? "Show fewer" : `+${(rest.length - CITY_CHIPS).toLocaleString()} more`}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

// ── Bookings ─────────────────────────────────────────────────────────────

function BookingsPanel({
  bookings,
  setBookings,
  live,
  slug,
  packages,
  timeWindows,
  paysOnline,
  onSchedule,
}: {
  bookings: ToteBusinessBooking[];
  setBookings: React.Dispatch<React.SetStateAction<ToteBusinessBooking[]>>;
  live: boolean;
  slug: string;
  packages: ToteBusinessPackage[];
  timeWindows: string[];
  paysOnline: boolean;
  /** Open Settings > Schedule */
  onSchedule: () => void;
}) {
  const [view, setView] = useState<"open" | "done" | "calendar">("open");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  // Tote manager on: each order's totes are scanned out before delivery.
  const [scan, setScan] = useState<{ addonActive: boolean; counts: Record<string, number> }>({ addonActive: false, counts: {} });
  const [loading, setLoading] = useState<ToteBusinessBooking | null>(null);
  const [checkingIn, setCheckingIn] = useState<ToteBusinessBooking | null>(null);
  useEffect(() => {
    getOrderScanCounts().then(setScan).catch(() => {});
  }, []);
  // What's committed each day: what fits, for the new-booking sheet and requests waiting on an OK
  const [use, setUse] = useState<ToteDailyUse | null>(null);
  const refreshUse = () => getMyToteDailyUse().then(setUse).catch(() => {});
  useEffect(() => {
    refreshUse();
  }, []);
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 6000);
    return () => clearTimeout(t);
  }, [toast]);
  // Asked for dates when totes or dollies were short: waiting on the owner's OK
  const waiting = bookings.filter((b) => b.status === "requested" && !!b.needs_approval_at && !b.approved_at);
  const approve = async (b: ToteBusinessBooking) => {
    setBusy(b.id);
    setError("");
    const res = await approveToteBooking(b.id).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(null);
    if (!res.ok) return setError(res.error);
    setBookings((all) => all.map((x) => (x.id === b.id ? { ...x, ...res.booking } : x)));
    setToast(
      res.booking.pay_requested_at
        ? `Approved. We emailed ${b.customer_name.split(" ")[0]} a link to pay.`
        : `Approved. We emailed ${b.customer_name.split(" ")[0]} their confirmation.`,
    );
    refreshUse();
  };

  const t = today();
  const week = inDays(7);
  const stats = useMemo(() => {
    const active = bookings.filter((b) => b.status !== "cancelled");
    return {
      requests: bookings.filter((b) => b.status === "requested").length,
      dropoffs: active.filter((b) => (b.status === "confirmed" || b.status === "requested") && !!b.delivery_date && b.delivery_date >= t && b.delivery_date <= week).length,
      // Out with the customer and due this week, or already packed and waiting
      pickups: active.filter(
        (b) => (b.status === "delivered" || (b.status === "confirmed" && !!b.pickup_requested_at)) && (!!b.pickup_requested_at || (!!b.pickup_date && b.pickup_date <= week)),
      ).length,
      booked: active.filter((b) => b.status !== "requested").reduce((s, b) => s + b.price_cents, 0),
    };
  }, [bookings, t, week]);

  const isWaiting = (b: ToteBusinessBooking) => b.status === "requested" && !!b.needs_approval_at && !b.approved_at;
  const openCount = bookings.filter((b) => ["requested", "confirmed", "delivered"].includes(b.status) && !isWaiting(b)).length;
  const shown = bookings
    .filter((b) => (view === "open" ? ["requested", "confirmed", "delivered"].includes(b.status) && !isWaiting(b) : ["returned", "cancelled"].includes(b.status)))
    .sort((a, b) => {
      // Open: next action date first (pickup date once delivered); still
      // waiting on move details, first of all.
      const key = (x: ToteBusinessBooking) => (x.status === "delivered" ? x.pickup_date : x.delivery_date) ?? "";
      const past = (x: ToteBusinessBooking) => x.delivery_date ?? x.created_at.slice(0, 10);
      return view === "open" ? key(a).localeCompare(key(b)) : past(b).localeCompare(past(a));
    });

  const move = async (b: ToteBusinessBooking, next: BookingStatus, opts: { skipScan?: boolean; confirmed?: boolean } = {}) => {
    if (
      next === "cancelled" &&
      !opts.confirmed &&
      !window.confirm(
        b.payment_status === "paid"
          ? `Cancel ${b.customer_name}'s booking? They're refunded ${formatCents(b.price_cents)} in full from your Stripe balance, and we'll email them.`
          : `Cancel ${b.customer_name}'s booking? We'll email them.`,
      )
    )
      return;
    setBusy(b.id);
    setError("");
    const res = await setBookingStatus(b.id, next, { skipScan: opts.skipScan }).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(null);
    if (!res.ok) setError(res.error);
    else
      setBookings((all) =>
        all.map((x) =>
          x.id === b.id
            ? {
                ...x,
                status: res.status,
                payment_status: res.status === "cancelled" && x.payment_status === "paid" ? "refunded" : x.payment_status,
                ...(res.status === "returned" ? { returned_at: new Date().toISOString() } : res.status === "cancelled" ? { cancelled_at: new Date().toISOString() } : {}),
              }
            : x,
        ),
      );
  };

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-4 divide-x divide-slate-800 rounded-2xl border border-slate-800 bg-slate-900/60 py-3">
        {[
          ["Requests", String(stats.requests)],
          ["Drop-offs, 7 days", String(stats.dropoffs)],
          ["Pickups, 7 days", String(stats.pickups)],
          ["Booked", formatCents(stats.booked)],
        ].map(([k, v]) => (
          <div key={k} className="flex flex-col-reverse px-3">
            <dt className="text-[11px] leading-tight text-slate-400">{k}</dt>
            <dd className="text-xl font-black tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      {waiting.length > 0 && (
        <section className="rounded-2xl border border-amber-400/40 bg-amber-400/[0.06] p-4" aria-labelledby="needs-ok">
          <div className="flex items-center gap-2">
            <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-400 px-1.5 text-xs font-black text-slate-950">{waiting.length}</span>
            <h2 id="needs-ok" className="font-extrabold">
              Needs your OK
            </h2>
          </div>
          <p className="mt-1 text-sm text-slate-300">
            These customers asked for dates when your totes or dollies are spoken for. We didn&apos;t turn them away. Approve if you can make it work (add more if you need to), and we
            email them {paysOnline ? "a link to pay" : "their confirmation"}.
          </p>
          <ul className="mt-3 space-y-2">
            {waiting.map((b) => {
              const f = b.delivery_date && b.pickup_date ? fitFor(use, b.tote_count, b.delivery_date, b.pickup_date) : null;
              const dollies = b.dolly_count ?? 0;
              const df = dollies && b.delivery_date && b.pickup_date ? fitFor(use, dollies, b.delivery_date, b.pickup_date, "dollies") : null;
              const shorts = [
                ...(f?.shortDays.length ? [`Short ${b.tote_count - f.free} totes on ${dayRun(f.shortDays)}`] : []),
                ...(df?.shortDays.length ? [`Short ${dollies - df.free} ${dollies - df.free === 1 ? "dolly" : "dollies"} on ${dayRun(df.shortDays)}`] : []),
              ];
              return (
                <li key={b.id} className="rounded-xl bg-slate-950/70 p-3 ring-1 ring-slate-800">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-extrabold">{b.customer_name}</p>
                      <p className="text-sm text-slate-300">
                        {b.package_name} · {b.tote_count} totes{dollies > 0 && ` · ${dollies} ${dollies === 1 ? "dolly" : "dollies"}`} · {formatCents(b.price_cents)}
                      </p>
                      {b.delivery_date && (
                        <p className="text-sm text-slate-400">
                          {nice(b.delivery_date)} → {b.pickup_date ? nice(b.pickup_date) : "–"}
                        </p>
                      )}
                      {(f?.tracked || df?.tracked) && (
                        <p className={`mt-1 text-xs font-bold ${shorts.length ? "text-amber-300" : "text-emerald-300"}`}>
                          {shorts.length ? shorts.join(". ") : "Fits now: enough freed up since they asked"}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Decline ${b.customer_name}'s request? We'll email them.`)) move(b, "cancelled", { confirmed: true });
                      }}
                      disabled={busy === b.id}
                      className="min-h-11 flex-1 rounded-xl bg-slate-800 px-3 text-sm font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-60"
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      onClick={() => approve(b)}
                      disabled={busy === b.id}
                      className="flex min-h-11 flex-[2] items-center justify-center gap-2 rounded-xl bg-yellow-400 px-3 text-sm font-black text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
                    >
                      {busy === b.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="flex gap-2">
      <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-slate-900 p-1" role="tablist" aria-label="Bookings">
        {(["open", "done", "calendar"] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            className={`rounded-lg py-2 text-sm font-bold transition ${view === v ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"}`}
          >
            {v === "open" ? `Open${openCount ? ` ${openCount}` : ""}` : v === "done" ? "Past" : "Calendar"}
          </button>
        ))}
      </div>
        <button
          type="button"
          onClick={() => setAdding(true)}
          aria-label="New booking"
          title="New booking"
          className="flex w-12 shrink-0 items-center justify-center rounded-xl bg-yellow-400 text-slate-950 shadow-lg shadow-yellow-400/10 transition hover:bg-yellow-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400"
        >
          <Plus className="h-6 w-6" strokeWidth={2.75} />
        </button>
      </div>
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      {toast && (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-400/10 px-3 py-2.5 text-sm font-semibold text-emerald-200 ring-1 ring-emerald-400/25" role="status">
          <Check className="h-4 w-4 shrink-0" /> {toast}
        </p>
      )}
      {adding && (
        <NewBookingSheet
          packages={packages}
          timeWindows={timeWindows}
          paysOnline={paysOnline}
          use={use}
          onClose={() => setAdding(false)}
          onBooked={(nb, payLink) => {
            setAdding(false);
            setBookings((all) => [nb, ...all]);
            setView("open");
            setToast(`Booked ${nb.customer_name}. We emailed them a link to sign${payLink ? " and pay" : ""}.`);
            refreshUse();
          }}
        />
      )}

      {view === "calendar" ? (
        <ScheduleCard bookings={bookings} editable={false} onEdit={onSchedule} />
      ) : shown.length === 0 ? (
        <div className={`${card} text-center text-sm text-slate-400`}>
          {view === "open"
            ? live
              ? "No open bookings yet. Share your booking site link to get your first one."
              : "No bookings yet. Go live, then share your booking site link."
            : "Nothing here yet."}
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((b) => (
            <BookingCard
              key={b.id}
              b={b}
              slug={slug}
              busy={busy === b.id}
              scanning={scan.addonActive}
              loaded={scan.counts[b.id] ?? 0}
              onMove={(next, opts) => move(b, next, opts)}
              onLoad={() => setLoading(b)}
              onCheckIn={() => setCheckingIn(b)}
            />
          ))}
        </ul>
      )}
      {checkingIn && (
        <DispatchScanner
          mode="in"
          bookingId={checkingIn.id}
          customer={checkingIn.customer_name}
          onClose={() => {
            setCheckingIn(null);
            // Totes came off the order: refresh the loaded counts
            getOrderScanCounts().then(setScan).catch(() => {});
          }}
          onProgress={() => {}}
        />
      )}
      {loading && (
        <DispatchScanner
          bookingId={loading.id}
          customer={loading.customer_name}
          onClose={() => setLoading(null)}
          onProgress={(n) => setScan((x) => ({ ...x, counts: { ...x.counts, [loading.id]: n } }))}
        />
      )}
    </div>
  );
}

// ── Business profile ─────────────────────────────────────────────────────

function BusinessPanel({ biz, setBiz }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void }) {
  const [f, setF] = useState({
    name: biz.name,
    slug: biz.slug,
    tagline: biz.tagline ?? "",
    logoUrl: biz.logo_url ?? "",
    brandColor: biz.brand_color,
    contactEmail: biz.contact_email ?? "",
    contactPhone: biz.contact_phone ?? "",
    city: biz.city ?? "",
    state: biz.state ?? "",
    minNoticeDays: biz.min_notice_days,
    websiteUrl: biz.website_url ?? "",
    rentalToteStock: biz.rental_tote_stock === null || biz.rental_tote_stock === undefined ? "" : String(biz.rental_tote_stock),
    rentalDollyStock: biz.rental_dolly_stock === null || biz.rental_dolly_stock === undefined ? "" : String(biz.rental_dolly_stock),
  });
  const isCity = biz.plan === "network";
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const upload = async (file: File) => {
    setUploading(true);
    setMsg(null);
    const fd = new FormData();
    fd.append("file", file);
    const res = await uploadToteBusinessLogo(fd).catch(() => ({ ok: false as const, error: "Upload failed." }));
    setUploading(false);
    if (!res.ok) setMsg({ ok: false, text: res.error });
    else {
      setF((x) => ({ ...x, logoUrl: res.url }));
      setBiz({ ...biz, logo_url: res.url });
      setMsg({ ok: true, text: "Logo uploaded." });
    }
  };
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await updateToteBusiness({ ...f, minNoticeDays: Number(f.minNoticeDays), rentalToteStock: f.rentalToteStock === "" ? null : Number(f.rentalToteStock), rentalDollyStock: f.rentalDollyStock === "" ? null : Number(f.rentalDollyStock) }).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) {
      setMsg({ ok: false, text: res.error });
      return;
    }
    setBiz(res.business);
    setMsg({ ok: true, text: "Saved." });
  };

  const label = "mb-1 block text-xs font-bold uppercase tracking-wider text-slate-400";
  return (
    <form onSubmit={save} className={`${card} space-y-4`}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className={label}>{isCity ? "Business name (invoices only)" : "Business name"}</span>
          <input className={input} value={f.name} onChange={set("name")} required disabled={!!biz.network_id} />
        </label>
        <label>
          <span className={label}>Subdomain</span>
          <div className="flex items-center rounded-lg border border-slate-700 bg-slate-900 focus-within:border-yellow-400">
            <input
              className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm text-white outline-none"
              value={f.slug}
              onChange={(e) => setF((x) => ({ ...x, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") }))}
              required
            />
            <span className="pr-3 text-xs text-slate-500">.{TOTE_BUSINESS_ROOT_DOMAIN}</span>
          </div>
        </label>
        <label className="sm:col-span-2">
          <span className={label}>Tagline</span>
          <input className={input} value={f.tagline} onChange={set("tagline")} placeholder="Sturdy moving totes, delivered and picked up across Dallas." maxLength={140} />
        </label>
        {biz.network_id ? (
          <p className="rounded-xl bg-slate-950/60 p-3 text-sm text-slate-300 sm:col-span-2">
            Your site is branded <strong className="text-yellow-400">{biz.name}</strong>. Your network sets its name, logo, colors and website.
          </p>
        ) : isCity ? (
          <p className="rounded-xl bg-slate-950/60 p-3 text-sm text-slate-300 sm:col-span-2">
            Your site is branded <strong className="text-yellow-400">{displayName({ ...biz, city: f.city || biz.city })}</strong> with the Storage Network logo and
            colors. Customers see the city name, not a business name.
          </p>
        ) : (
          <>
            <div>
              <span className={label}>Logo</span>
              <div className="flex items-center gap-3">
                {f.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.logoUrl} alt="Your logo" className="h-12 w-12 rounded-lg bg-white object-contain" />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-dashed border-slate-600 text-xs text-slate-500">None</div>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) upload(file);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700 disabled:opacity-60"
                >
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  {f.logoUrl ? "Replace" : "Upload"}
                </button>
                {f.logoUrl && (
                  <button type="button" onClick={() => setF((x) => ({ ...x, logoUrl: "" }))} className="text-sm text-slate-500 hover:text-red-400">
                    Remove
                  </button>
                )}
              </div>
            </div>
            <label>
              <span className={label}>Brand color</span>
              <div className="flex items-center gap-2">
                <input type="color" value={f.brandColor} onChange={set("brandColor")} className="h-10 w-14 cursor-pointer rounded border border-slate-700 bg-slate-900" aria-label="Brand color" />
                <input className={input} value={f.brandColor} onChange={set("brandColor")} aria-label="Brand color hex" />
              </div>
            </label>
            <label className="sm:col-span-2">
              <span className={label}>Your website (linked from your booking site)</span>
              <input className={input} value={f.websiteUrl} onChange={set("websiteUrl")} placeholder="https://yourbusiness.com" />
            </label>
          </>
        )}
        <label>
          <span className={label}>Contact email (gets booking requests)</span>
          <input className={input} type="email" value={f.contactEmail} onChange={set("contactEmail")} />
        </label>
        <label>
          <span className={label}>Phone</span>
          <input className={input} type="tel" value={f.contactPhone} onChange={set("contactPhone")} />
        </label>
        <label>
          <span className={label}>City</span>
          <input className={input} value={f.city} onChange={set("city")} />
        </label>
        <label>
          <span className={label}>State</span>
          <input className={input} value={f.state} onChange={set("state")} />
        </label>
        <label>
          <span className={label}>Notice needed before drop-off (days)</span>
          <input className={input} inputMode="numeric" value={f.minNoticeDays} onChange={(e) => setF((x) => ({ ...x, minNoticeDays: Number(e.target.value.replace(/\D/g, "")) || 0 }))} />
        </label>
        <label>
          <span className={label}>Totes you own for rent</span>
          <input
            className={input}
            inputMode="numeric"
            placeholder="Not tracked"
            value={f.rentalToteStock}
            onChange={(e) => setF((x) => ({ ...x, rentalToteStock: e.target.value.replace(/\D/g, "").slice(0, 6) }))}
          />
          <span className="mt-1 block text-xs text-slate-400">Stops overbooking: when a booking needs more totes than you have free, it waits for your OK. Leave blank to not limit.</span>
        </label>
        <label>
          <span className={label}>Dollies you own for rent</span>
          <input
            className={input}
            inputMode="numeric"
            placeholder="Not tracked"
            value={f.rentalDollyStock}
            onChange={(e) => setF((x) => ({ ...x, rentalDollyStock: e.target.value.replace(/\D/g, "").slice(0, 6) }))}
          />
          <span className="mt-1 block text-xs text-slate-400">Works like your totes. Set how many come with each package, and with extras, under Pricing.</span>
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className="flex items-center gap-2 rounded-lg bg-yellow-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
        </button>
        {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
      </div>
    </form>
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
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">How you pay</p>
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

// ── Service area ─────────────────────────────────────────────────────────

function coverageLabel(r: number): string {
  return r <= 15 ? "local neighborhood coverage" : r <= 30 ? "city-wide coverage" : r <= 50 ? "metro area coverage" : r <= 75 ? "regional coverage" : "multi-city coverage";
}

function ServiceAreaCard({
  biz,
  setBiz,
  builderArea,
  onSaved,
}: {
  biz: ToteBusiness;
  setBiz: (b: ToteBusiness) => void;
  builderArea: { homeZip: string; radius: number } | null;
  onSaved: () => void;
}) {
  // Not set yet and the owner is a builder: start from their installer area.
  const prefill = !biz.home_zip && builderArea;
  const [zip, setZip] = useState(biz.home_zip ?? builderArea?.homeZip ?? "");
  const [radius, setRadius] = useState(biz.home_zip ? biz.service_radius_miles : (builderArea?.radius ?? 25));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(
    prefill ? { ok: true, text: "Filled in from your builder service area. Save to use it here." } : null,
  );
  const dirty = zip !== (biz.home_zip ?? "") || radius !== biz.service_radius_miles;
  const pct = ((radius - 5) / 80) * 100;

  const save = async () => {
    setBusy(true);
    setMsg(null);
    const res = await setToteBusinessServiceArea({ homeZip: zip, radius }).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) setMsg({ ok: false, text: res.error });
    else {
      setBiz(res.business);
      onSaved();
      setMsg({ ok: true, text: res.note ?? `Saved. Covering ${res.business.service_zips.length.toLocaleString()} ZIP codes.` });
    }
  };

  return (
    <section className={card}>
      <div className="mb-4 flex items-center gap-2">
        <Target className="h-4 w-4 text-yellow-400" />
        <h2 className="text-sm font-bold uppercase tracking-wider text-white">Service area</h2>
        {biz.home_zip && (
          <span className="ml-auto rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold text-slate-400">
            {biz.service_radius_miles} mi from {biz.home_zip} · {biz.service_zips.length.toLocaleString()} ZIPs
          </span>
        )}
      </div>
      <label className="mb-5 flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-800/50 p-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-yellow-400/10">
          <MapPin className="h-5 w-5 text-yellow-400" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-slate-400">Home base ZIP</span>
          <input
            inputMode="numeric"
            maxLength={5}
            value={zip}
            onChange={(e) => setZip(e.target.value.replace(/\D/g, ""))}
            placeholder="75201"
            aria-label="Home base ZIP"
            className="w-full bg-transparent text-lg font-bold text-white outline-none placeholder:text-slate-600"
          />
        </span>
        {builderArea && (zip !== builderArea.homeZip || radius !== builderArea.radius) && (
          <button
            type="button"
            onClick={() => {
              setZip(builderArea.homeZip);
              setRadius(builderArea.radius);
            }}
            className="shrink-0 text-xs font-semibold text-yellow-400 underline"
          >
            Use my builder area
          </button>
        )}
      </label>
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Delivery radius</span>
        <span className="rounded-full bg-yellow-400/10 px-3 py-1 text-sm font-bold text-yellow-400">{radius} miles</span>
      </div>
      <div className="relative">
        <div className="h-3 rounded-full bg-slate-700">
          <div className="h-full rounded-full bg-gradient-to-r from-yellow-500 to-yellow-400" style={{ width: `${pct}%` }} />
        </div>
        <input
          type="range"
          min={5}
          max={85}
          step={5}
          value={radius}
          onChange={(e) => setRadius(Number(e.target.value))}
          aria-label="Delivery radius in miles"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
        <div
          className="pointer-events-none absolute top-1/2 h-6 w-6 -translate-y-1/2 rounded-full border-4 border-yellow-400 bg-slate-900 shadow-lg"
          style={{ left: `calc(${pct}% - 12px)` }}
        />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {[10, 25, 50, 75, 85].map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setRadius(p)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${radius === p ? "bg-yellow-400 text-slate-950" : "bg-slate-800 text-slate-400 hover:text-white"}`}
          >
            {p} mi
          </button>
        ))}
      </div>
      <p className="mt-4 rounded-lg border border-slate-700 bg-slate-800/30 p-3 text-xs text-slate-400">
        <span className="font-semibold text-white">{radius} miles</span> ≈ {coverageLabel(radius)}. Customers outside it are told you don&apos;t deliver
        there yet{biz.realtor_gifts_opt_in ? ", and realtor gift jobs are matched inside it" : ""}.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={busy || zip.length !== 5 || (!dirty && !prefill)}
          className="flex items-center gap-2 rounded-lg bg-yellow-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-50"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save service area
        </button>
        {msg && (
          <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`} role={msg.ok ? "status" : "alert"}>
            {msg.text}
          </p>
        )}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Each ZIP code belongs to one Storage Network rental business: whoever covered it first. If part of your radius is already served, you get the rest.
      </p>
      {biz.home_zip && <DistanceFeesEditor biz={biz} setBiz={setBiz} />}
    </section>
  );
}

/** Delivery charges by distance: "More than 30 miles: $30". */
function DistanceFeesEditor({ biz, setBiz }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void }) {
  type Row = { miles: string; price: string };
  const fromBiz = (): Row[] => (biz.distance_fees ?? []).map((f) => ({ miles: String(f.over_miles), price: String(f.price_cents / 100) }));
  const [rows, setRows] = useState<Row[]>(fromBiz);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const saved = JSON.stringify(fromBiz());
  const dirty = JSON.stringify(rows) !== saved;
  const radius = biz.service_radius_miles;
  const setRow = (i: number, k: keyof Row, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const add = () => {
    const last = rows.length ? Number(rows[rows.length - 1].miles) || 0 : 0;
    const miles = Math.min(radius - 5, last ? last + 10 : Math.max(5, Math.round((radius * 0.6) / 5) * 5));
    setRows((r) => [...r, { miles: String(Math.max(1, miles)), price: "" }]);
  };
  const save = async () => {
    setBusy(true);
    setMsg(null);
    const fees = rows.map((r) => ({ over_miles: Number(r.miles), price_cents: Math.round(Number(r.price) * 100) }));
    const res = await setToteDistanceFees(fees).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    setBiz(res.business);
    setRows((res.business.distance_fees ?? []).map((f) => ({ miles: String(f.over_miles), price: String(f.price_cents / 100) })));
    setMsg({ ok: true, text: res.business.distance_fees.length ? "Saved. Checkout asks for the delivery ZIP and adds the charge." : "Saved. Delivery is free everywhere you go." });
  };
  return (
    <div className="mt-6 border-t border-slate-800 pt-5">
      <h3 className="text-sm font-bold text-white">Charges for farther deliveries</h3>
      <p className="mt-1 text-xs text-slate-400">
        Delivery is free up to the first distance. Past it, the charge is added at checkout from the customer&apos;s ZIP code. Miles are from {biz.home_zip}.
      </p>
      {rows.length > 0 && (
        <ul className="mt-3 space-y-2">
          {rows.map((r, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
              <span>More than</span>
              <input
                inputMode="numeric"
                value={r.miles}
                onChange={(e) => setRow(i, "miles", e.target.value.replace(/\D/g, "").slice(0, 2))}
                aria-label={`Charge ${i + 1}: more than how many miles`}
                className="w-14 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1.5 text-center font-bold text-white"
              />
              <span>miles:</span>
              <span className="flex items-center rounded-lg border border-slate-700 bg-slate-800 px-2">
                <span className="text-slate-500">$</span>
                <input
                  inputMode="decimal"
                  value={r.price}
                  onChange={(e) => setRow(i, "price", e.target.value.replace(/[^\d.]/g, "").slice(0, 6))}
                  aria-label={`Charge ${i + 1}: price`}
                  placeholder="30"
                  className="w-16 bg-transparent py-1.5 pl-1 font-bold text-white outline-none"
                />
              </span>
              <button type="button" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="text-xs font-semibold text-slate-500 underline hover:text-white">
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {rows.length < 5 && radius > 5 && (
          <button type="button" onClick={add} className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:text-white">
            Add a charge
          </button>
        )}
        {(dirty || msg) && (
          <button
            type="button"
            onClick={save}
            disabled={busy || !dirty}
            className="flex items-center gap-2 rounded-lg bg-yellow-400 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-50"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save charges
          </button>
        )}
        {msg && (
          <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`} role={msg.ok ? "status" : "alert"}>
            {msg.text}
          </p>
        )}
      </div>
    </div>
  );
}

// ── Getting paid ─────────────────────────────────────────────────────────

function PaymentsCard({ biz, setBiz }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void }) {
  const [status, setStatus] = useState<{ connected: boolean; chargesEnabled: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getToteBusinessPaymentStatus()
      .then(setStatus)
      .catch(() => setStatus({ connected: false, chargesEnabled: false }));
  }, []);

  const connect = async () => {
    setBusy(true);
    setError("");
    const res = await connectToteBusinessStripe().catch(() => ({ ok: false as const, error: "Something went wrong." }));
    if (!res.ok) {
      setBusy(false);
      setError(res.error);
      return;
    }
    window.location.href = res.url;
  };
  const toggle = async () => {
    setBusy(true);
    setError("");
    const res = await setToteBusinessPayments(!biz.payments_enabled).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) setError(res.error);
    else setBiz(res.business);
  };

  return (
    <section className={card}>
      <div className="mb-2 flex items-center gap-2">
        <CreditCard className="h-4 w-4 text-yellow-400" />
        <h2 className="text-sm font-bold uppercase tracking-wider text-white">Take payment online</h2>
        {biz.payments_enabled && <span className="ml-auto rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">On</span>}
      </div>
      <p className="text-sm text-slate-400">
        {biz.paydown_percent
          ? `Customers pay by card when they book, straight into your own Stripe account. ${biz.paydown_percent}% of each payment goes toward your plan until it's covered (Stripe's standard card fee applies). Cancelling a paid booking refunds the customer, and that share with it.`
          : "Customers pay by card when they book, straight into your own Stripe account. Storage Network takes no cut (Stripe's standard card fee applies). Cancelling a paid booking refunds the customer."}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {!status ? (
          <Loader2 className="h-4 w-4 animate-spin text-slate-500" />
        ) : !status.chargesEnabled ? (
          <button type="button" onClick={connect} disabled={busy} className="flex items-center gap-2 rounded-lg bg-yellow-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {status.connected ? "Finish Stripe setup" : "Connect Stripe"}
          </button>
        ) : (
          <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
            <button
              type="button"
              role="switch"
              aria-checked={biz.payments_enabled}
              onClick={toggle}
              disabled={busy}
              className={`relative h-7 w-12 rounded-full transition disabled:opacity-60 ${biz.payments_enabled ? "bg-emerald-500" : "bg-slate-700"}`}
            >
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${biz.payments_enabled ? "left-6" : "left-1"}`} />
            </button>
            {biz.payments_enabled ? "Customers pay when they book" : "Customers request; you collect payment yourself"}
          </label>
        )}
        {status?.connected && status.chargesEnabled && <span className="text-xs text-emerald-300">Stripe connected</span>}
      </div>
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
