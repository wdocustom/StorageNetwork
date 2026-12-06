"use client";

// /rentals: what a new business keeps. Drag the bookings; every booking
// drops a tote on the shelf. The math: the popular 2–3 bedroom package,
// minus our per-booking fee, minus a first fleet of 30 totes (one full
// set of that package).

import { useState } from "react";
import { INTRO_OFFER, STARTER_PACKAGES, TOTE_BUSINESS_PLANS, TOTE_UNIT_CENTS, feePercent, formatCents, perBookingFeeCents } from "@/lib/tote-business";

const PKG = STARTER_PACKAGES[1]; // "Home": 2–3 bedrooms, 30 totes
const PRICE = PKG.pricing_tiers[0].price_cents; // one week
const FLEET = PKG.tote_count; // 30: one set of the popular package
const TOTE_CENTS = TOTE_UNIT_CENTS;
const STARTUP = FLEET * TOTE_CENTS;
const MAX = 20;

const money = (c: number) => (c < 0 ? `−${formatCents(-c)}` : formatCents(c));

function Tote({ on, i }: { on: boolean; i: number }) {
  return (
    <svg viewBox="0 0 44 36" className={`h-auto w-full ${on ? "es-drop" : ""}`} style={on ? { animationDelay: `${Math.min(i, 3) * 30}ms` } : undefined} aria-hidden>
      {on ? (
        <>
          <path d="M6 10 H38 L35 33 H9 Z" fill="#3B4A60" />
          <path d="M10 15 H34 M10.5 20 H33.5" stroke="#2A374A" strokeWidth="1.5" />
          <rect x="3" y="4" width="38" height="7" rx="2" fill="#FFC42E" />
        </>
      ) : (
        <path d="M6 10 H38 L35 33 H9 Z" fill="none" stroke="#2A3D5E" strokeWidth="1.5" strokeDasharray="3 3" />
      )}
    </svg>
  );
}

export default function EarningsSlider({ introOpen = true }: { introOpen?: boolean }) {
  const [n, setN] = useState(5);
  const [intro, setIntro] = useState(introOpen);
  const revenue = n * PRICE;
  const fee = n * perBookingFeeCents(PRICE, intro);
  const net = revenue - fee - STARTUP;
  const perBookingNet = PRICE - perBookingFeeCents(PRICE, intro);
  const paidOffAt = Math.ceil(STARTUP / perBookingNet);

  const rows: [string, number, string?][] = [
    [`${n} booking${n === 1 ? "" : "s"} × ${formatCents(PRICE)}`, revenue],
    [`Our fee, ${feePercent(intro)}% per booking`, -fee],
    [`${FLEET} totes × ${formatCents(TOTE_CENTS)} + sales tax, one time`, -STARTUP, "startup"],
  ];

  return (
    <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr] lg:items-start">
      <style>{`
        @keyframes esDrop { from { transform: translateY(-14px); opacity: 0 } to { transform: none; opacity: 1 } }
        .es-drop { animation: esDrop .35s cubic-bezier(.3,1.4,.6,1) both }
        @media (prefers-reduced-motion: reduce) { .es-drop { animation: none } }
        .es-range { -webkit-appearance: none; appearance: none; height: 12px; border-radius: 999px; outline: none; cursor: pointer }
        .es-range::-webkit-slider-thumb { -webkit-appearance: none; width: 34px; height: 34px; border-radius: 999px; background: #FFC42E; border: 4px solid #0E1A2B; box-shadow: 0 0 0 2px #FFC42E }
        .es-range::-moz-range-thumb { width: 26px; height: 26px; border-radius: 999px; background: #FFC42E; border: 4px solid #0E1A2B; box-shadow: 0 0 0 2px #FFC42E }
        .es-range:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 6px rgba(255,196,46,.4) }
      `}</style>

      <div>
        <label htmlFor="es-n" className="flex items-baseline justify-between gap-4">
          <span className="text-xl font-bold text-[#C3CEDD]">Bookings</span>
          <span className="text-[56px] font-extrabold leading-none tabular-nums text-white">{n}</span>
        </label>
        <input
          id="es-n"
          type="range"
          min={1}
          max={MAX}
          value={n}
          onChange={(e) => setN(Number(e.target.value))}
          className="es-range mt-4 w-full"
          style={{ background: `linear-gradient(to right, #FFC42E ${((n - 1) / (MAX - 1)) * 100}%, #2A3D5E ${((n - 1) / (MAX - 1)) * 100}%)` }}
          aria-valuetext={`${n} bookings`}
        />
        <div className="mt-4 flex flex-wrap gap-2">
          {[5, 10].map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setN(v)}
              aria-pressed={n === v}
              className={`min-h-11 rounded-xl px-4 text-lg font-extrabold ${n === v ? "bg-[#FFC42E] text-[#0E1A2B]" : "bg-[#15243A] text-white hover:bg-[#1C2F4A]"}`}
            >
              {v} bookings
            </button>
          ))}
        </div>

        {/* One tote on the shelf per booking */}
        <div className="mt-8 grid grid-cols-10 gap-1.5" aria-hidden>
          {Array.from({ length: MAX }, (_, i) => (
            <Tote key={i < n ? `on-${i}` : `off-${i}`} on={i < n} i={i} />
          ))}
        </div>
        <p className="mt-3 text-[#C3CEDD]">
          Each booking: {PKG.description.toLowerCase()}, {PKG.tote_count} totes for a week at {formatCents(PRICE)}.
        </p>
      </div>

      <div className="rounded-2xl bg-white p-5 text-[#0E1A2B] sm:p-6">
        {introOpen && (
          <div className="flex rounded-xl bg-[#EEF1F5] p-1" role="group" aria-label="Fee">
          {[
            [true, `First ${INTRO_OFFER.months} months`],
            [false, "After that"],
          ].map(([v, label]) => (
            <button
              key={String(v)}
              type="button"
              onClick={() => setIntro(v as boolean)}
              aria-pressed={intro === v}
              className={`min-h-11 flex-1 rounded-lg px-3 font-bold ${intro === v ? "bg-[#0E1A2B] text-white" : "text-[#3F5068]"}`}
            >
              {label as string}
            </button>
          ))}
          </div>
        )}
        <dl className="mt-4 divide-y divide-[#E6EAF0]">
          {rows.map(([label, c]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 py-3 text-lg">
              <dt className="text-[#3F5068]">{label}</dt>
              <dd className="font-bold tabular-nums">{money(c)}</dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-4 pt-4">
            <dt className="text-xl font-extrabold">You keep</dt>
            <dd className={`text-[40px] font-extrabold leading-none tabular-nums ${net < 0 ? "text-[#B42318]" : ""}`}>{money(net)}</dd>
          </div>
        </dl>
        <p className="mt-4 rounded-xl bg-[#FFF6DB] p-3 font-semibold">
          {n >= paidOffAt ? `Your totes paid for themselves on booking ${paidOffAt}.` : `Your totes pay for themselves on booking ${paidOffAt}.`} After that, every
          booking puts {formatCents(perBookingNet)} in your pocket.
        </p>
        <p className="mt-3 text-sm text-[#56657B]">
          Before sales tax on the totes, Stripe&apos;s card fee and gas. Rather pay monthly? From {formatCents(Math.min(TOTE_BUSINESS_PLANS.network.priceCents, TOTE_BUSINESS_PLANS.own_brand.priceCents))}/month, with no cut of your
          bookings.
        </p>
      </div>
    </div>
  );
}
