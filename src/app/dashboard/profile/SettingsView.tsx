"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Settings: one short list that shows how everything is set now. Tapping a
// row opens just that setting (?view=…), and saving comes back to the list.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Camera } from "lucide-react";
import BottomDrawer from "@/components/build/BottomDrawer";
import DiscountCodesCard from "@/components/dashboard/DiscountCodesCard";
import FullView, { useView } from "@/components/dashboard/FullView";
import PageHeader from "@/components/dashboard/PageHeader";
import PlanEarningsCard, { money } from "@/components/dashboard/PlanEarningsCard";
import { PushSettingsCard } from "@/components/dashboard/PushNotifications";
import ProQRCodeCard from "@/components/profile/ProQRCodeCard";
import { Busy, ErrorNote, primaryBtn, quietBtn, secondaryBtn } from "@/components/dashboard/ui";
import { CloseAccount, Password } from "@/components/dashboard/settings/AccountScreens";
import BusinessDetails from "@/components/dashboard/settings/BusinessDetails";
import Delivery from "@/components/dashboard/settings/Delivery";
import Deposit from "@/components/dashboard/settings/Deposit";
import Materials from "@/components/dashboard/settings/Materials";
import PageDetails from "@/components/dashboard/settings/PageDetails";
import Payouts from "@/components/dashboard/settings/Payouts";
import Plan from "@/components/dashboard/settings/Plan";
import { OptionsEditor, PRICE_TITLES, PRICE_VIEWS, PriceEditor, PriceList, VolumeEditor, type PriceView } from "@/components/dashboard/settings/Prices";
import ServiceArea from "@/components/dashboard/settings/ServiceArea";
import Services from "@/components/dashboard/settings/Services";
import { Group, SwitchRow, UnsavedContext, ValueRow, plain } from "@/components/dashboard/settings/kit";
import type { Profile, StandardPrices, StripeStatus } from "@/components/dashboard/settings/types";
import { uploadAvatarServerSide } from "@/app/actions/profile";
import { toggleShowReviews } from "@/app/actions/reviews";
import { saveCommunityEmails, saveSalesTax } from "@/app/actions/settings";
import type { ManualServiceZip } from "@/app/actions/territory";
import type { MyAffiliateStatusResult } from "@/app/actions/affiliate-program";
import type { MyPlanEarnings } from "@/app/actions/plan-split-earnings";
import type { MyPromoterStatusResult } from "@/app/actions/promoter-program";
import { useCurrency } from "@/components/currency/CurrencyContext";
import { DEFAULT_SERVICES } from "@/config/services";
import { ownPriceCount } from "@/lib/pricing-keys";
import { shrinkImage } from "@/lib/shrink-image";

const TITLES = {
  details: "Business details",
  area: "Service area",
  payouts: "Payouts",
  prices: "Your prices",
  deposit: "Deposit",
  delivery: "Delivery",
  codes: "Discount codes",
  costs: "Material costs",
  page: "Photos and bio",
  services: "Services",
  notifications: "Notifications",
  plan: "Your plan",
  password: "Password",
  earnings: "Plan earnings",
  close: "Close account",
  ...PRICE_TITLES,
} as const;
type View = keyof typeof TITLES;
const VIEWS = Object.keys(TITLES) as View[];

/** Old addresses, still in emails, Stripe's return links and bookmarks */
const OLD_TABS: Record<string, View> = { pricing: "prices", portfolio: "page" };

export interface SettingsInitial {
  profile: Profile;
  standard: StandardPrices;
  manualZips: ManualServiceZip[];
  /** The ZIPs that can book don't match their distance yet */
  areaOutdated: boolean;
  affiliate: MyAffiliateStatusResult;
  promoter: MyPromoterStatusResult;
  earnings: MyPlanEarnings | null;
}

const readFile = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.onerror = reject;
    r.readAsDataURL(file);
  });

function Photo({ profile, patch }: { profile: Profile; patch: (p: Partial<Profile>) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      // A small PNG logo keeps its see-through background; the rest shrink
      const keep = file.type === "image/png" && file.size < 700_000;
      const { base64, ext } = keep ? { base64: await readFile(file), ext: "png" } : await shrinkImage(file);
      const r = await uploadAvatarServerSide(profile.id, base64, ext);
      if (!r.success || !r.url) throw new Error();
      patch({ avatar_url: r.url });
    } catch {
      setError("Couldn't add that photo. Try a JPG or PNG.");
    }
    setBusy(false);
  };

  return (
    <>
      <button
        type="button"
        data-tour="profile-photo"
        disabled={busy}
        onClick={() => input.current?.click()}
        aria-label={profile.avatar_url ? "Change your photo or logo" : "Add your photo or logo"}
        className="relative flex h-[4.5rem] w-[4.5rem] shrink-0 items-center justify-center rounded-full bg-slate-800 text-white hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400"
      >
        <Busy on={busy}>
          {profile.avatar_url ? <Image src={profile.avatar_url} alt="" width={144} height={144} className="h-full w-full rounded-full object-cover" /> : <Camera className="h-7 w-7 text-yellow-400" aria-hidden />}
        </Busy>
        {profile.avatar_url && !busy && (
          <span className="absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-slate-700 ring-4 ring-slate-950">
            <Camera className="h-3.5 w-3.5" aria-hidden />
          </span>
        )}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) upload(f);
        }}
      />
      {error && (
        <div className="order-last basis-full">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
    </>
  );
}

export default function SettingsView({ initial, stripeStatus }: { initial: SettingsInitial; stripeStatus: Promise<StripeStatus> }) {
  const { symbol, usdSymbol } = useCurrency();
  const [profile, setProfile] = useState(initial.profile);
  const [extraZips, setExtraZips] = useState(initial.manualZips);
  const [areaOutdated, setAreaOutdated] = useState(initial.areaOutdated);
  const [stripe, setStripe] = useState<StripeStatus | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [returned, setReturned] = useState<{ stripe?: string; pro?: string }>({});
  const [busy, setBusy] = useState<string | null>(null);

  // Old links: ?tab=pricing, #service-area, and Stripe's ?stripe= and ?pro=.
  // Runs before useView reads the address.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const stripeBack = q.get("stripe") ?? undefined;
    const proBack = q.get("pro") ?? undefined;
    setReturned({ stripe: stripeBack, pro: proBack });
    const view = stripeBack ? "payouts" : proBack ? "plan" : window.location.hash === "#service-area" ? "area" : OLD_TABS[q.get("tab") ?? ""];
    if (view) window.history.replaceState(null, "", `?view=${view}`);
    else if (q.get("tab") === "account") document.getElementById("account")?.scrollIntoView();
  }, []);

  // ── Unsaved changes hold the screen open ──
  const unsaved = useRef(false);
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const setUnsaved = useCallback((on: boolean) => {
    unsaved.current = on;
  }, []);
  const hold = useCallback((go: () => void) => {
    if (!unsaved.current) return false;
    setLeave(() => go);
    return true;
  }, []);
  const { view, open, close } = useView(VIEWS, hold);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => unsaved.current && e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  // Stripe is asked while the page loads and answers after it shows. The
  // promise from the server isn't a full one, so adopt it into a real one.
  useEffect(() => {
    let here = true;
    Promise.resolve(stripeStatus).then(
      (s) => here && setStripe(s),
      () => here && setStripe({ connected: false, details_submitted: false, charges_enabled: false, error: "failed" }),
    );
    return () => {
      here = false;
    };
  }, [stripeStatus]);

  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(null), 3500);
    return () => clearTimeout(t);
  }, [said]);

  const patch = useCallback((p: Partial<Profile>) => setProfile((was) => ({ ...was, ...p })), []);
  const done = useCallback(
    (p: Partial<Profile>, message = "Saved") => {
      patch(p);
      setSaid(message);
      unsaved.current = false;
      close();
    },
    [patch, close],
  );
  const screen = { profile, patch, done };

  const flip = async (what: "tax" | "reviews" | "community", on: boolean) => {
    const key = ({ tax: "sales_tax_enabled", reviews: "show_reviews", community: "community_emails" } as const)[what];
    setBusy(what);
    setProblem(null);
    patch({ [key]: on });
    const ok = await (what === "tax" ? saveSalesTax(on).then((r) => r.ok) : what === "community" ? saveCommunityEmails(on).then((r) => r.ok) : toggleShowReviews(on).then((r) => r.success)).catch(() => false);
    if (!ok) {
      patch({ [key]: !on });
      setProblem("That didn't save. Please try again.");
    }
    setBusy(null);
  };

  // Shed and coop builders (not in the tote rack network): no service area,
  // delivery, rack pricing, page or programs
  const builder = profile.structure_only === true && !profile.slug?.trim() && !profile.service_zip?.trim();
  const name = profile.business_name || [profile.first_name, profile.last_name].filter(Boolean).join(" ") || "Your business";
  const place = [profile.city, profile.state].filter(Boolean).join(", ");
  const noPlace = !profile.city || !profile.state;

  // How each thing is set now
  const own = ownPriceCount(profile.pricing_config);
  const deposit = profile.deposit_config;
  const fees = (profile.delivery_fee_config?.tiers ?? []).filter((t) => t.enabled !== false).map((t) => t.fee);
  const cost = (n: number) => (n ? `${symbol}${plain(n)}` : "Free");
  const delivery = !profile.delivery_fee_config?.enabled || !fees.length ? "No distance fee" : Math.min(...fees) === Math.max(...fees) ? cost(fees[0]) : `${cost(Math.min(...fees))} to ${symbol}${plain(Math.max(...fees))}`;
  const zips = profile.service_zips?.length ?? 0;
  const photos = profile.portfolio_photos?.length ?? 0;
  const services = (profile.services_config ?? DEFAULT_SERVICES).filter((s) => s.enabled).length;
  const stripeChecking = !stripe && !!profile.stripe_account_id;
  const paid = stripe?.charges_enabled === true;
  const stripeUnknown = !!stripe?.error && !!profile.stripe_account_id;
  const needsStripe = !stripeChecking && !stripeUnknown && !paid;
  const affiliate = initial.affiliate.hasAgreement ? "Open" : initial.affiliate.application?.status === "pending" ? "In review" : "Apply";
  const isPromoter = initial.promoter.hasAgreement || initial.promoter.isPromoter;
  const promoter = isPromoter ? "Open" : initial.promoter.application?.status === "pending" ? "In review" : "Apply";

  let body: React.ReactNode = null;
  if (view === "prices") body = <PriceList {...screen} open={open} />;
  else if (view === "price-volume") body = <VolumeEditor {...screen} standard={initial.standard} />;
  else if (view === "price-options") body = <OptionsEditor {...screen} standard={initial.standard} />;
  else if (view && (PRICE_VIEWS as readonly string[]).includes(view)) body = <PriceEditor {...screen} view={view as PriceView} standard={initial.standard} />;
  else if (view === "details") body = <BusinessDetails {...screen} />;
  else if (view === "area") body = <ServiceArea {...screen} extra={extraZips} setExtra={setExtraZips} outdated={areaOutdated} setOutdated={setAreaOutdated} />;
  else if (view === "payouts") body = <Payouts profile={profile} status={stripe} interrupted={returned.stripe === "refresh"} />;
  else if (view === "deposit") body = <Deposit {...screen} />;
  else if (view === "delivery") body = <Delivery {...screen} />;
  else if (view === "codes") body = <DiscountCodesCard userId={profile.id} />;
  else if (view === "costs") body = <Materials {...screen} />;
  else if (view === "page") body = <PageDetails {...screen} />;
  else if (view === "services") body = <Services {...screen} />;
  else if (view === "notifications") body = (
    <div className="space-y-3">
      <PushSettingsCard />
      {!builder && (
        <Group title="Email">
          <SwitchRow title="Community replies" detail="When someone replies to you" on={profile.community_emails} onChange={(on) => flip("community", on)} busy={busy === "community"} />
        </Group>
      )}
      <ErrorNote>{problem}</ErrorNote>
    </div>
  );
  else if (view === "plan") body = <Plan userId={profile.id} notice={returned.pro === "success" ? "You're on Pro. Thanks for joining." : returned.pro === "cancelled" ? "No changes made. You weren't charged." : undefined} />;
  else if (view === "password") body = <Password {...screen} />;
  else if (view === "earnings") body = initial.earnings ? <PlanEarningsCard data={initial.earnings} /> : <p className="text-slate-300">No plan sales yet.</p>;
  else if (view === "close") body = <CloseAccount onKeep={close} onPlan={() => open("plan")} />;

  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader title="Settings" back={builder ? "/dashboard" : "/dashboard/more"} />

      <main className="mx-auto max-w-2xl space-y-3 p-4 lg:max-w-4xl">
        <section aria-label="You" className="flex flex-wrap items-center gap-4 px-1 pb-1">
          <Photo profile={profile} patch={patch} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-extrabold text-white">{name}</h2>
            <p className="truncate text-slate-400">{place || profile.email}</p>
          </div>
          {profile.slug && (
            <div className="grid basis-full grid-cols-2 gap-2">
              <a href={`/p/${profile.slug}`} target="_blank" rel="noopener noreferrer" className={`${secondaryBtn} !px-2`}>
                See your page
              </a>
              <ProQRCodeCard slug={profile.slug} businessName={profile.business_name || undefined} phone={profile.phone || undefined} avatarUrl={profile.avatar_url || undefined} />
            </div>
          )}
        </section>

        {needsStripe && (
          <section className="rounded-2xl bg-slate-900 p-4">
            <h2 className="text-lg font-extrabold text-white">{stripe?.details_submitted ? "Stripe is checking your details" : "Connect your bank to get paid"}</h2>
            <p className="mt-1 text-slate-300">{stripe?.details_submitted ? "They may need one more thing from you." : "Customers can't pay you by card until you do. It takes about 5 minutes."}</p>
            <button type="button" onClick={() => open("payouts")} className={`${primaryBtn} mt-3`}>
              {stripe?.details_submitted ? "See what's left" : "Set up payouts"}
            </button>
          </section>
        )}
        <ErrorNote>{problem}</ErrorNote>

        <div className="grid items-start gap-3 lg:grid-cols-2">
          <div className="min-w-0 space-y-3">
            <Group title="What customers pay">
              {!builder && <ValueRow title="Your prices" value={own ? `${own} set by you` : "Standard prices"} onClick={() => open("prices")} tour="custom-pricing" />}
              {!builder && <ValueRow title="Delivery" value={delivery} onClick={() => open("delivery")} />}
              <ValueRow title="Deposit" value={!deposit ? "15%" : deposit.type === "flat" ? `${symbol}${plain(deposit.value)}` : `${plain(deposit.value)}%`} onClick={() => open("deposit")} />
              {!builder && <ValueRow title="Discount codes" onClick={() => open("codes")} />}
              <SwitchRow title="Charge sales tax" on={profile.sales_tax_enabled !== false} onChange={(on) => flip("tax", on)} busy={busy === "tax"} />
            </Group>

            <Group title="Your business">
              <ValueRow title="Business details" value={noPlace ? "Add your city and state" : profile.phone || ""} warn={noPlace} onClick={() => open("details")} tour="profile-details" />
              {!builder && <ValueRow title="Service area" value={zips ? `${zips.toLocaleString()} ZIP codes` : "Not set"} warn={!zips} onClick={() => open("area")} tour="service-area" />}
              <ValueRow title="Payouts" value={stripeChecking ? "Checking" : paid ? "Connected" : stripeUnknown ? "" : stripe?.details_submitted ? "Being checked" : "Not connected"} warn={needsStripe} onClick={() => open("payouts")} tour="payouts" />
              {!builder && <ValueRow title="Material costs" value={profile.material_pricing_config ? "Your costs" : "Store prices"} onClick={() => open("costs")} />}
            </Group>
          </div>

          <div className="min-w-0 space-y-3">
            {profile.slug && (
              <Group title="Your page">
                <ValueRow title="Photos and bio" value={photos ? `${photos} ${photos === 1 ? "photo" : "photos"}` : "Add photos"} warn={!photos} onClick={() => open("page")} />
                <ValueRow title="Services" value={`${services} shown`} onClick={() => open("services")} />
                <SwitchRow title="Show reviews" on={profile.show_reviews !== false} onChange={(on) => flip("reviews", on)} busy={busy === "reviews"} />
              </Group>
            )}

            <Group title="Account" id="account">
              <ValueRow title="Notifications" onClick={() => open("notifications")} />
              <ValueRow title="Your plan" value={profile.is_pro === false ? "Not on Pro" : "Pro"} onClick={() => open("plan")} />
              {initial.earnings && <ValueRow title="Plan earnings" value={`${money(initial.earnings.paidCents, usdSymbol)} paid`} onClick={() => open("earnings")} />}
              <ValueRow title="Password" value="Change" onClick={() => open("password")} />
            </Group>

            {!builder && (
              <Group title="Programs">
                {profile.is_partner ? (
                  <ValueRow title="Partner portal" value="Open" href="/dashboard/partner" />
                ) : (
                  <ValueRow title="Bring in installers" value={affiliate} href={affiliate === "Open" ? "/dashboard/affiliate/portal" : "/dashboard/affiliate/apply"} />
                )}
                <ValueRow title="Promote build plans" value={promoter} href={isPromoter ? "/dashboard/promoter/portal" : "/dashboard/promoter/apply"} />
              </Group>
            )}
            <button type="button" onClick={() => open("close")} className={`${quietBtn} px-1 !text-slate-400 hover:!text-white`}>
              Close account
            </button>
          </div>
        </div>
      </main>

      {view && (
        <UnsavedContext.Provider value={setUnsaved}>
          <FullView key={view} title={TITLES[view]} onClose={close}>
            {body}
          </FullView>
        </UnsavedContext.Provider>
      )}

      <BottomDrawer isOpen={!!leave} onClose={() => setLeave(null)} title="Leave without saving?">
        <p className="text-slate-300">What you changed here will be lost.</p>
        <div className="mt-4 space-y-2">
          <button type="button" onClick={() => setLeave(null)} className={primaryBtn}>
            Keep editing
          </button>
          <button
            type="button"
            className={secondaryBtn}
            onClick={() => {
              unsaved.current = false;
              const go = leave;
              setLeave(null);
              go?.();
            }}
          >
            Leave without saving
          </button>
        </div>
      </BottomDrawer>

      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex justify-center px-4 md:bottom-8">
        {said && <p className="rounded-full bg-white px-5 py-3 font-bold text-slate-950 shadow-xl">{said}</p>}
      </div>
    </div>
  );
}
