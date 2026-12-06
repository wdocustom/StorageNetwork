"use client";

import { mapsUrl } from "@/lib/tote-booking-links";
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
  FileSignature,
  Gift,
  Handshake,
  Loader2,
  LogOut,
  Mail,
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
  Truck,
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
import ExtrasCard from "./ExtrasCard";
import BlueprintPanel from "./BlueprintPanel";
import LaunchCallCard from "./LaunchCallCard";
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
import { getOrderScanCounts } from "@/app/actions/tote-manager";
import type { CityPageLink } from "@/lib/server/tote-rental-cities";
import {
  openToteBusinessBillingPortal,
  setBookingStatus,
  setToteBusinessLive,
  setToteBusinessServiceArea,
  connectToteBusinessStripe,
  getMyCityPages,
  getToteBusinessPaymentStatus,
  setToteBusinessPayments,
  setToteBusinessGiftSettings,
  setToteBusinessPlan,
  setToteBusinessBilling,
  switchToPerBooking,
  startToteBusinessSubscription,
  updateToteBusiness,
  uploadToteBusinessLogo,
  type ToteBusiness,
  type ToteBusinessBooking,
  type ToteBusinessPackage,
} from "@/app/actions/tote-business";
import {
  NETWORK_BRAND,
  NEXT_BOOKING_STATUSES,
  TOTE_BUSINESS_PLANS,
  planPriceCents,
  INSTALLER_TOTE_PRICE_CENTS,
  TOTE_BUSINESS_ROOT_DOMAIN,
  displayName,
  formatCents,
  subscriptionAllowsLive,
  billingAllowsLive,
  PER_BOOKING_FEE_PERCENT,
  INTRO_OFFER,
  feePercent,
  inIntro,
  introCents,
  nextBillingChange,
  type ToteBilling,
  type BookingStatus,
  type ToteBusinessPlan,
} from "@/lib/tote-business";
import { listInstallerToteJobs, markGiftDelivered, markGiftReturned, type InstallerToteJob } from "@/app/actions/realtor-gift-fulfillment";
import { INSTALLER_FEE_BASE_CENTS, INSTALLER_FEE_PER_TOTE_CENTS } from "@/lib/realtor-fulfillment-payout";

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

const STATUS_STYLE: Record<BookingStatus, string> = {
  requested: "bg-yellow-400/15 text-yellow-300",
  confirmed: "bg-sky-400/15 text-sky-300",
  delivered: "bg-emerald-400/15 text-emerald-300",
  returned: "bg-slate-700/60 text-slate-300",
  cancelled: "bg-red-400/10 text-red-300",
};
const ACTION_LABEL: Record<BookingStatus, string> = {
  requested: "Requested",
  confirmed: "Confirm",
  delivered: "Mark delivered",
  returned: "Mark picked up",
  cancelled: "Cancel",
};

export default function RentalsDashboard({
  initialBusiness,
  initialPackages,
  initialBookings,
  links,
  previewKey,
  builderArea,
  initialCityPages,
  installer = false,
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
}) {
  const [biz, setBiz] = useState(initialBusiness);
  const [cityPages, setCityPages] = useState(initialCityPages);
  const [packages, setPackages] = useState(initialPackages);
  const [bookings, setBookings] = useState(initialBookings);
  const [area, setArea] = useState<Area | null>(null);
  const [date, setDate] = useState("");
  // Each tile opens its own screen; the address bar and Back button follow.
  useEffect(() => {
    setArea(readArea());
    setDate(headerDate(new Date()));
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
  useEffect(() => {
    if (!tourSeen() && !readArea()) setTouring(true);
  }, []);
  const startTour = () => {
    if (area) go(null);
    setTouring(true);
  };

  const pending = bookings.filter((b) => b.status === "requested").length;
  const live = biz.status === "live";
  const subdomainUrl = `https://${biz.slug}.${TOTE_BUSINESS_ROOT_DOMAIN}`;
  const pathUrl = links.path.replace(/\/t\/[^/]+$/, `/t/${biz.slug}`);
  // With the owner's preview key, so it opens whether or not the site is public yet
  const viewUrl = `${pathUrl}?preview=${previewKey}`;
  const lid = biz.plan === "network" ? NETWORK_BRAND.color : biz.brand_color;

  const toggleLive = async () => {
    setLiveBusy(true);
    setLiveError("");
    const res = await setToteBusinessLive(!live).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setLiveBusy(false);
    if (!res.ok) setLiveError(res.error);
    else setBiz((b) => ({ ...b, status: res.status }));
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(subdomainUrl);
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
    {
      done: paidUp,
      label: biz.billing === "per_booking" && !subscriptionAllowsLive(biz.subscription_status) ? "Card payments on" : "Monthly plan active",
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
        {copied ? "Copied" : "Copy"}
      </button>
      <a href={viewUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700">
        <ExternalLink className="h-4 w-4" /> {live ? "View" : "Preview"}
      </a>
      <button type="button" onClick={() => setQrOpen(true)} className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700">
        <QrCode className="h-4 w-4" /> QR code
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
          {biz.plan === "own_brand" ? (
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
                  <span className="truncate font-mono text-sm">{subdomainUrl.replace("https://", "")}</span>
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
                      <p className="break-all font-mono text-sm">{subdomainUrl.replace("https://", "")}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">{siteActions}</div>
                  <p className="mt-4 text-sm font-bold">
                    Finish setup <span className="font-normal text-slate-400">{checklist.filter((c) => c.done).length} of {checklist.length}</span>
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
                    <BillingCard biz={biz} setBiz={setBiz} onOpenPayments={() => go("settings", "payments")} />
                  </div>
                )}
              </>
            )}
            {liveError && <p className="text-sm text-red-400" role="alert">{liveError}</p>}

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
                <BookingsPanel bookings={bookings} setBookings={setBookings} live={live} slug={biz.slug} onSchedule={() => go("settings", "schedule")} />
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
                      ["profile", "Profile"],
                      ["notifications", "Notifications"],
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
                  <BillingCard biz={biz} setBiz={setBiz} onOpenPayments={() => document.getElementById("payments")?.scrollIntoView({ behavior: "smooth" })} />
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
                <SettingsSection id="profile" title="Profile">
                  <BusinessPanel biz={biz} setBiz={setBiz} />
                </SettingsSection>
                <SettingsSection id="notifications" title="Notifications">
                  <NotificationsCard />
                </SettingsSection>
              </div>
            )}
          </div>
        )}

        {qrOpen && (
          <QrLightbox value={subdomainUrl} title="Your booking site QR code" filename={`${biz.slug}-booking-qr`} onClose={() => setQrOpen(false)}>
            <p className="mt-3 text-center text-sm text-slate-600">Put it on your vehicle, flyers and business cards. It opens your booking site.</p>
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
  onSchedule,
}: {
  bookings: ToteBusinessBooking[];
  setBookings: React.Dispatch<React.SetStateAction<ToteBusinessBooking[]>>;
  live: boolean;
  slug: string;
  /** Open Settings > Schedule */
  onSchedule: () => void;
}) {
  const [view, setView] = useState<"open" | "done" | "calendar">("open");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  // Tote manager on: each order's totes are scanned out before delivery.
  const [scan, setScan] = useState<{ addonActive: boolean; counts: Record<string, number> }>({ addonActive: false, counts: {} });
  const [loading, setLoading] = useState<ToteBusinessBooking | null>(null);
  useEffect(() => {
    getOrderScanCounts().then(setScan).catch(() => {});
  }, []);

  const t = today();
  const week = inDays(7);
  const stats = useMemo(() => {
    const active = bookings.filter((b) => b.status !== "cancelled");
    return {
      requests: bookings.filter((b) => b.status === "requested").length,
      dropoffs: active.filter((b) => (b.status === "confirmed" || b.status === "requested") && !!b.delivery_date && b.delivery_date >= t && b.delivery_date <= week).length,
      pickups: active.filter((b) => b.status === "delivered" && !!b.pickup_date && b.pickup_date <= week).length,
      booked: active.filter((b) => b.status !== "requested").reduce((s, b) => s + b.price_cents, 0),
    };
  }, [bookings, t, week]);

  const shown = bookings
    .filter((b) => (view === "open" ? ["requested", "confirmed", "delivered"].includes(b.status) : ["returned", "cancelled"].includes(b.status)))
    .sort((a, b) => {
      // Open: next action date first (pickup date once delivered); still
      // waiting on move details, first of all.
      const key = (x: ToteBusinessBooking) => (x.status === "delivered" ? x.pickup_date : x.delivery_date) ?? "";
      const past = (x: ToteBusinessBooking) => x.delivery_date ?? x.created_at.slice(0, 10);
      return view === "open" ? key(a).localeCompare(key(b)) : past(b).localeCompare(past(a));
    });

  const move = async (b: ToteBusinessBooking, next: BookingStatus) => {
    if (
      next === "cancelled" &&
      !window.confirm(
        b.payment_status === "paid"
          ? `Cancel ${b.customer_name}'s booking? They're refunded ${formatCents(b.price_cents)} in full from your Stripe balance, and we'll email them.`
          : `Cancel ${b.customer_name}'s booking? We'll email them.`,
      )
    )
      return;
    setBusy(b.id);
    setError("");
    const res = await setBookingStatus(b.id, next).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(null);
    if (!res.ok) setError(res.error);
    else
      setBookings((all) =>
        all.map((x) => (x.id === b.id ? { ...x, status: res.status, payment_status: res.status === "cancelled" && x.payment_status === "paid" ? "refunded" : x.payment_status } : x)),
      );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["New requests", String(stats.requests)],
          ["Drop-offs next 7 days", String(stats.dropoffs)],
          ["Pickups next 7 days", String(stats.pickups)],
          ["Booked (confirmed)", formatCents(stats.booked)],
        ].map(([k, v]) => (
          <div key={k} className={card}>
            <p className="text-2xl font-black">{v}</p>
            <p className="text-xs text-slate-400">{k}</p>
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        {(["open", "done", "calendar"] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={`rounded-full px-4 py-1.5 text-sm font-bold ${view === v ? "bg-white text-slate-950" : "bg-slate-900 text-slate-400"}`}
          >
            {v === "open" ? "Open" : v === "done" ? "Past" : "Calendar"}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}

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
            <li key={b.id} className={card}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-extrabold">{b.customer_name}</p>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_STYLE[b.status]}`}>{b.status}</span>
                    {b.payment_status === "paid" && <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-xs font-bold text-emerald-300">paid</span>}
                    {b.payment_status === "refunded" && <span className="rounded-full bg-slate-700/60 px-2 py-0.5 text-xs font-bold text-slate-300">refunded</span>}
                    {b.pickup_requested_at && (b.status === "confirmed" || b.status === "delivered") && (
                      <span className="rounded-full bg-yellow-400 px-2 py-0.5 text-xs font-black text-slate-950">ready for pickup</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm text-slate-300">
                    {b.package_name} · {b.tote_count} totes · {b.duration_days} days · {formatCents(b.price_cents)}
                    {b.extras?.length > 0 && <span className="text-slate-400"> · with {b.extras.map((x) => `${x.name}${x.qty > 1 ? ` × ${x.qty}` : ""}`).join(", ")}</span>}
                    {b.discount_cents > 0 && <span className="text-slate-400"> · {b.discount_code} −{formatCents(b.discount_cents)}</span>}
                    {b.platform_fee_cents > 0 && b.payment_status === "paid" && (
                      <span className="text-slate-500"> · {formatCents(b.price_cents - b.platform_fee_cents)} after our {formatCents(b.platform_fee_cents)} fee</span>
                    )}
                  </p>
                  {!b.delivery_date ? (
                    <p className="mt-2 rounded-lg bg-amber-400/10 px-3 py-2 text-sm text-amber-200 ring-1 ring-amber-400/30">
                      <strong>Waiting on move details.</strong> We emailed {b.customer_name.split(" ")[0]} a link to add their dates, addresses and phone. You&apos;ll get an
                      email when they do.
                    </p>
                  ) : (
                  <>
                  <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <Truck className="h-4 w-4 text-slate-500" /> Drop-off&nbsp;<strong>{nice(b.delivery_date)}</strong>
                      {b.delivery_window && <span className="text-slate-400">&nbsp;{b.delivery_window}</span>}
                    </span>
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <Truck className="h-4 w-4 -scale-x-100 text-slate-500" /> Pickup&nbsp;<strong>{b.pickup_date ? nice(b.pickup_date) : "–"}</strong>
                      {b.pickup_window && <span className="text-slate-400">&nbsp;{b.pickup_window}</span>}
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-slate-400">
                    {b.pickup_address ? "Drop-off: " : ""}
                    <a href={mapsUrl(b.delivery_address ?? "", b.delivery_zip)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-slate-300 underline decoration-slate-600 underline-offset-4 hover:text-yellow-400">
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      {b.delivery_address}, {b.delivery_zip}
                    </a>
                  </p>
                  {b.pickup_address && (
                    <p className="text-sm text-slate-400">
                      Pickup:{" "}
                      <a href={mapsUrl(b.pickup_address, b.pickup_zip)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-slate-300 underline decoration-slate-600 underline-offset-4 hover:text-yellow-400">
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        {b.pickup_address}, {b.pickup_zip}
                      </a>
                    </p>
                  )}
                  </>
                  )}
                  {b.notes && <p className="mt-1 text-sm italic text-slate-400">&ldquo;{b.notes}&rdquo;</p>}
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    <a href={`mailto:${b.customer_email}`} className="flex items-center gap-1 text-yellow-400 hover:underline">
                      <Mail className="h-4 w-4" /> {b.customer_email}
                    </a>
                    {b.customer_phone && (
                      <a href={`tel:${b.customer_phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-1 text-yellow-400 hover:underline">
                        <Phone className="h-4 w-4" /> {b.customer_phone}
                      </a>
                    )}
                    {b.agreement_signed_at && (
                      <a
                        href={`https://${slug}.${TOTE_BUSINESS_ROOT_DOMAIN}/booking/${b.access_token}/agreement`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 text-slate-300 hover:underline"
                      >
                        <FileSignature className="h-4 w-4" /> Agreement signed
                      </a>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {scan.addonActive && (b.status === "requested" || b.status === "confirmed") && (
                    <button
                      type="button"
                      onClick={() => setLoading(b)}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold ${
                        (scan.counts[b.id] ?? 0) >= b.tote_count
                          ? "bg-emerald-400/15 text-emerald-300"
                          : "bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/40"
                      }`}
                    >
                      <QrCode className="h-4 w-4" />
                      {(scan.counts[b.id] ?? 0) >= b.tote_count ? `Totes ${b.tote_count}/${b.tote_count}` : `Incomplete · ${scan.counts[b.id] ?? 0}/${b.tote_count} totes`}
                    </button>
                  )}
                  {/* No confirming until the customer's move details are in */}
                  {NEXT_BOOKING_STATUSES[b.status].filter((next) => b.delivery_date || next === "cancelled").map((next) => (
                    <button
                      key={next}
                      type="button"
                      disabled={busy === b.id}
                      onClick={() => move(b, next)}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold disabled:opacity-60 ${
                        next === "cancelled" ? "bg-slate-800 text-slate-300 hover:text-red-300" : "bg-yellow-400 text-slate-950 hover:bg-yellow-300"
                      }`}
                    >
                      {busy === b.id && next !== "cancelled" && <Loader2 className="h-4 w-4 animate-spin" />}
                      {ACTION_LABEL[next]}
                    </button>
                  ))}
                </div>
              </div>
            </li>
          ))}
        </ul>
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
    const res = await updateToteBusiness({ ...f, minNoticeDays: Number(f.minNoticeDays) }).catch(() => ({ ok: false as const, error: "Something went wrong." }));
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
          <input className={input} value={f.name} onChange={set("name")} required />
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
        {isCity ? (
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

function BillingCard({ biz, setBiz, onOpenPayments }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void; onOpenPayments: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [returned, setReturned] = useState<"success" | "cancelled" | null>(null);
  const plan = TOTE_BUSINESS_PLANS[biz.plan];
  const priceCents = planPriceCents(biz);
  const planName = biz.installer_rate ? "Installer rate" : plan.name;
  const subscribed = subscriptionAllowsLive(biz.subscription_status);
  const canSwitch = biz.subscription_status === "none" || biz.subscription_status === "canceled";
  const perBooking = biz.billing === "per_booking" && !subscribed;
  // Switched to per booking; the paid month is running out
  const switching = biz.billing === "per_booking" && subscribed;
  const intro = inIntro(biz.intro_ends_at);
  const next = nextBillingChange(biz.billing_changed_at);
  const nextLabel = next?.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  // Bookings a month where the monthly plan starts costing less than 10%
  const breakEven = Math.round((priceCents * 100) / PER_BOOKING_FEE_PERCENT);
  const monthly = intro ? (
    <>
      <s className="font-semibold opacity-60">{formatCents(priceCents)}</s> {formatCents(introCents(priceCents))}/month
    </>
  ) : (
    `${formatCents(priceCents)}/month`
  );
  const percent = intro ? (
    <>
      <s className="font-semibold opacity-60">{PER_BOOKING_FEE_PERCENT}%</s> {feePercent(true)}% per booking
    </>
  ) : (
    `${PER_BOOKING_FEE_PERCENT}% per booking`
  );
  const toPerBooking = async () => {
    if (!window.confirm("Switch to per booking? Your plan runs to the end of the month you've paid for, then our cut comes out of each booking. You can switch again in 3 months.")) return;
    setBusy("switch");
    setError("");
    const res = await switchToPerBooking().catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(null);
    if (!res.ok) setError(res.error);
    else setBiz(res.business);
  };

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
  const choose = async (b: ToteBilling) => {
    if (b === biz.billing) return;
    setBusy(b);
    setError("");
    const res = await setToteBusinessBilling(b).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(null);
    if (!res.ok) setError(res.error);
    else setBiz(res.business);
  };

  const allOptions: { id: ToteBilling; title: string; price: React.ReactNode; body: string }[] = [
    { id: "monthly", title: "Monthly", price: monthly, body: "Keep every dollar of every booking." },
    {
      id: "per_booking",
      title: "Per booking",
      price: percent,
      body: "No monthly fee. It comes out of the customer's card payment, so customers pay by card.",
    },
  ];
  // The installer rate is monthly only: it's what keeps realtor gift jobs coming.
  const options = biz.installer_rate ? allOptions.filter((o) => o.id === "monthly") : allOptions;

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center gap-3">
        <CreditCard className="h-5 w-5 shrink-0 text-yellow-400" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">How you pay</p>
          <p className="font-bold">
            {planName} · {perBooking ? percent : monthly}
          </p>
          {intro && (
            <p className="text-sm font-semibold text-yellow-400">
              Intro offer: {INTRO_OFFER.percentOff}% off until {new Date(biz.intro_ends_at!).toLocaleDateString("en-US", { month: "long", day: "numeric" })}
            </p>
          )}
          {!perBooking && (
            <span className={`mt-1 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold ${subscribed ? "bg-emerald-400/15 text-emerald-300" : "bg-slate-800 text-slate-300"}`}>
              {SUB_LABEL[biz.subscription_status] ?? biz.subscription_status}
            </span>
          )}
        </div>
        {(subscribed || biz.subscription_status === "canceled") && (
          <button type="button" onClick={() => go("portal")} disabled={!!busy} className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700 disabled:opacity-60">
            {busy === "portal" && <Loader2 className="h-4 w-4 animate-spin" />} Manage billing
          </button>
        )}
      </div>

      {!subscribed && (
        <>
          <div className="mt-4 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="How you pay">
            {options.map((o) => {
              const on = biz.billing === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => choose(o.id)}
                  disabled={!!busy}
                  className={`rounded-xl border p-3 text-left transition-colors disabled:opacity-60 ${
                    on ? "border-yellow-400 bg-yellow-400/[0.06]" : "border-slate-700 hover:border-slate-500"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-yellow-400" : "border-slate-500"}`}>
                      {on && <span className="h-1.5 w-1.5 rounded-full bg-yellow-400" />}
                    </span>
                    <span className="font-bold">{o.title}</span>
                    {busy === o.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span className="ml-auto text-sm font-extrabold text-yellow-400">{o.price}</span>
                  </span>
                  <span className="mt-1 block pl-6 text-sm text-slate-400">{o.body}</span>
                </button>
              );
            })}
          </div>
          {!biz.installer_rate && (
            <p className="mt-2 text-xs text-slate-500">
              Monthly costs less once you take more than {formatCents(breakEven)} in bookings a month.
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {perBooking ? (
              biz.payments_enabled ? (
                <>
                  <span className="flex items-center gap-1.5 text-sm text-emerald-300">
                    <Check className="h-4 w-4" /> Card payments are on. You&apos;re set.
                  </span>
                  {biz.status === "live" &&
                    (next ? (
                      <span className="ml-auto text-sm text-slate-500">You can switch to monthly on {nextLabel}.</span>
                    ) : (
                      <button type="button" onClick={() => go("start")} disabled={!!busy} className="ml-auto flex items-center gap-1.5 text-sm font-semibold text-yellow-400 underline disabled:opacity-60">
                        {busy === "start" && <Loader2 className="h-4 w-4 animate-spin" />} Start monthly plan instead
                      </button>
                    ))}
                </>
              ) : (
                <button type="button" onClick={onOpenPayments} className="rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-yellow-300">
                  Turn on card payments
                </button>
              )
            ) : (
              <button type="button" onClick={() => go("start")} disabled={!!busy} className="flex items-center gap-1.5 rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
                {busy === "start" && <Loader2 className="h-4 w-4 animate-spin" />} Start monthly plan
              </button>
            )}
          </div>
        </>
      )}

      {subscribed && !biz.installer_rate && biz.installer_rate_from && (
        <p className="mt-3 text-sm text-emerald-300">
          Installer rate: your plan drops to {formatCents(INSTALLER_TOTE_PRICE_CENTS)}/month from your first bill after{" "}
          {new Date(biz.installer_rate_from).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}.
        </p>
      )}
      {subscribed && !biz.installer_rate && !biz.installer_rate_from && (
        <p className="mt-3 text-sm text-slate-400">
          {switching ? (
            "Switching to per booking: your plan runs to the end of the month you've paid for. No fee on bookings until then."
          ) : next ? (
            `You can switch to per booking on ${nextLabel}. Switches are once every 3 months.`
          ) : (
            <>
              Busy some months, quiet others?{" "}
              <button type="button" onClick={toPerBooking} disabled={!!busy} className="inline-flex items-center gap-1 font-semibold text-yellow-400 underline disabled:opacity-60">
                {busy === "switch" && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Switch to per booking
              </button>{" "}
              <span className="text-slate-500">(once every 3 months)</span>
            </>
          )}
        </p>
      )}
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
      setMsg({ ok: true, text: `Saved. Covering ${res.business.service_zips.length.toLocaleString()} ZIP codes.` });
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
    </section>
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
        {biz.billing === "per_booking" && !subscriptionAllowsLive(biz.subscription_status)
          ? `Customers pay by card when they book, straight into your own Stripe account. Storage Network's ${feePercent(inIntro(biz.intro_ends_at))}% comes out of each payment automatically (plus Stripe's standard card fee). Cancelling a paid booking refunds the customer, and our cut with it.`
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
          Realtors on Storage Network send clients tote rentals as closing gifts. Jobs in your service area are routed to you: drop the totes off, pick
          them up, and you&apos;re paid {formatCents(INSTALLER_FEE_BASE_CENTS)} + {formatCents(INSTALLER_FEE_PER_TOTE_CENTS)} per tote to your Stripe
          account when the rental is returned.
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
        {!subscribed && <p className="mt-3 text-sm text-amber-300">Gift jobs start once you can go live: a monthly plan, or card payments on with per-booking pricing.</p>}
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
