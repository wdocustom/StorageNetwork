"use client";

// Settings: one short menu that shows what each thing is set to, so most
// visits end there. Tapping one opens it on its own page, with the way back
// always on screen. On a wide screen the menu stays beside the page.

import { useEffect, useLayoutEffect, useRef } from "react";
import {
  ArrowLeft,
  Bell,
  Building2,
  CalendarDays,
  ChevronRight,
  CreditCard,
  FileSignature,
  Globe,

  MapPin,
  MapPinned,
  MessageCircleQuestion,
  Package,
  Palette,
  ReceiptText,
  Signpost,
  Store,
  Truck,
  type LucideIcon,
} from "lucide-react";
import type { ToteBusiness, ToteBusinessBooking, ToteBusinessPackage } from "@/app/actions/tote-business";
import { daysLine, stockLine, type SettingsId } from "@/lib/rental-settings";
import type { CityPageLink } from "@/lib/server/tote-rental-cities";
import type { SiteDomain } from "@/lib/site-domain";
import { hasOwnLook } from "@/lib/site-look";
import { TOTE_BUSINESS_PLANS, maxIncludesPlan } from "@/lib/tote-business";
import AgreementCard from "./AgreementCard";
import { BusinessInfoCard, CityPagesCard, DistanceFeesEditor, LogoColorCard, PaymentsCard, ServiceAreaCard, StockCard, SubdomainCard } from "./BusinessSettings";
import GoogleProfileCard from "./GoogleProfileCard";
import NotificationsCard from "./NotificationsCard";
import ScheduleCard from "./ScheduleCard";
import SiteDomainCard from "./SiteDomainCard";
import SiteLookCard from "./SiteLookCard";
import StorefrontInfoCard from "./StorefrontInfoCard";

type Item = {
  id: SettingsId;
  title: string;
  icon: LucideIcon;
  /** What it's set to now */
  now?: React.ReactNode;
  /** Shown instead when something's missing */
  needs?: string | false;
  page: () => React.ReactNode;
};

export default function SettingsArea({
  biz,
  setBiz,
  section,
  onSection,
  onHome,
  unsaved,
  setUnsaved,
  bookings,
  packages,
  cityPages,
  onAreaSaved,
  builderArea,
  previewKey,
  siteUrl,
  listed,
  makingLook,
  siteDomain,
  networkCard,
  networkName,
  billing,
}: {
  biz: ToteBusiness;
  setBiz: React.Dispatch<React.SetStateAction<ToteBusiness>>;
  section: SettingsId | null;
  onSection: (to: SettingsId | null, swap?: boolean) => void;
  onHome: () => void;
  unsaved: SettingsId[];
  setUnsaved: React.Dispatch<React.SetStateAction<SettingsId[]>>;
  bookings: ToteBusinessBooking[];
  packages: ToteBusinessPackage[];
  cityPages: CityPageLink[];
  onAreaSaved: () => void;
  builderArea: { homeZip: string; radius: number } | null;
  previewKey: string;
  siteUrl: string;
  listed: boolean;
  makingLook: boolean;
  /** Null while loading, and where it isn't offered */
  siteDomain: { domain: SiteDomain | null } | null;
  networkCard: React.ReactNode;
  networkName: string | null;
  billing: React.ReactNode;
}) {
  const marks = (id: SettingsId) => (on: boolean) => setUnsaved((l) => (l.includes(id) === on ? l : on ? [...l, id] : l.filter((x) => x !== id)));
  // Logo and design is two forms on one page
  const designParts = useRef({ logo: false, look: false });
  const marksDesign = (part: "logo" | "look") => (on: boolean) => {
    designParts.current[part] = on;
    marks("design")(designParts.current.logo || designParts.current.look);
  };
  const ownBrand = biz.plan === "own_brand" && !biz.network_id;
  const fees = biz.distance_fees ?? [];
  const faqs = biz.faqs ?? [];

  const groups: { title: string; items: Item[] }[] = [
    {
      title: "Deliveries",
      items: [
        {
          id: "schedule",
          title: "Days you work",
          icon: CalendarDays,
          now: daysLine(biz.closed_weekdays),
          page: () => <ScheduleCard bookings={bookings} editable onClosedDays={(closed_weekdays) => setBiz((b) => ({ ...b, closed_weekdays }))} />,
        },
        {
          id: "service-area",
          title: "Delivery area",
          icon: MapPin,
          now: `${biz.service_radius_miles} miles from ${biz.home_zip}`,
          needs: !biz.home_zip && "Add your ZIP",
          page: () => <ServiceAreaCard biz={biz} setBiz={setBiz} builderArea={builderArea} onSaved={onAreaSaved} onUnsaved={marks("service-area")} />,
        },
        {
          id: "delivery-fees",
          title: "Delivery charges",
          icon: Truck,
          now: fees.length ? `Free within ${fees[0].over_miles} miles` : "Always free",
          page: () => <DistanceFeesEditor biz={biz} setBiz={setBiz} onUnsaved={marks("delivery-fees")} onSetArea={() => onSection("service-area")} />,
        },
        {
          id: "stock",
          title: "Totes and notice",
          icon: Package,
          now: stockLine(biz.rental_tote_stock, biz.min_notice_days),
          page: () => <StockCard biz={biz} setBiz={setBiz} onUnsaved={marks("stock")} />,
        },
      ],
    },
    {
      title: "Booking site",
      items: [
        {
          id: "profile",
          title: "Business info",
          icon: Store,
          now: [biz.city, biz.state].filter(Boolean).join(", "),
          needs: !biz.contact_email && "Add your email",
          page: () => <BusinessInfoCard biz={biz} setBiz={setBiz} onUnsaved={marks("profile")} />,
        },
        ...(ownBrand || hasOwnLook(biz)
          ? [
              {
                id: "design",
                title: ownBrand ? "Logo and design" : "Site design",
                icon: Palette,
                now: biz.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={biz.logo_url} alt="Logo added" className="ml-auto h-7 w-7 rounded-md bg-white object-contain" />
                ) : undefined,
                needs: ownBrand && !biz.logo_url && "Add your logo",
                page: () => (
                  <>
                    {ownBrand && <LogoColorCard biz={biz} setBiz={setBiz} onUnsaved={marksDesign("logo")} />}
                    {hasOwnLook(biz) && <SiteLookCard biz={biz} setBiz={setBiz} packages={packages} making={makingLook} url={siteUrl} onUnsaved={marksDesign("look")} />}
                  </>
                ),
              } satisfies Item,
            ]
          : []),
        {
          id: "storefront",
          title: "Links and questions",
          icon: MessageCircleQuestion,
          now: faqs.length ? `${faqs.length} ${faqs.length === 1 ? "question" : "questions"}` : biz.faq_defaults !== false ? "Usual questions" : "None yet",
          page: () => <StorefrontInfoCard biz={biz} setBiz={setBiz} onUnsaved={marks("storefront")} />,
        },
        {
          id: "domain",
          title: "Web address",
          icon: Globe,
          now: biz.custom_domain ?? biz.slug,
          page: () => (
            <>
              <SubdomainCard biz={biz} setBiz={setBiz} onUnsaved={marks("domain")} />
              {siteDomain && (
                <section className="space-y-3 pt-3">
                  <h2 className="text-lg font-extrabold">Your own domain</h2>
                  <SiteDomainCard biz={biz} setBiz={setBiz} start={siteDomain.domain} />
                </section>
              )}
            </>
          ),
        },
      ],
    },
    {
      title: "Getting found",
      items: [
        {
          id: "city-pages",
          title: "City pages",
          icon: Signpost,
          now: cityPages.length ? `${cityPages.length.toLocaleString("en-US")} ${cityPages.length === 1 ? "city" : "cities"}` : "None yet",
          page: () => <CityPagesCard pages={cityPages} listed={listed} onSetArea={() => onSection("service-area")} />,
        },
        {
          id: "google",
          title: "Google Maps",
          icon: MapPinned,
          now: biz.google_url ? "Linked" : "Not linked yet",
          page: () => (
            <GoogleProfileCard
              biz={biz}
              cities={cityPages}
              onAddLink={() => {
                onSection("storefront");
                // Once that page is up
                setTimeout(() => document.getElementById("google-reviews-link")?.focus(), 100);
              }}
            />
          ),
        },
      ],
    },
    {
      title: "Money",
      items: [
        { id: "payments", title: "Card payments", icon: CreditCard, now: biz.payments_enabled ? "On" : "Off", page: () => <PaymentsCard biz={biz} setBiz={setBiz} /> },
        {
          id: "agreement",
          title: "Rental agreement",
          icon: FileSignature,
          now: "Ready",
          needs: !biz.legal_name && "Add legal name",
          page: () => <AgreementCard biz={biz} setBiz={setBiz} previewKey={previewKey} onUnsaved={marks("agreement")} />,
        },
        {
          id: "billing",
          title: "Your plan",
          icon: ReceiptText,
          now: biz.network_covers_plan ? "Paid by your network" : maxIncludesPlan(biz) ? "MAX with Marketing" : TOTE_BUSINESS_PLANS[biz.plan].name,
          page: () => billing,
        },
      ],
    },
    {
      title: "Account",
      items: [
        { id: "notifications", title: "Notifications", icon: Bell, page: () => <NotificationsCard /> },
        ...(networkCard ? [{ id: "network", title: "Your network", icon: Building2, now: networkName, page: () => networkCard } satisfies Item] : []),
      ],
    },
  ];
  const items = groups.flatMap((g) => g.items);
  // A page this business doesn't have: the menu
  const open = items.find((i) => i.id === section) ?? null;

  // Into a page: its top, with its heading read out. Back out: the row they left, where it was.
  const heading = useRef<HTMLHeadingElement>(null);
  const menuAt = useRef(0);
  const last = useRef<SettingsId | null>(null);
  const openId = open?.id ?? null;
  useLayoutEffect(() => {
    if (last.current === openId) return;
    const left = last.current;
    last.current = openId;
    const settle = () => {
      window.scrollTo({ top: openId ? 0 : menuAt.current });
      if (openId) heading.current?.focus({ preventScroll: true });
      else if (left) document.getElementById(`row-${left}`)?.focus({ preventScroll: true });
    };
    settle();
    // Again once the browser has done its own scrolling for the Back button
    const f = requestAnimationFrame(settle);
    return () => cancelAnimationFrame(f);
  }, [openId]);

  const anyUnsaved = unsaved.length > 0;
  useEffect(() => {
    if (!anyUnsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyUnsaved]);

  const pick = (id: SettingsId) => {
    if (!open) menuAt.current = window.scrollY;
    // With the menu beside the page, going from one to the next isn't a step to go back through
    onSection(id, !!open);
  };

  const bar = "sticky top-0 z-20 -mx-4 -mt-5 mb-4 flex items-center bg-slate-950/95 px-4 py-2 backdrop-blur";
  const back = "-ml-2 flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-base font-semibold text-slate-300 hover:bg-slate-900 hover:text-white";

  return (
    <div className={open ? "lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start lg:gap-8" : ""}>
      <nav aria-label="Settings" className={open ? "hidden lg:block" : ""}>
        <div className={open ? "" : bar}>
          <button type="button" onClick={onHome} className={back}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> Home
          </button>
        </div>
        <h1 className={`mb-4 font-black ${open ? "text-xl" : "text-2xl"}`}>Settings</h1>
        <div className={open ? "space-y-4" : "space-y-5 md:columns-2 md:gap-6"}>
          {groups.map((g) => (
            <section key={g.title} aria-labelledby={`group-${g.title}`} className="break-inside-avoid">
              <h2 id={`group-${g.title}`} className="mb-1.5 text-sm font-semibold text-slate-400">
                {g.title}
              </h2>
              <ul className="divide-y divide-slate-800 overflow-hidden rounded-2xl bg-slate-900">
                {g.items.map((i) => {
                  const Icon = i.icon;
                  const pending = unsaved.includes(i.id) && i.id !== openId;
                  const here = i.id === openId;
                  return (
                    <li key={i.id}>
                      <button
                        id={`row-${i.id}`}
                        type="button"
                        onClick={() => pick(i.id)}
                        aria-current={here ? "page" : undefined}
                        className={`flex min-h-12 w-full items-center gap-3 px-3.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400 ${here ? "bg-slate-800" : "hover:bg-slate-800/60 active:bg-slate-800"}`}
                      >
                        <Icon className={`h-5 w-5 shrink-0 ${here ? "text-yellow-400" : "text-slate-400"}`} aria-hidden />
                        <span className="shrink-0 text-[15px] font-semibold">{i.title}</span>
                        <span className={`min-w-0 flex-1 truncate text-right text-sm ${pending || i.needs ? "font-semibold text-yellow-400" : "text-slate-400"} ${open ? "lg:hidden" : ""}`}>
                          {pending ? "Not saved" : i.needs || i.now}
                        </span>
                        {!open && <ChevronRight className="-ml-1.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden />}
                        {open && (pending || i.needs) && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-yellow-400" role="img" aria-label={pending ? "Not saved" : i.needs || ""} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </nav>

      <div className={open ? "min-w-0" : "hidden"}>
        <div className={`${bar} lg:hidden`}>
          <button type="button" onClick={() => onSection(null)} className={back}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> Settings
          </button>
        </div>
        {open && (
          <h1 ref={heading} tabIndex={-1} className="mb-4 text-2xl font-black outline-none lg:mt-1">
            {open.title}
          </h1>
        )}
        {/* A page with changes that aren't saved is kept, so nothing typed is lost */}
        {items.map((i) =>
          i.id === openId || unsaved.includes(i.id) ? (
            <div key={i.id} hidden={i.id !== openId} className="space-y-4">
              {i.page()}
            </div>
          ) : null,
        )}
      </div>
    </div>
  );
}
