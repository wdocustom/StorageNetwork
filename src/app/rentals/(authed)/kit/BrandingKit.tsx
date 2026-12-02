"use client";

// The branding kit: print-ready sheets generated from the business's own
// details. Print (or "Save as PDF") from the browser at 100% scale.
//   Flyer            letter page with the booking-site QR
//   Tote labels      Avery 5163 / 8163 (4" × 2", 10 per sheet): "rent these totes"
//   Tote QR labels   same sheet, one per tote with its own code (tote manager on)

import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "react-qr-code";
import { ArrowLeft, Printer } from "lucide-react";
import { NETWORK_BRAND, brandInk, type ToteBusinessPlan } from "@/lib/tote-business";
import { formatToteCode, toteQrUrl } from "@/lib/tote-codes";

export type KitBrand = {
  plan: ToteBusinessPlan;
  name: string;
  city: string;
  logoUrl: string | null;
  color: string;
  phone: string | null;
  bookingUrl: string;
};

type Sheet = "flyer" | "labels" | "totes";

/** Logo or the Storage Network wordmark + city, on its brand color. */
function BrandMark({ brand, size }: { brand: KitBrand; size: "lg" | "sm" }) {
  const lg = size === "lg";
  if (brand.plan === "network") {
    return (
      <div className="flex items-center gap-[0.12in]" style={{ background: NETWORK_BRAND.navy, padding: lg ? "0.2in 0.3in" : "0.06in 0.1in", borderRadius: lg ? "0.15in" : "0.06in" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand-wordmark.png" alt="Storage Network" style={{ height: lg ? "0.8in" : "0.3in", width: "auto" }} />
        {brand.city && (
          <span
            className="rounded-full font-extrabold"
            style={{ background: NETWORK_BRAND.color, color: NETWORK_BRAND.navy, fontSize: lg ? "22pt" : "8pt", padding: lg ? "0.05in 0.2in" : "0.01in 0.07in" }}
          >
            {brand.city}
          </span>
        )}
      </div>
    );
  }
  return (
    <div className="flex items-center" style={{ gap: lg ? "0.2in" : "0.07in" }}>
      {brand.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logoUrl} alt="" style={{ height: lg ? "1in" : "0.35in", width: "auto", maxWidth: lg ? "2.5in" : "0.9in", objectFit: "contain" }} />
      ) : (
        <span
          className="flex items-center justify-center rounded-lg font-black"
          style={{ background: brand.color, color: brandInk(brand.color), width: lg ? "0.9in" : "0.32in", height: lg ? "0.9in" : "0.32in", fontSize: lg ? "40pt" : "14pt" }}
        >
          {brand.name.charAt(0).toUpperCase()}
        </span>
      )}
      <span className="font-extrabold leading-tight" style={{ fontSize: lg ? "26pt" : "10pt" }}>
        {brand.name}
      </span>
    </div>
  );
}

const pretty = (url: string) => url.replace(/^https?:\/\//, "");

export function Flyer({ brand }: { brand: KitBrand }) {
  return (
    <section className="kit-page flex flex-col" style={{ padding: "0.6in" }}>
      <BrandMark brand={brand} size="lg" />
      <h1 className="mt-[0.5in] font-black leading-[1.05]" style={{ fontSize: "46pt" }}>
        Moving totes, delivered{brand.city ? ` across ${brand.city}` : ""}.
      </h1>
      <p className="mt-[0.2in]" style={{ fontSize: "17pt" }}>
        Sturdy, stackable totes dropped at your door and picked up when you&apos;re done. No boxes, no tape.
      </p>
      <ol className="mt-[0.35in] space-y-[0.12in]" style={{ fontSize: "16pt" }}>
        {["Pick a package and your dates", "We drop off your totes", "Pack, move, unpack", "We pick them up, empty"].map((t, i) => (
          <li key={t} className="flex items-center gap-[0.15in]">
            <span
              className="flex shrink-0 items-center justify-center rounded-full font-extrabold"
              style={{ width: "0.42in", height: "0.42in", background: brand.plan === "network" ? NETWORK_BRAND.color : brand.color, color: brand.plan === "network" ? NETWORK_BRAND.navy : brandInk(brand.color) }}
            >
              {i + 1}
            </span>
            {t}
          </li>
        ))}
      </ol>
      <div className="mt-auto flex items-end justify-between gap-[0.4in]">
        <div>
          <p className="font-extrabold" style={{ fontSize: "20pt" }}>
            Book online
          </p>
          <p className="font-bold" style={{ fontSize: "16pt" }}>
            {pretty(brand.bookingUrl)}
          </p>
          {brand.phone && <p style={{ fontSize: "16pt" }}>or call {brand.phone}</p>}
        </div>
        <div style={{ width: "2.6in" }}>
          <QRCode value={brand.bookingUrl} size={512} level="M" style={{ width: "100%", height: "auto" }} />
          <p className="mt-[0.05in] text-center font-bold" style={{ fontSize: "11pt" }}>
            Scan to book
          </p>
        </div>
      </div>
    </section>
  );
}

/** Avery 5163 / 8163: 2 × 5 labels, 4" × 2", 0.5" top margin, 0.156" sides, 0.188" column gap. */
function LabelSheet({ children }: { children: React.ReactNode[] }) {
  return (
    <section
      className="kit-page grid content-start"
      style={{ padding: "0.5in 0.156in", gridTemplateColumns: "4in 4in", gridAutoRows: "2in", columnGap: "0.188in" }}
    >
      {children}
    </section>
  );
}

export function RentLabel({ brand }: { brand: KitBrand }) {
  return (
    <div className="kit-label flex items-center gap-[0.12in]" style={{ padding: "0.15in 0.2in" }}>
      <div className="min-w-0 flex-1">
        <BrandMark brand={brand} size="sm" />
        <p className="mt-[0.08in] font-extrabold leading-tight" style={{ fontSize: "12pt" }}>
          Rent these totes
        </p>
        <p className="font-semibold leading-tight" style={{ fontSize: "8.5pt" }}>
          {pretty(brand.bookingUrl)}
        </p>
      </div>
      <div style={{ width: "1.35in" }}>
        <QRCode value={brand.bookingUrl} size={256} level="M" style={{ width: "100%", height: "auto" }} />
      </div>
    </div>
  );
}

function ToteLabel({ brand, code, label, appUrl }: { brand: KitBrand; code: string; label: string | null; appUrl: string }) {
  return (
    <div className="kit-label flex items-center gap-[0.12in]" style={{ padding: "0.12in 0.18in" }}>
      <div style={{ width: "1.6in" }}>
        <QRCode value={toteQrUrl(code, appUrl)} size={256} level="M" style={{ width: "100%", height: "auto" }} />
      </div>
      <div className="min-w-0 flex-1">
        <BrandMark brand={brand} size="sm" />
        <p className="mt-[0.06in] font-mono font-black tracking-wider" style={{ fontSize: "17pt" }}>
          {formatToteCode(code)}
        </p>
        {label && (
          <p className="truncate font-semibold" style={{ fontSize: "8pt" }}>
            {label}
          </p>
        )}
        <p className="leading-tight" style={{ fontSize: "7.5pt" }}>
          Scan to track what&apos;s inside
        </p>
      </div>
    </div>
  );
}

function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

export default function BrandingKit({
  brand,
  totes,
  appUrl,
}: {
  brand: KitBrand;
  /** The business's totes (tote manager on), else null */
  totes: { code: string; label: string | null }[] | null;
  appUrl: string;
}) {
  const [sheet, setSheet] = useState<Sheet>("flyer");
  // ?sheet=totes from the tote manager's "Print labels"
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("sheet");
    if (q === "labels" || (q === "totes" && totes)) setSheet(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Per-tote QR labels come with the tote manager; without it the kit is
  // the flyer and the branded labels.
  const tabs: [Sheet, string][] = [
    ["flyer", "Flyer"],
    ["labels", "Tote labels"],
    ...(totes ? ([["totes", "Tote QR labels"]] as [Sheet, string][]) : []),
  ];

  return (
    <div className="kit-root min-h-screen bg-slate-200 text-slate-900">
      <style>{`
        .kit-page { width: 8.5in; height: 11in; background: #fff; box-sizing: border-box; overflow: hidden; margin: 0 auto 0.4in; box-shadow: 0 4px 20px rgba(15,23,42,.15); }
        .kit-label { box-sizing: border-box; outline: 1px dashed #CBD5E1; overflow: hidden; }
        .kit-preview { transform-origin: top center; }
        @media (max-width: 860px) { .kit-preview { zoom: 0.42; } }
        @page { size: letter; margin: 0; }
        @media print {
          html, body { background: #fff !important; height: auto !important; min-height: 0 !important; margin: 0 !important; }
          .kit-root { min-height: 0 !important; background: #fff !important; }
          .kit-chrome { display: none !important; }
          .kit-preview { zoom: 1 !important; padding: 0 !important; }
          .kit-page { margin: 0; box-shadow: none; break-after: page; height: 10.99in; }
          .kit-page:last-child { break-after: auto; }
          .kit-label { outline: none; }
        }
      `}</style>

      <div className="kit-chrome sticky top-0 z-10 border-b border-slate-300 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3">
          <Link href="/rentals/dashboard" className="flex items-center gap-1 text-sm font-semibold text-slate-600 hover:text-slate-900">
            <ArrowLeft className="h-4 w-4" /> Dashboard
          </Link>
          <p className="text-lg font-extrabold">Branding kit</p>
          <nav className="flex gap-1 rounded-xl bg-slate-100 p-1" aria-label="Kit sheets">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSheet(id)}
                aria-current={sheet === id ? "page" : undefined}
                className={`rounded-lg px-3 py-1.5 text-sm font-bold ${sheet === id ? "bg-white shadow" : "text-slate-500 hover:text-slate-900"}`}
              >
                {label}
              </button>
            ))}
          </nav>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={sheet === "totes" && (!totes || totes.length === 0)}
            className="ml-auto flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-40"
          >
            <Printer className="h-4 w-4" /> Print or save PDF
          </button>
        </div>
        <p className="mx-auto max-w-5xl px-4 pb-3 text-sm text-slate-600">
          {sheet === "flyer"
            ? "A letter-size flyer with your booking QR code."
            : "Prints on Avery 5163 / 8163 sheets (4″ × 2″, 10 per sheet). Print at 100% scale, no margins."}
        </p>
      </div>

      <div className="kit-preview py-6">
        {sheet === "flyer" && <Flyer brand={brand} />}
        {sheet === "labels" && <LabelSheet>{Array.from({ length: 10 }, (_, i) => <RentLabel key={i} brand={brand} />)}</LabelSheet>}
        {sheet === "totes" &&
          (!totes ? (
            <div className="kit-chrome mx-auto max-w-md rounded-2xl bg-white p-6 text-center">
              <p className="text-lg font-extrabold">QR labels for every tote</p>
              <p className="mt-2 text-slate-600">Turn on the tote manager to give each tote its own code and print its label here.</p>
              <Link href="/rentals/dashboard?tab=totes" className="mt-4 inline-block rounded-xl bg-slate-900 px-4 py-2.5 font-bold text-white">
                Open the Totes tab
              </Link>
            </div>
          ) : totes.length === 0 ? (
            <div className="kit-chrome mx-auto max-w-md rounded-2xl bg-white p-6 text-center">
              <p className="text-lg font-extrabold">No totes yet</p>
              <p className="mt-2 text-slate-600">Add totes in the Totes tab, then print their labels here.</p>
            </div>
          ) : (
            chunk(totes, 10).map((page, i) => (
              <LabelSheet key={i}>
                {page.map((t) => (
                  <ToteLabel key={t.code} brand={brand} code={t.code} label={t.label} appUrl={appUrl} />
                ))}
              </LabelSheet>
            ))
          ))}
      </div>
    </div>
  );
}
