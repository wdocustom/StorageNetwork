"use client";

// The branding kit: print-ready sheets generated from the business's own
// details. Print (or "Save as PDF") from the browser at 100% scale.
//   Flyer            letter page with the booking-site QR
//   Tote labels      "rent these totes", on the Avery sheet picked in the
//                    dropdown (lib/avery-labels; 4" × 2" 5163 by default)
//   Tote QR labels   same sheets, one per tote with its own code (tote manager on)

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import QRCode from "react-qr-code";
import { ArrowLeft, Printer } from "lucide-react";
import { NETWORK_BRAND, brandInk, type ToteBusinessPlan } from "@/lib/tote-business";
import { formatToteCode, toteQrUrl } from "@/lib/tote-codes";
import { AVERY_TEMPLATES, DEFAULT_AVERY, averyLabel, averyTemplate, perSheet, type AveryTemplate } from "@/lib/avery-labels";

const AVERY_KEY = "sn-kit-avery";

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

/** Logo or the Storage Network wordmark + city, on its brand color. `size` is the mark's height in inches. */
function BrandMark({ brand, size }: { brand: KitBrand; size: "lg" | "sm" | number }) {
  const h = size === "lg" ? 1 : size === "sm" ? 0.35 : size;
  const lg = h >= 0.8;
  if (brand.plan === "network") {
    const wm = h * 0.82;
    return (
      <div className="flex items-center" style={{ gap: `${h * 0.12}in`, background: NETWORK_BRAND.navy, padding: `${h * 0.18}in ${h * 0.28}in`, borderRadius: `${h * (lg ? 0.15 : 0.17)}in`, width: "fit-content" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand-wordmark.png" alt="Storage Network" style={{ height: `${wm}in`, width: "auto" }} />
        {brand.city && (
          <span className="whitespace-nowrap rounded-full font-extrabold" style={{ background: NETWORK_BRAND.color, color: NETWORK_BRAND.navy, fontSize: `${h * 23}pt`, padding: `${h * 0.04}in ${h * 0.2}in` }}>
            {brand.city}
          </span>
        )}
      </div>
    );
  }
  return (
    <div className="flex min-w-0 items-center" style={{ gap: `${h * 0.2}in` }}>
      {brand.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logoUrl} alt="" style={{ height: `${h}in`, width: "auto", maxWidth: `${h * 2.6}in`, objectFit: "contain" }} />
      ) : (
        <span className="flex shrink-0 items-center justify-center rounded-lg font-black" style={{ background: brand.color, color: brandInk(brand.color), width: `${h * 0.9}in`, height: `${h * 0.9}in`, fontSize: `${h * 40}pt` }}>
          {brand.name.charAt(0).toUpperCase()}
        </span>
      )}
      <span className="min-w-0 font-extrabold leading-tight" style={{ fontSize: `${Math.max(7, h * 27)}pt` }}>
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

/** One page of labels laid out to an Avery template. */
function LabelSheet({ t, children }: { t: AveryTemplate; children: React.ReactNode[] }) {
  return (
    <section
      className="kit-page grid content-start"
      style={{
        padding: `${t.top}in ${t.left}in`,
        gridTemplateColumns: `repeat(${t.cols}, ${t.w}in)`,
        gridAutoRows: `${t.h}in`,
        columnGap: `${t.colGap}in`,
        rowGap: `${t.rowGap}in`,
      }}
    >
      {children}
    </section>
  );
}

/**
 * How a label lays out at its size. Wide labels put the QR beside the text;
 * squarer and taller ones stack mark, text and a big QR. Everything scales
 * from the label's short side; tiny labels (1″ tall) drop the logo.
 */
function labelLayout(t: AveryTemplate) {
  const wide = t.w / t.h >= 1.5;
  const short = Math.min(t.w, t.h);
  const pad = Math.max(0.08, short * 0.08);
  const s = wide ? t.h / 2 : short / 2.5; // 1 = the original 4″ × 2″ label
  return {
    wide,
    pad,
    s,
    showMark: t.h >= 1.3,
    qr: wide ? Math.min(t.h - pad * 2, t.w * 0.42) : Math.min(t.w - pad * 2, t.h * 0.42),
  };
}

export function RentLabel({ brand, t = averyTemplate(DEFAULT_AVERY) }: { brand: KitBrand; t?: AveryTemplate }) {
  const L = labelLayout(t);
  const qr = <QRCode value={brand.bookingUrl} size={512} level="M" style={{ width: `${L.qr}in`, height: `${L.qr}in` }} />;
  const head = (
    <p className="font-extrabold leading-tight" style={{ fontSize: `${Math.max(8, 12 * L.s)}pt`, marginTop: L.showMark ? `${0.08 * L.s}in` : 0 }}>
      Rent these totes
    </p>
  );
  const url = (
    <p className="font-semibold leading-tight [overflow-wrap:anywhere]" style={{ fontSize: `${Math.max(6, 8.5 * L.s)}pt` }}>
      {/* Wrap after the subdomain, never mid-word */}
      {pretty(brand.bookingUrl).split(/(?<=\.)/).map((part, i) => (
        <span key={i}>
          {i > 0 && <wbr />}
          {part}
        </span>
      ))}
    </p>
  );
  if (L.wide) {
    return (
      <div className="kit-label flex items-center" style={{ padding: `${L.pad}in ${L.pad * 1.3}in`, gap: `${L.pad}in` }}>
        <div className="min-w-0 flex-1">
          {L.showMark && <BrandMark brand={brand} size={0.35 * L.s} />}
          {head}
          {url}
        </div>
        {qr}
      </div>
    );
  }
  return (
    <div className="kit-label flex flex-col items-center justify-between text-center" style={{ padding: `${L.pad}in` }}>
      <BrandMark brand={brand} size={Math.min(1.1, 0.35 * L.s * 1.3)} />
      <div>
        {head}
        {url}
      </div>
      {qr}
    </div>
  );
}

function ToteLabel({ brand, code, label, appUrl, t }: { brand: KitBrand; code: string; label: string | null; appUrl: string; t: AveryTemplate }) {
  const L = labelLayout(t);
  // The scanner reads this from far enough back to get the whole tote in the
  // condition photo: on the bigger labels, give the code more of the room.
  const size = L.wide ? Math.min(t.h - L.pad * 2, t.w * 0.5) : t.h >= 4.5 ? Math.min(t.w - L.pad * 2, t.h * 0.55) : L.qr;
  const qr = <QRCode value={toteQrUrl(code, appUrl)} size={512} level="M" style={{ width: `${size}in`, height: `${size}in`, flexShrink: 0 }} />;
  const text = (
    <>
      <p className="font-mono font-black tracking-wider" style={{ fontSize: `${Math.max(9, 17 * L.s)}pt`, marginTop: L.showMark ? `${0.06 * L.s}in` : 0 }}>
        {formatToteCode(code)}
      </p>
      {label && (
        <p className="truncate font-semibold" style={{ fontSize: `${Math.max(6, 8 * L.s)}pt` }}>
          {label}
        </p>
      )}
      <p className="leading-tight" style={{ fontSize: `${Math.max(6, 7.5 * L.s)}pt` }}>
        Scan to track what&apos;s inside
      </p>
    </>
  );
  if (L.wide) {
    return (
      <div className="kit-label flex items-center" style={{ padding: `${L.pad}in ${L.pad * 1.2}in`, gap: `${L.pad}in` }}>
        {qr}
        <div className="min-w-0 flex-1">
          {L.showMark && <BrandMark brand={brand} size={0.35 * L.s} />}
          {text}
        </div>
      </div>
    );
  }
  return (
    <div className="kit-label flex flex-col items-center justify-between text-center" style={{ padding: `${L.pad}in` }}>
      <BrandMark brand={brand} size={Math.min(1.1, 0.35 * L.s * 1.3)} />
      {qr}
      <div className="w-full min-w-0">{text}</div>
    </div>
  );
}

function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

type Batch = { added: string; count: number };
/** Totes added together, newest first */
function batchesOf(totes: { added: string }[]): Batch[] {
  const by = new Map<string, number>();
  for (const x of totes) by.set(x.added, (by.get(x.added) ?? 0) + 1);
  return [...by].map(([added, count]) => ({ added, count })).sort((a, b) => Date.parse(b.added) - Date.parse(a.added));
}
const batchName = (b: Batch, i: number) =>
  `${i === 0 ? "Newest: " : ""}${b.count} added ${new Date(b.added).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`;

export default function BrandingKit({
  brand,
  totes,
  appUrl,
  draftPreviewUrl = null,
}: {
  brand: KitBrand;
  /** The business's totes (tote manager on), else null */
  totes: { code: string; label: string | null; /** Totes added together share this exact time */ added: string }[] | null;
  appUrl: string;
  /** Not public yet: their preview link. What's printed always carries the public address, so it stays right after they go live. */
  draftPreviewUrl?: string | null;
}) {
  const [sheet, setSheet] = useState<Sheet>("flyer");
  const [avery, setAvery] = useState(DEFAULT_AVERY);
  const [added, setAdded] = useState("");
  const t = averyTemplate(avery);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(AVERY_KEY);
      if (saved) setAvery(averyTemplate(saved).id);
    } catch {
      /* storage blocked */
    }
  }, []);
  const pickAvery = (id: string) => {
    setAvery(id);
    try {
      window.localStorage.setItem(AVERY_KEY, id);
    } catch {
      /* storage blocked */
    }
  };
  // ?sheet=totes from the tote manager's "Print labels"
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("sheet");
    const batch = new URLSearchParams(window.location.search).get("added");
    if (batch && totes?.some((x) => x.added === batch)) setAdded(batch);
    if (q === "labels" || (q === "totes" && totes)) setSheet(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Which totes to print: all of them, or just the ones added together
  const batches = useMemo(() => batchesOf(totes ?? []), [totes]);
  const printing = added ? (totes ?? []).filter((x) => x.added === added) : (totes ?? []);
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
          <Link href={sheet === "totes" ? "/rentals/dashboard?tab=totes" : "/rentals/dashboard"} className="flex items-center gap-1 text-sm font-semibold text-slate-600 hover:text-slate-900">
            <ArrowLeft className="h-4 w-4" /> {sheet === "totes" ? "Totes" : "Dashboard"}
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
        {draftPreviewUrl && sheet !== "totes" && (
          <p className="mx-auto mb-3 max-w-5xl px-4 text-sm">
            <span className="block rounded-lg bg-yellow-50 px-3 py-2 text-slate-700 ring-1 ring-yellow-200">
              <strong className="text-slate-900">Go live before you hand these out.</strong> They carry your public address, which shows a coming soon page until then. To show
              someone your draft now, send your{" "}
              <a href={draftPreviewUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-slate-900 underline">
                preview link
              </a>
              .
            </span>
          </p>
        )}
        {sheet === "flyer" ? (
          <p className="mx-auto max-w-5xl px-4 pb-3 text-sm text-slate-600">A letter-size flyer with your booking QR code.</p>
        ) : (
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2 px-4 pb-3 text-sm text-slate-600">
            {sheet === "totes" && batches.length > 1 && (
              <label className="flex min-w-0 items-center gap-2">
                <span className="shrink-0 font-bold text-slate-900">Which totes</span>
                <select
                  value={added}
                  onChange={(e) => setAdded(e.target.value)}
                  className="min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  <option value="">All {(totes?.length ?? 0).toLocaleString("en-US")}</option>
                  {batches.map((b, i) => (
                    <option key={b.added} value={b.added}>
                      {batchName(b, i)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 font-bold text-slate-900">Label sheet</span>
              <select
                value={avery}
                onChange={(e) => pickAvery(e.target.value)}
                className="min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                {AVERY_TEMPLATES.map((o) => (
                  <option key={o.id} value={o.id}>
                    {averyLabel(o)}
                  </option>
                ))}
              </select>
            </label>
            <span>Print at 100% scale (Actual size), margins None. No Avery software needed.</span>
            {sheet === "totes" && (
              <p className="w-full rounded-lg bg-yellow-50 px-3 py-2 text-slate-700 ring-1 ring-yellow-200">
                <strong className="text-slate-900">Where the label goes:</strong> in the middle of a long side, about 2″ below the lid. Scanning it from there gets
                the whole side and the lid&apos;s edge in each tote&apos;s condition photo. Bigger labels read from farther back: 3½″ × 5″ (5168) or larger works
                best, and 1″ or 1⅓″ labels are too small to read with the whole tote in view.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="kit-preview py-6">
        {sheet === "flyer" && <Flyer brand={brand} />}
        {sheet === "labels" && (
          <LabelSheet t={t}>{Array.from({ length: perSheet(t) }, (_, i) => <RentLabel key={i} brand={brand} t={t} />)}</LabelSheet>
        )}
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
            chunk(printing, perSheet(t)).map((page, i) => (
              <LabelSheet key={i} t={t}>
                {page.map((x) => (
                  <ToteLabel key={x.code} brand={brand} code={x.code} label={x.label} appUrl={appUrl} t={t} />
                ))}
              </LabelSheet>
            ))
          ))}
      </div>
    </div>
  );
}
