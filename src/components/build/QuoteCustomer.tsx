"use client";

// Who the quote is for. Name and ZIP are all it takes; an email sends it for
// them, a phone number lets the installer text the link.

import { useState } from "react";
import { Check, Loader2, Plus } from "lucide-react";
import type { DeliveryFeeResult } from "@/app/actions/delivery-fee";
import { CurrencySymbol } from "@/components/currency/CurrencyContext";
import { POSTAL_INPUT_MAX_LENGTH, sanitizePostalInput } from "@/lib/geo/postal";

export type ZipCheckStatus = "idle" | "checking" | "in_area" | "referral" | "waitlist";

export interface QuoteCustomerFields {
  name: string;
  email: string;
  phone: string;
  zip: string;
  code: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
}

const field = "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-base text-white outline-none placeholder:text-slate-500 focus:border-yellow-400";

export default function QuoteCustomer({
  value: v,
  onChange,
  zipStatus,
  coveringName,
  delivery,
  editing,
}: {
  value: QuoteCustomerFields;
  onChange: (f: Partial<QuoteCustomerFields>) => void;
  zipStatus: ZipCheckStatus;
  coveringName: string;
  delivery: DeliveryFeeResult | null;
  /** A saved quote: only what changes its price */
  editing: boolean;
}) {
  const [address, setAddress] = useState(false);
  const [code, setCode] = useState(false);
  const showAddress = address || !!v.line1;
  const showCode = code || !!v.code;
  const text = (k: keyof QuoteCustomerFields, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-slate-300">{label}</span>
      <input type="text" autoComplete="off" {...props} value={v[k]} onChange={(e) => onChange({ [k]: k === "code" ? e.target.value.toUpperCase() : e.target.value })} className={field} />
    </label>
  );

  return (
    <div className="space-y-4">
      {!editing && text("name", "Customer's name", { placeholder: "Jordan Ellis" })}
      <div>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-slate-300">ZIP or postal code</span>
          <input value={v.zip} onChange={(e) => onChange({ zip: sanitizePostalInput(e.target.value) })} autoComplete="off" placeholder="68102" maxLength={POSTAL_INPUT_MAX_LENGTH} className={`${field} max-w-40`} />
        </label>
        <div className="mt-1.5 text-sm empty:hidden" role="status">
          {zipStatus === "checking" && (
            <p className="flex items-center gap-1.5 text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Checking your service area
            </p>
          )}
          {zipStatus === "in_area" && (
            <p className="flex items-center gap-1.5 text-emerald-300">
              <Check className="h-4 w-4" aria-hidden /> In your area
              {delivery?.applicable &&
                (delivery.fee > 0 ? (
                  <span>
                    , <CurrencySymbol />
                    {delivery.fee} delivery for {delivery.distance} miles
                  </span>
                ) : (
                  <span>, {delivery.distance} miles, free delivery</span>
                ))}
            </p>
          )}
          {zipStatus === "referral" && (
            <p className="rounded-xl bg-amber-400/10 p-3 text-amber-100">
              <b>Outside your area.</b> {coveringName} covers it, so the quote goes to them. You earn 30% of the deposit (at least <CurrencySymbol />
              15) if it books.
            </p>
          )}
          {zipStatus === "waitlist" && (
            <p className="rounded-xl bg-amber-400/10 p-3 text-amber-100">
              <b>Nobody covers this area yet.</b> We&apos;ll put your customer on the waitlist and email them when someone does. You still get the referral.
            </p>
          )}
        </div>
      </div>

      {!editing && (
        <>
          {text("email", zipStatus === "waitlist" ? "Email" : "Email (optional)", { type: "email", placeholder: "jordan@example.com" })}
          {text("phone", "Phone (optional)", { type: "tel", placeholder: "(555) 010-0199" })}
          {showAddress && (
            <fieldset className="space-y-2">
              <legend className="mb-1.5 text-sm font-semibold text-slate-300">Install address</legend>
              <input aria-label="Street address" placeholder="Street address" value={v.line1} onChange={(e) => onChange({ line1: e.target.value })} className={field} />
              <input aria-label="Apartment or suite" placeholder="Apartment or suite" value={v.line2} onChange={(e) => onChange({ line2: e.target.value })} className={field} />
              <div className="flex gap-2">
                <input aria-label="City" placeholder="City" value={v.city} onChange={(e) => onChange({ city: e.target.value })} className={field} />
                <input aria-label="State" placeholder="State" maxLength={2} value={v.state} onChange={(e) => onChange({ state: e.target.value.toUpperCase() })} className={`${field} max-w-20`} />
              </div>
            </fieldset>
          )}
        </>
      )}
      {showCode && (
        <div>
          {text("code", "Discount code", { placeholder: "SPRING25" })}
          <p className="mt-1.5 text-sm text-slate-400">Comes off when they pay. Codes are set up in Settings, under Pricing.</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {!editing && !showAddress && <AddButton onClick={() => setAddress(true)}>Address</AddButton>}
        {!showCode && <AddButton onClick={() => setCode(true)}>Discount code</AddButton>}
      </div>
    </div>
  );
}

const AddButton = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => (
  <button type="button" onClick={onClick} className="flex min-h-11 items-center gap-1.5 rounded-lg bg-slate-800 px-3.5 text-sm font-semibold text-white hover:bg-slate-700">
    <Plus className="h-4 w-4 text-yellow-400" aria-hidden /> {children}
  </button>
);
