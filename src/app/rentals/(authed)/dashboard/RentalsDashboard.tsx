"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Boxes, CalendarDays, Camera, Check, Compass, Copy, CreditCard, ExternalLink, FileSignature, Gift, Loader2, Mail, MapPin, Package, Phone, Plus, Printer, QrCode, Star, Store, Target, Trash2, Trophy, Truck, Upload } from "lucide-react";
import QrLightbox from "@/components/qr/QrLightbox";
import TotesPanel from "./TotesPanel";
import ReviewsPanel from "./ReviewsPanel";
import AgreementCard from "./AgreementCard";
import StorefrontInfoCard from "./StorefrontInfoCard";
import ExtrasCard from "./ExtrasCard";
import BlueprintPanel from "./BlueprintPanel";
import { BLUEPRINT_FREE_UNTIL_LABEL, BLUEPRINT_PRICE_CENTS, blueprintFreeForBusinesses } from "@/lib/tote-blueprint";
import TimeWindowsCard from "./TimeWindowsCard";
import DiscountsCard from "./DiscountsCard";
import RentalsTour, { tourSeen } from "./RentalsTour";
import DispatchScanner from "./DispatchScanner";
import { getOrderScanCounts } from "@/app/actions/tote-manager";
import type { CityPageLink } from "@/lib/server/tote-rental-cities";
import {
  openToteBusinessBillingPortal,
  saveMyPackages,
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
  type PricingTier,
  type ToteBusinessPlan,
} from "@/lib/tote-business";
import { listInstallerToteJobs, markGiftDelivered, markGiftReturned, type InstallerToteJob } from "@/app/actions/realtor-gift-fulfillment";
import { INSTALLER_FEE_BASE_CENTS, INSTALLER_FEE_PER_TOTE_CENTS } from "@/lib/realtor-fulfillment-payout";

const input =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-yellow-400";
const card = "rounded-2xl border border-slate-800 bg-slate-900/60 p-4";

type Tab = "bookings" | "packages" | "totes" | "reviews" | "gifts" | "business" | "blueprint";

const nice = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const today = () => new Date().toISOString().slice(0, 10);
const inDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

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
  builderArea,
  initialCityPages,
}: {
  initialBusiness: ToteBusiness;
  initialPackages: ToteBusinessPackage[];
  initialBookings: ToteBusinessBooking[];
  links: { subdomain: string; path: string };
  /** The owner's installer service area, if they're a builder too */
  builderArea: { homeZip: string; radius: number } | null;
  initialCityPages: CityPageLink[];
}) {
  const [biz, setBiz] = useState(initialBusiness);
  const [cityPages, setCityPages] = useState(initialCityPages);
  const [packages, setPackages] = useState(initialPackages);
  const [bookings, setBookings] = useState(initialBookings);
  const [tab, setTab] = useState<Tab>("bookings");
  // Emails link straight to a tab (?tab=gifts)
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "packages" || t === "totes" || t === "reviews" || t === "gifts" || t === "business" || t === "blueprint") setTab(t);
  }, []);
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveError, setLiveError] = useState("");
  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  // First visit: walk them through the dashboard
  const [touring, setTouring] = useState(false);
  useEffect(() => {
    if (!tourSeen()) setTouring(true);
  }, []);

  const pending = bookings.filter((b) => b.status === "requested").length;
  const live = biz.status === "live";
  const subdomainUrl = `https://${biz.slug}.${TOTE_BUSINESS_ROOT_DOMAIN}`;
  const pathUrl = links.path.replace(/\/t\/[^/]+$/, `/t/${biz.slug}`);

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

  const paidUp = billingAllowsLive(biz);
  const checklist = [
    { done: paidUp, label: biz.billing === "per_booking" && !subscriptionAllowsLive(biz.subscription_status) ? "Card payments on" : "Monthly plan active" },
    { done: !!biz.contact_email, label: "Contact email for booking requests" },
    { done: packages.some((p) => p.active), label: "At least one active package" },
    { done: !!biz.home_zip, label: "Service area" },
    { done: !!biz.legal_name, label: "Rental agreement: your legal business name" },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <header className="border-b border-slate-800 bg-slate-950/90">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-4">
          {biz.plan === "own_brand" ? (
            <HeaderLogo biz={biz} setBiz={setBiz} />
          ) : (
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-lg font-black"
              style={{ background: NETWORK_BRAND.color, color: NETWORK_BRAND.navy }}
            >
              {displayName(biz).replace(/^Storage Network /, "").charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-extrabold">{displayName(biz)}</p>
            <p className="truncate text-xs text-slate-400">Rental dashboard</p>
          </div>
          <button
            type="button"
            data-tour="tour"
            onClick={() => setTouring(true)}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <Compass className="h-4 w-4" /> <span className="hidden sm:inline">Take the tour</span><span className="sm:hidden">Tour</span>
          </button>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${live ? "bg-emerald-400/15 text-emerald-300" : "bg-slate-800 text-slate-300"}`}>
            {live ? "Live" : "Draft"}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5">
        {/* Storefront link + go live */}
        <section className={card} data-tour="site">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex w-full min-w-0 items-center gap-3 sm:w-auto sm:flex-1">
              <Store className="h-5 w-5 shrink-0 text-yellow-400" />
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Your booking site</p>
                <p className="break-all font-mono text-sm">{subdomainUrl.replace("https://", "")}</p>
              </div>
            </div>
            <button type="button" onClick={copy} className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700">
              {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied" : "Copy"}
            </button>
            <a
              href={pathUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700"
            >
              <ExternalLink className="h-4 w-4" /> {live ? "View" : "Preview"}
            </a>
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700"
            >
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
          </div>
          {liveError && <p className="mt-2 text-sm text-red-400" role="alert">{liveError}</p>}
          {!live && checklist.some((c) => !c.done) && (
            <ul className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
              {checklist.map((c) => (
                <li key={c.label} className={`flex items-center gap-1.5 ${c.done ? "text-emerald-300" : "text-slate-400"}`}>
                  <Check className={`h-4 w-4 ${c.done ? "" : "opacity-30"}`} /> {c.label}
                </li>
              ))}
            </ul>
          )}
        </section>

        {qrOpen && (
          <QrLightbox value={subdomainUrl} title="Your booking site QR code" filename={`${biz.slug}-booking-qr`} onClose={() => setQrOpen(false)}>
            <p className="mt-3 text-center text-sm text-slate-600">Put it on your truck, flyers and business cards. It opens your booking site.</p>
          </QrLightbox>
        )}

        <div data-tour="city">
          <CityPagesCard pages={cityPages} listed={live && paidUp} onSetArea={() => setTab("business")} />
        </div>

        <div data-tour="billing">
          <BillingCard biz={biz} setBiz={setBiz} onOpenPayments={() => setTab("business")} />
        </div>

        {!biz.blueprint_claimed_at && tab !== "blueprint" && (
          <button
            type="button"
            onClick={() => setTab("blueprint")}
            className="flex w-full items-center gap-3 rounded-2xl border border-yellow-400/40 bg-[#0E1A2B] p-4 text-left hover:border-yellow-400"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-yellow-400 text-slate-950">
              <Trophy className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-extrabold">Your Business Blueprint is waiting</span>
              <span className="block text-sm text-slate-400">
                The step-by-step playbook for growing a tote rental business, level by level.
                {blueprintFreeForBusinesses() ? ` Free through ${BLUEPRINT_FREE_UNTIL_LABEL}.` : ""}
              </span>
            </span>
            <span className="shrink-0 text-right">
              {blueprintFreeForBusinesses() && <s className="block text-sm text-slate-500">{formatCents(BLUEPRINT_PRICE_CENTS)}</s>}
              <span className="block font-black text-yellow-400">{blueprintFreeForBusinesses() ? "FREE" : formatCents(BLUEPRINT_PRICE_CENTS)}</span>
            </span>
          </button>
        )}

        {/* Tabs */}
        <nav data-tour="tabs" className="grid grid-cols-4 gap-1 rounded-xl bg-slate-900 p-1 sm:flex" aria-label="Dashboard sections">
          {(
            [
              ["bookings", "Bookings", CalendarDays],
              ["packages", "Packages", Package],
              ["totes", "Totes", Boxes],
              ["reviews", "Reviews", Star],
              ["gifts", "Gifts", Gift],
              ["business", "Business", Store],
              ["blueprint", "Blueprint", Trophy],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-current={tab === id ? "page" : undefined}
              className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-1.5 py-2.5 text-sm font-bold sm:px-3 ${
                tab === id ? "bg-slate-800 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              <Icon className="hidden h-4 w-4 shrink-0 sm:block" /> {label}
              {id === "bookings" && pending > 0 && (
                <span className="rounded-full bg-yellow-400 px-1.5 text-xs font-black text-slate-950">{pending}</span>
              )}
            </button>
          ))}
        </nav>

        {tab === "bookings" && <BookingsPanel bookings={bookings} setBookings={setBookings} live={live} slug={biz.slug} />}
        {tab === "packages" && (
          <div className="space-y-5">
            <PackagesPanel packages={packages} setPackages={setPackages} />
            <ExtrasCard extras={biz.extras ?? []} onSaved={(extras) => setBiz({ ...biz, extras })} />
            <TimeWindowsCard windows={biz.time_windows ?? []} onSaved={(time_windows) => setBiz({ ...biz, time_windows })} />
            <DiscountsCard />
          </div>
        )}
        {tab === "totes" && (
          <TotesPanel slug={biz.slug} name={displayName(biz)} lid={biz.plan === "network" ? NETWORK_BRAND.color : biz.brand_color} intro={inIntro(biz.intro_ends_at)} />
        )}
        {tab === "reviews" && <ReviewsPanel slug={biz.slug} />}
        {tab === "blueprint" && (
          <BlueprintPanel
            lid={biz.plan === "network" ? NETWORK_BRAND.color : biz.brand_color}
            onGo={(t) => {
              setTab(t);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        )}
        {tab === "gifts" && <GiftsPanel biz={biz} setBiz={setBiz} />}
        {tab === "business" && (
          <div className="space-y-5">
            <ServiceAreaCard
              biz={biz}
              setBiz={setBiz}
              builderArea={builderArea}
              onSaved={() => getMyCityPages().then(setCityPages).catch(() => {})}
            />
            <PaymentsCard biz={biz} setBiz={setBiz} />
            <AgreementCard biz={biz} setBiz={setBiz} />
            <StorefrontInfoCard biz={biz} setBiz={setBiz} />
            <BusinessPanel biz={biz} setBiz={setBiz} />
          </div>
        )}

        <RentalsTour open={touring} onClose={() => setTouring(false)} />

        <p className="pt-4 text-center text-xs text-slate-500">
          Need help? <Link href="/support" className="underline">Contact Storage Network</Link>
        </p>
      </main>
    </div>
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
}: {
  bookings: ToteBusinessBooking[];
  setBookings: React.Dispatch<React.SetStateAction<ToteBusinessBooking[]>>;
  live: boolean;
  slug: string;
}) {
  const [view, setView] = useState<"open" | "done">("open");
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
      dropoffs: active.filter((b) => (b.status === "confirmed" || b.status === "requested") && b.delivery_date >= t && b.delivery_date <= week).length,
      pickups: active.filter((b) => b.status === "delivered" && b.pickup_date <= week).length,
      booked: active.filter((b) => b.status !== "requested").reduce((s, b) => s + b.price_cents, 0),
    };
  }, [bookings, t, week]);

  const shown = bookings
    .filter((b) => (view === "open" ? ["requested", "confirmed", "delivered"].includes(b.status) : ["returned", "cancelled"].includes(b.status)))
    .sort((a, b) => {
      // Open: next action date first (pickup date once delivered)
      const key = (x: ToteBusinessBooking) => (x.status === "delivered" ? x.pickup_date : x.delivery_date);
      return view === "open" ? key(a).localeCompare(key(b)) : b.delivery_date.localeCompare(a.delivery_date);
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
        {(["open", "done"] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={`rounded-full px-4 py-1.5 text-sm font-bold ${view === v ? "bg-white text-slate-950" : "bg-slate-900 text-slate-400"}`}
          >
            {v === "open" ? "Open" : "Past"}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}

      {shown.length === 0 ? (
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
                  <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <Truck className="h-4 w-4 text-slate-500" /> Drop-off&nbsp;<strong>{nice(b.delivery_date)}</strong>
                      {b.delivery_window && <span className="text-slate-400">&nbsp;{b.delivery_window}</span>}
                    </span>
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <Truck className="h-4 w-4 -scale-x-100 text-slate-500" /> Pickup&nbsp;<strong>{nice(b.pickup_date)}</strong>
                      {b.pickup_window && <span className="text-slate-400">&nbsp;{b.pickup_window}</span>}
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-slate-400">
                    {b.pickup_address ? "Drop-off: " : ""}
                    {b.delivery_address}, {b.delivery_zip}
                  </p>
                  {b.pickup_address && (
                    <p className="text-sm text-slate-400">
                      Pickup: {b.pickup_address}, {b.pickup_zip}
                    </p>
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
                  {NEXT_BOOKING_STATUSES[b.status].map((next) => (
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

// ── Packages ─────────────────────────────────────────────────────────────

type DraftPackage = {
  id?: string;
  name: string;
  description: string;
  tote_count: number;
  active: boolean;
  tiers: { days: string; price: string }[];
  /** What's included, one per line */
  features: string;
  featured: boolean;
};

const toDraft = (p: ToteBusinessPackage): DraftPackage => ({
  id: p.id,
  name: p.name,
  description: p.description ?? "",
  tote_count: p.tote_count,
  active: p.active,
  features: (p.features ?? []).join("\n"),
  featured: p.featured === true,
  tiers: p.pricing_tiers.map((t) => ({ days: String(t.duration_days), price: (t.price_cents / 100).toFixed(t.price_cents % 100 ? 2 : 0) })),
});

function PackagesPanel({
  packages,
  setPackages,
}: {
  packages: ToteBusinessPackage[];
  setPackages: (p: ToteBusinessPackage[]) => void;
}) {
  const [drafts, setDrafts] = useState<DraftPackage[]>(() => packages.map(toDraft));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const edit = (i: number, patch: Partial<DraftPackage>) => setDrafts((d) => d.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const editTier = (i: number, k: number, patch: Partial<{ days: string; price: string }>) =>
    edit(i, { tiers: drafts[i].tiers.map((t, j) => (j === k ? { ...t, ...patch } : t)) });

  const save = async () => {
    setBusy(true);
    setMsg(null);
    const res = await saveMyPackages(
      drafts.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        tote_count: Number(p.tote_count),
        active: p.active,
        features: p.features.split("\n"),
        featured: p.featured,
        pricing_tiers: p.tiers.map((t): PricingTier => ({ duration_days: Number(t.days), price_cents: Math.round(Number(t.price) * 100) })),
      })),
    ).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) {
      setMsg({ ok: false, text: res.error });
      return;
    }
    setPackages(res.packages);
    setDrafts(res.packages.map(toDraft));
    setMsg({ ok: true, text: "Saved." });
  };

  return (
    <div className="space-y-3">
      {drafts.map((p, i) => (
        <div key={p.id ?? `new-${i}`} className={`${card} space-y-3 ${p.active ? "" : "opacity-70"}`}>
          <div className="grid gap-2 sm:grid-cols-[1fr_7rem]">
            <input className={input} value={p.name} onChange={(e) => edit(i, { name: e.target.value })} placeholder="Package name" aria-label="Package name" />
            <label className="flex items-center gap-2">
              <input
                className={input}
                inputMode="numeric"
                value={p.tote_count}
                onChange={(e) => edit(i, { tote_count: Number(e.target.value.replace(/\D/g, "")) || 0 })}
                aria-label="Totes"
              />
              <span className="text-sm text-slate-400">totes</span>
            </label>
          </div>
          <input className={input} value={p.description} onChange={(e) => edit(i, { description: e.target.value })} placeholder="Short description (e.g. 2–3 bedroom home)" aria-label="Description" />
          <label className="block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-400">What&apos;s included, one per line</span>
            <textarea
              className={`${input} min-h-[5.5rem]`}
              value={p.features}
              onChange={(e) => edit(i, { features: e.target.value })}
              placeholder={"2 dollies\nMoving blankets\nDelivery & pickup"}
              rows={3}
            />
          </label>
          <div className="space-y-2">
            {p.tiers.map((t, k) => (
              <div key={k} className="flex items-center gap-2">
                <input className={`${input.replace("w-full", "w-16")}`} inputMode="numeric" value={t.days} onChange={(e) => editTier(i, k, { days: e.target.value.replace(/\D/g, "") })} aria-label="Days" />
                <span className="whitespace-nowrap text-sm text-slate-400">days for</span>
                <span className="text-sm text-slate-400">$</span>
                <input className={`${input.replace("w-full", "w-24")}`} inputMode="decimal" value={t.price} onChange={(e) => editTier(i, k, { price: e.target.value.replace(/[^\d.]/g, "") })} aria-label="Price" />
                {p.tiers.length > 1 && (
                  <button type="button" aria-label="Remove rental length" onClick={() => edit(i, { tiers: p.tiers.filter((_, j) => j !== k) })} className="text-slate-500 hover:text-red-400">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
            {p.tiers.length < 6 && (
              <button type="button" onClick={() => edit(i, { tiers: [...p.tiers, { days: "", price: "" }] })} className="flex items-center gap-1 text-sm font-semibold text-slate-300 hover:text-white">
                <Plus className="h-4 w-4" /> Add a rental length
              </button>
            )}
          </div>
          <div className="flex items-center justify-between border-t border-slate-800 pt-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <label className="flex items-center gap-2 text-sm text-slate-300">
                <input type="checkbox" checked={p.active} onChange={(e) => edit(i, { active: e.target.checked })} className="accent-yellow-400" />
                Show on booking site
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-300">
                <input
                  type="checkbox"
                  checked={p.featured}
                  onChange={(e) => setDrafts((d) => d.map((x, j) => ({ ...x, featured: j === i ? e.target.checked : e.target.checked ? false : x.featured })))}
                  className="accent-yellow-400"
                />
                Most popular
              </label>
            </div>
            <button type="button" onClick={() => setDrafts((d) => d.filter((_, j) => j !== i))} className="flex items-center gap-1 text-sm text-slate-500 hover:text-red-400">
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        {drafts.length < 12 && (
          <button
            type="button"
            onClick={() => setDrafts((d) => [...d, { name: "", description: "", tote_count: 20, active: true, features: "", featured: false, tiers: [{ days: "7", price: "" }, { days: "14", price: "" }] }])}
            className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-4 py-2.5 text-sm font-bold hover:bg-slate-700"
          >
            <Plus className="h-4 w-4" /> Add package
          </button>
        )}
        <button type="button" onClick={save} disabled={busy} className="ml-auto flex items-center gap-2 rounded-lg bg-yellow-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save packages
        </button>
      </div>
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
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
  const subscribed = subscriptionAllowsLive(biz.subscription_status);
  const canSwitch = biz.subscription_status === "none" || biz.subscription_status === "canceled";
  const perBooking = biz.billing === "per_booking" && !subscribed;
  // Switched to per booking; the paid month is running out
  const switching = biz.billing === "per_booking" && subscribed;
  const intro = inIntro(biz.intro_ends_at);
  const next = nextBillingChange(biz.billing_changed_at);
  const nextLabel = next?.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  // Bookings a month where the monthly plan starts costing less than 10%
  const breakEven = Math.round((plan.priceCents * 100) / PER_BOOKING_FEE_PERCENT);
  const monthly = intro ? (
    <>
      <s className="font-semibold opacity-60">{formatCents(plan.priceCents)}</s> {formatCents(introCents(plan.priceCents))}/month
    </>
  ) : (
    `${formatCents(plan.priceCents)}/month`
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

  const options: { id: ToteBilling; title: string; price: React.ReactNode; body: string }[] = [
    { id: "monthly", title: "Monthly", price: monthly, body: "Keep every dollar of every booking." },
    {
      id: "per_booking",
      title: "Per booking",
      price: percent,
      body: "No monthly fee. It comes out of the customer's card payment, so customers pay by card.",
    },
  ];

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center gap-3">
        <CreditCard className="h-5 w-5 shrink-0 text-yellow-400" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">How you pay</p>
          <p className="font-bold">
            {plan.name} · {perBooking ? percent : monthly}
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
          <p className="mt-2 text-xs text-slate-500">
            Monthly costs less once you take more than {formatCents(breakEven)} in bookings a month.
          </p>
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

      {subscribed && (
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
