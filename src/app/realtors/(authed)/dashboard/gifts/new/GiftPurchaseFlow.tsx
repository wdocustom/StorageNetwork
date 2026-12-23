"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Loader2,
  MapPin,
  Package as PackageIcon,
  ShieldCheck,
} from "lucide-react";

import {
  createGiftCheckout,
  type ToteRentalPackage,
} from "@/app/actions/realtor-gifts";
import { previewGiftPrices, previewToteGiftDelivery, type GiftPriceOptions } from "@/app/actions/realtor-tote-delivery";

// ═══════════════════════════════════════════════════════════════════════════
// GiftPurchaseFlow — client component
//
// 1. Where it's going (ZIP): finds the local tote rental business that
//    delivers there and its prices (its own price plus 15%)
// 2. Size and rental length, priced for that address
// 3. Recipient details
// Submit → createGiftCheckout (charged the price shown) → Stripe.
// ═══════════════════════════════════════════════════════════════════════════

interface Props {
  packages: ToteRentalPackage[];
  /** The local business the realtor came from (/realtors?from=<slug>) */
  fromSlug?: string | null;
}

const usd = (c: number) => `$${(c / 100).toFixed(0)}`;

export function GiftPurchaseFlow({ packages, fromSlug = null }: Props) {
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(
    packages[1]?.id ?? packages[0]?.id ?? null
  );

  const selectedPackage = useMemo(
    () => packages.find((p) => p.id === selectedPackageId) || null,
    [packages, selectedPackageId]
  );

  const [durationDays, setDurationDays] = useState<number>(
    selectedPackage?.pricing_tiers[1]?.duration_days ??
      selectedPackage?.pricing_tiers[0]?.duration_days ??
      14
  );

  const selectedTier = useMemo(() => {
    if (!selectedPackage) return null;
    return (
      selectedPackage.pricing_tiers.find((t) => t.duration_days === durationDays) ||
      selectedPackage.pricing_tiers[0] ||
      null
    );
  }, [selectedPackage, durationDays]);

  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [propertyAddress, setPropertyAddress] = useState("");
  const [propertyZip, setPropertyZip] = useState("");
  const [personalMessage, setPersonalMessage] = useState("");

  // Pickup defaults to the delivery address. Realtors flip the checkbox
  // when the totes need to be retrieved somewhere else (e.g. recipient is
  // moving to a different city than the one we deliver to).
  const [pickupDifferent, setPickupDifferent] = useState(false);
  const [pickupAddress, setPickupAddress] = useState("");
  const [pickupZip, setPickupZip] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Prices at this address, for every size and length, from the business that delivers there
  const [local, setLocal] = useState<GiftPriceOptions | null>(null);
  const priceOf = (totes: number, days: number) => local?.prices[`${totes}-${days}`] ?? null;
  const zipReady = /^\d{5}$/.test(propertyZip.trim());
  const pickupKey = pickupDifferent && /^\d{5}$/.test(pickupZip.trim()) ? pickupZip.trim() : "";
  useEffect(() => {
    const zip = propertyZip.trim();
    if (!/^\d{5}$/.test(zip)) {
      setLocal(null);
      return;
    }
    let cancelled = false;
    const options = packages.flatMap((p) => p.pricing_tiers.map((t) => ({ totes: p.tote_count, days: t.duration_days })));
    const handle = window.setTimeout(async () => {
      const r = await previewGiftPrices({ deliveryZip: zip, pickupZip: pickupKey || null, preferSlug: fromSlug, options }).catch(() => null);
      if (!cancelled) setLocal(r);
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [propertyZip, pickupKey, packages, fromSlug]);
  const selectedPrice = selectedPackage && selectedTier ? priceOf(selectedPackage.tote_count, selectedTier.duration_days) : null;

  // ── Coverage gates ───────────────────────────────────────────────────
  // Quick-send refuses ZIPs where no tote-fulfillment installer covers the
  // area. When a different pickup ZIP is supplied, BOTH ZIPs must be
  // covered (the assignment query insists on a single installer who can
  // hit both stops). We check each ZIP independently here for the UI;
  // findEligibleInstaller enforces the "same installer for both" rule.
  type CoverageStatus = "idle" | "checking" | "covered" | "no_coverage";
  const [coverageStatus, setCoverageStatus] = useState<CoverageStatus>("idle");
  const [coverageMessage, setCoverageMessage] = useState<string | null>(null);
  const [pickupCoverageStatus, setPickupCoverageStatus] = useState<CoverageStatus>("idle");
  const [pickupCoverageMessage, setPickupCoverageMessage] = useState<string | null>(null);

  useEffect(() => {
    const zipTrimmed = propertyZip.trim();
    if (!/^\d{5}$/.test(zipTrimmed)) {
      setCoverageStatus("idle");
      setCoverageMessage(null);
      return;
    }

    let cancelled = false;
    setCoverageStatus("checking");
    setCoverageMessage(null);

    const handle = window.setTimeout(async () => {
      try {
        const preview = await previewToteGiftDelivery({ deliveryZip: zipTrimmed });
        if (cancelled) return;
        if (preview.tier === "no_coverage") {
          setCoverageStatus("no_coverage");
          setCoverageMessage(preview.message);
        } else {
          setCoverageStatus("covered");
          setCoverageMessage(null);
        }
      } catch {
        if (cancelled) return;
        // Network hiccup — treat as unknown rather than blocking; the server
        // action will re-check on submit and reject if it's truly uncovered.
        setCoverageStatus("idle");
        setCoverageMessage(null);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [propertyZip]);

  useEffect(() => {
    if (!pickupDifferent) {
      setPickupCoverageStatus("idle");
      setPickupCoverageMessage(null);
      return;
    }
    const zipTrimmed = pickupZip.trim();
    if (!/^\d{5}$/.test(zipTrimmed)) {
      setPickupCoverageStatus("idle");
      setPickupCoverageMessage(null);
      return;
    }

    let cancelled = false;
    setPickupCoverageStatus("checking");
    setPickupCoverageMessage(null);

    const handle = window.setTimeout(async () => {
      try {
        const preview = await previewToteGiftDelivery({ deliveryZip: zipTrimmed });
        if (cancelled) return;
        if (preview.tier === "no_coverage") {
          setPickupCoverageStatus("no_coverage");
          setPickupCoverageMessage(preview.message);
        } else {
          setPickupCoverageStatus("covered");
          setPickupCoverageMessage(null);
        }
      } catch {
        if (cancelled) return;
        setPickupCoverageStatus("idle");
        setPickupCoverageMessage(null);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [pickupDifferent, pickupZip]);

  function selectPackage(id: string) {
    setSelectedPackageId(id);
    const pkg = packages.find((p) => p.id === id);
    // Snap to the closest available duration in the new package's tiers.
    if (pkg && !pkg.pricing_tiers.some((t) => t.duration_days === durationDays)) {
      setDurationDays(pkg.pricing_tiers[0]?.duration_days ?? 14);
    }
  }

  async function handleSubmit() {
    setError("");
    if (!selectedPackage || !selectedTier) {
      setError("Pick a package first.");
      return;
    }
    if (!recipientName.trim() || !recipientEmail.trim()) {
      setError("Recipient name and email are required.");
      return;
    }
    if (!/^\d{5}$/.test(propertyZip.trim())) {
      setError("A 5-digit property ZIP is required so we can confirm delivery coverage.");
      return;
    }
    if (coverageStatus === "no_coverage") {
      setError(coverageMessage ?? "No local tote rental business delivers to that ZIP yet.");
      return;
    }
    if (selectedPrice == null) {
      setError("That size isn't available at this address. Pick another size or length.");
      return;
    }
    if (pickupDifferent) {
      if (!/^\d{5}$/.test(pickupZip.trim())) {
        setError("Enter a 5-digit pickup ZIP, or uncheck the different-pickup box.");
        return;
      }
      if (pickupCoverageStatus === "no_coverage") {
        setError(pickupCoverageMessage ?? "No local tote rental business covers that pickup ZIP yet.");
        return;
      }
    }

    setLoading(true);
    const result = await createGiftCheckout({
      packageId: selectedPackage.id,
      durationDays: selectedTier.duration_days,
      recipientName: recipientName.trim(),
      recipientEmail: recipientEmail.trim(),
      recipientPhone: recipientPhone.trim() || undefined,
      propertyAddress: propertyAddress.trim() || undefined,
      propertyZip: propertyZip.trim() || undefined,
      pickupAddress: pickupDifferent ? pickupAddress.trim() || undefined : undefined,
      pickupZip: pickupDifferent ? pickupZip.trim() || undefined : undefined,
      personalMessage: personalMessage.trim() || undefined,
      fromSlug: local?.business?.slug ?? fromSlug,
    });

    if (result.success && result.url) {
      window.location.href = result.url;
    } else {
      setError(result.error || "Couldn't start checkout. Please try again.");
      setLoading(false);
    }
  }

  if (packages.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-8 text-center">
        <p className="text-stone-300">
          No packages are available right now. Check back shortly.
        </p>
      </div>
    );
  }

  const head = "mb-4 text-sm font-bold text-stone-300";
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_380px]">
      <div className="space-y-10">
        {/* 1. Where it's going: the price depends on the local business there */}
        <section>
          <h2 className={head}>1. Where are they moving from?</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Property ZIP" value={propertyZip} onChange={(v) => setPropertyZip(v.replace(/\D/g, "").slice(0, 5))} placeholder="62704" maxLength={5} required />
            <TextField label="Property address (optional)" value={propertyAddress} onChange={setPropertyAddress} placeholder="123 Main St, Springfield" />
          </div>
          <div className="mt-3">
            <CoverageStatusPill status={coverageStatus} message={coverageMessage} business={local?.business?.name ?? null} />
          </div>
          <div className="mt-4">
            <label className="flex items-start gap-2.5 text-sm text-stone-300">
              <input
                type="checkbox"
                checked={pickupDifferent}
                onChange={(e) => setPickupDifferent(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-700 bg-slate-950 text-yellow-400 focus:ring-yellow-400/30"
              />
              <span className="leading-relaxed">
                Pick the totes up somewhere else
                <span className="block text-xs text-stone-500">For a move to a new address in the same area: dropped off at the old place, picked up at the new one.</span>
              </span>
            </label>
          </div>
          {pickupDifferent && (
            <div className="mt-3 grid gap-3 rounded-xl border border-slate-800 bg-slate-900/40 p-4 sm:grid-cols-2">
              <TextField label="Pickup ZIP" value={pickupZip} onChange={(v) => setPickupZip(v.replace(/\D/g, "").slice(0, 5))} placeholder="62705" maxLength={5} required />
              <TextField label="Pickup address (optional)" value={pickupAddress} onChange={setPickupAddress} placeholder="456 Other St, Other City" />
              <div className="sm:col-span-2">
                <CoverageStatusPill status={pickupCoverageStatus} message={pickupCoverageMessage} business={null} />
              </div>
            </div>
          )}
        </section>

        {/* 2. Size and length, priced at this address */}
        <section>
          <h2 className={head}>2. How many totes?</h2>
          {!zipReady && <p className="mb-3 text-sm text-stone-400">Enter the ZIP above to see prices from the local business that delivers there.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {packages.map((pkg) => {
              const prices = pkg.pricing_tiers.map((t) => priceOf(pkg.tote_count, t.duration_days)).filter((x): x is number => x != null);
              const from = prices.length ? Math.min(...prices) : null;
              const isSelected = selectedPackageId === pkg.id;
              return (
                <button
                  key={pkg.id}
                  type="button"
                  onClick={() => selectPackage(pkg.id)}
                  className={`relative flex flex-col rounded-2xl border p-5 text-left ${
                    isSelected ? "border-yellow-400/60 bg-yellow-400/5" : "border-slate-800 bg-slate-900/40 hover:border-slate-700"
                  }`}
                >
                  {isSelected && (
                    <span className="absolute right-4 top-4 flex h-6 w-6 items-center justify-center rounded-full bg-yellow-400 text-slate-950">
                      <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    </span>
                  )}
                  <div className="mb-1 flex items-center gap-2">
                    <PackageIcon className={`h-4 w-4 ${isSelected ? "text-yellow-400" : "text-stone-500"}`} />
                    <p className="text-base font-bold">{pkg.tote_count} totes</p>
                  </div>
                  <p className="mb-3 text-sm text-stone-400">{pkg.best_for}</p>
                  <p className="text-sm text-stone-300">{from != null ? `From ${usd(from)}` : zipReady && local ? "Not offered here" : "\u00a0"}</p>
                </button>
              );
            })}
          </div>
          {selectedPackage && (
            <div className="mt-5">
              <p className="mb-2 text-sm text-stone-400">For how long?</p>
              <div className="flex flex-wrap gap-2">
                {selectedPackage.pricing_tiers.map((tier) => {
                  const isSelected = durationDays === tier.duration_days;
                  const p = priceOf(selectedPackage.tote_count, tier.duration_days);
                  return (
                    <button
                      key={tier.duration_days}
                      type="button"
                      onClick={() => setDurationDays(tier.duration_days)}
                      className={`rounded-xl border px-5 py-3 text-sm font-semibold ${
                        isSelected ? "border-yellow-400/60 bg-yellow-400/10 text-yellow-300" : "border-slate-800 bg-slate-900/40 text-stone-300 hover:border-slate-700"
                      }`}
                    >
                      {tier.duration_days === 7 ? "1 week" : tier.duration_days === 14 ? "2 weeks" : `${tier.duration_days} days`}
                      {p != null && <span className={isSelected ? "text-white" : "text-stone-400"}> · {usd(p)}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* 3. Who it's for */}
        <section>
          <h2 className={head}>3. Who is it for?</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Their name" value={recipientName} onChange={setRecipientName} placeholder="Jane Doe" />
            <TextField label="Their email" value={recipientEmail} onChange={setRecipientEmail} placeholder="jane@example.com" type="email" />
            <TextField label="Their phone (optional)" value={recipientPhone} onChange={setRecipientPhone} placeholder="(555) 555-0123" type="tel" className="sm:col-span-2" />
          </div>
          <div className="mt-3">
            <label className="mb-1.5 block text-xs font-medium text-stone-400">Your note (optional)</label>
            <textarea
              value={personalMessage}
              onChange={(e) => setPersonalMessage(e.target.value)}
              maxLength={400}
              rows={3}
              placeholder="Congrats on the new place! Couldn't be happier for you."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white placeholder:text-stone-500 focus:border-yellow-400/50 focus:outline-none focus:ring-1 focus:ring-yellow-400/30"
            />
            <p className="mt-1 text-xs text-stone-500">Shown on their gift email and gift page. {personalMessage.length}/400</p>
          </div>
        </section>
      </div>

      {/* Summary and checkout */}
      <aside className="lg:sticky lg:top-10 lg:self-start">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
          <p className="mb-4 text-sm font-bold text-yellow-400">Your gift</p>
          {selectedPackage && selectedTier ? (
            <>
              <p className="mb-1 text-lg font-bold">
                {selectedPackage.tote_count} totes for {selectedTier.duration_days === 7 ? "1 week" : selectedTier.duration_days === 14 ? "2 weeks" : `${selectedTier.duration_days} days`}
              </p>
              <ul className="mb-6 mt-4 space-y-2">
                {[
                  `${selectedPackage.tote_count} sturdy, reusable moving totes`,
                  "Dropped off before the move, picked up after",
                  local?.business ? `Delivered by ${local.business.name}, a local tote rental` : "Delivered by a local tote rental business",
                  "Your name and note on their gift email and page",
                ].map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm text-stone-300">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-yellow-400" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <div className="mb-6 flex items-end justify-between border-t border-slate-800 pt-4">
                <span className="text-sm text-stone-400">Total</span>
                <span className="text-3xl font-black text-white">{selectedPrice != null ? usd(selectedPrice) : "—"}</span>
              </div>
              {!zipReady && <p className="mb-4 text-sm text-stone-400">Enter the ZIP to see the price there.</p>}
              {error && <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}
              <button
                onClick={handleSubmit}
                disabled={
                  loading ||
                  selectedPrice == null ||
                  coverageStatus === "no_coverage" ||
                  coverageStatus === "checking" ||
                  (pickupDifferent && (pickupCoverageStatus === "no_coverage" || pickupCoverageStatus === "checking"))
                }
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 px-6 py-3 text-base font-bold text-slate-950 hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Opening checkout
                  </>
                ) : (
                  <>Pay and send the gift</>
                )}
              </button>
              <div className="mt-4 flex items-start gap-2 text-xs text-stone-500">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-stone-500" />
                <span>Secure checkout with Stripe. They get the gift link by email as soon as you pay. Cancel any time before it&apos;s scheduled for a full refund.</span>
              </div>
            </>
          ) : (
            <p className="text-sm text-stone-400">Pick a size to see the price.</p>
          )}
        </div>
      </aside>
    </div>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  maxLength?: number;
  className?: string;
  required?: boolean;
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  maxLength,
  className = "",
  required,
}: TextFieldProps) {
  return (
    <div className={className}>
      <label className="mb-1.5 block text-xs font-medium text-stone-400">
        {label}
        {required && <span className="ml-1 text-amber-400">*</span>}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        required={required}
        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder:text-stone-500 focus:border-yellow-400/50 focus:outline-none focus:ring-1 focus:ring-yellow-400/30"
      />
    </div>
  );
}

// ── Coverage status pill ──────────────────────────────────────────────────
// Renders the live ZIP-coverage state under the recipient form. Stays
// silent until a 5-digit ZIP has been entered; turns into a hard warning
// when no installer covers the area.
function CoverageStatusPill({
  status,
  message,
  business,
}: {
  status: "idle" | "checking" | "covered" | "no_coverage";
  message: string | null;
  business: string | null;
}) {
  if (status === "idle") return null;

  if (status === "checking") {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-slate-700 bg-slate-900/40 p-3 text-xs text-stone-300">
        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-stone-400" />
        <span className="leading-relaxed">Finding the local tote rental there</span>
      </div>
    );
  }

  if (status === "covered") {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-emerald-400/40 bg-emerald-400/5 p-3 text-xs text-emerald-200">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
        <span className="leading-relaxed">{business ? `${business} delivers here. Delivery and pickup are included.` : "A local tote rental delivers here. Delivery and pickup are included."}</span>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2 rounded-xl border border-amber-400/40 bg-amber-400/5 p-3 text-xs text-amber-100">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
      <span className="leading-relaxed">
        {message ?? "No local tote rental business delivers to that ZIP yet."}
      </span>
    </div>
  );
}
