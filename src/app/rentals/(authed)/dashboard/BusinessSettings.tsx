"use client";

// The settings pages that belong to the business record itself. The menu that
// opens them is SettingsArea.

import { useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2, MapPin, Trash2, Upload } from "lucide-react";
import {
  connectToteBusinessStripe,
  getToteBusinessPaymentStatus,
  setAutoEarlyPickup,
  setToteBusinessPayments,
  setToteBusinessServiceArea,
  setToteDistanceFees,
  updateToteBusiness,
  uploadToteBusinessLogo,
  type ToteBusiness,
} from "@/app/actions/tote-business";
import type { CityPageLink } from "@/lib/server/tote-rental-cities";
import { TOTE_BUSINESS_ROOT_DOMAIN, displayName } from "@/lib/tote-business";
import { Switch } from "./ReviewsPanel";
import { SaveBar, card, input, label, useUnsaved, type OnUnsaved, type SaveNote } from "./settings-ui";

type FormProps = { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void; onUnsaved: OnUnsaved };
type BizInput = Parameters<typeof updateToteBusiness>[0];

const asInput = (b: ToteBusiness): BizInput => ({
  name: b.name,
  slug: b.slug,
  tagline: b.tagline ?? "",
  logoUrl: b.logo_url ?? "",
  brandColor: b.brand_color,
  contactEmail: b.contact_email ?? "",
  contactPhone: b.contact_phone ?? "",
  city: b.city ?? "",
  state: b.state ?? "",
  minNoticeDays: b.min_notice_days,
  websiteUrl: b.website_url ?? "",
  rentalToteStock: b.rental_tote_stock ?? null,
  rentalDollyStock: b.rental_dolly_stock ?? null,
});

/** One page's share of the business record: saving sends its fields and leaves the rest as they are. */
function useBizForm<K extends keyof BizInput>({ biz, setBiz, onUnsaved }: FormProps, keys: readonly K[]) {
  const pick = (b: ToteBusiness) => {
    const all = asInput(b);
    return Object.fromEntries(keys.map((k) => [k, all[k]])) as Pick<BizInput, K>;
  };
  const [f, setF] = useState(() => pick(biz));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<SaveNote>(null);
  const dirty = JSON.stringify(f) !== JSON.stringify(pick(biz));
  useUnsaved(dirty, onUnsaved);
  const set = <F extends K>(k: F, v: BizInput[F]) => {
    setNote(null);
    setF((x) => ({ ...x, [k]: v }));
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNote(null);
    const res = await updateToteBusiness({ ...asInput(biz), ...f }).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) return setNote({ ok: false, text: res.error });
    setBiz(res.business);
    setF(pick(res.business));
    setNote({ ok: true, text: "Saved." });
  };
  return { f, set, save, note, setNote, bar: { busy, dirty, note } };
}

// ── Business info ────────────────────────────────────────────────────────

export function BusinessInfoCard(p: FormProps) {
  const { biz } = p;
  const { f, set, save, bar } = useBizForm(p, ["name", "tagline", "contactEmail", "contactPhone", "city", "state", "websiteUrl"] as const);
  const isCity = biz.plan === "network";
  return (
    <form onSubmit={save} className={`${card} space-y-4`}>
      <div className="grid grid-cols-6 gap-4">
        <label className="col-span-6">
          <span className={label}>{isCity ? "Business name (invoices only)" : "Business name"}</span>
          <input className={input} value={f.name} onChange={(e) => set("name", e.target.value)} required disabled={!!biz.network_id} />
        </label>
        <label className="col-span-6 sm:col-span-3">
          <span className={label}>Contact email</span>
          <input className={input} type="email" autoComplete="email" value={f.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} />
          <span className="mt-1 block text-sm text-slate-400">Booking requests go here.</span>
        </label>
        <label className="col-span-6 sm:col-span-3">
          <span className={label}>Phone</span>
          <input className={input} type="tel" autoComplete="tel" value={f.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} />
        </label>
        <label className="col-span-4">
          <span className={label}>City</span>
          <input className={input} value={f.city} onChange={(e) => set("city", e.target.value)} />
        </label>
        <label className="col-span-2">
          <span className={label}>State</span>
          <input className={input} value={f.state} onChange={(e) => set("state", e.target.value)} />
        </label>
        <label className="col-span-6">
          <span className={label}>Tagline</span>
          <input className={input} value={f.tagline} onChange={(e) => set("tagline", e.target.value)} placeholder="Sturdy moving totes, delivered and picked up across Dallas." maxLength={140} />
        </label>
        {!isCity && !biz.network_id && (
          <label className="col-span-6">
            <span className={label}>Your other website</span>
            <input className={input} inputMode="url" value={f.websiteUrl} onChange={(e) => set("websiteUrl", e.target.value)} placeholder="https://yourbusiness.com" />
            <span className="mt-1 block text-sm text-slate-400">Your booking site links to it.</span>
          </label>
        )}
        {(isCity || biz.network_id) && (
          <p className="col-span-6 text-sm text-slate-400">
            Your site is branded <strong className="text-white">{biz.network_id ? biz.name : displayName({ ...biz, city: f.city || biz.city })}</strong>.{" "}
            {biz.network_id ? "Your network sets its name, logo, colors and website." : "Customers see the city name with the Storage Network logo and colors, not a business name."}
          </p>
        )}
      </div>
      <SaveBar {...bar} />
    </form>
  );
}

// ── Totes and notice ─────────────────────────────────────────────────────

const count = (v: string) => (v === "" ? null : Number(v));

export function StockCard(p: FormProps) {
  const { f, set, save, bar } = useBizForm(p, ["rentalToteStock", "rentalDollyStock", "minNoticeDays"] as const);
  const digits = (v: string, n: number) => v.replace(/\D/g, "").slice(0, n);
  return (
    <div className="space-y-4">
    <form onSubmit={save} className={`${card} space-y-5`}>
      <label className="block">
        <span className={label}>Totes you own for rent</span>
        <input className={input} inputMode="numeric" placeholder="No limit" value={f.rentalToteStock ?? ""} onChange={(e) => set("rentalToteStock", count(digits(e.target.value, 6)))} />
        <span className="mt-1 block text-sm text-slate-400">When a booking needs more than you have free, it waits for your OK.</span>
      </label>
      <label className="block">
        <span className={label}>Dollies you own for rent</span>
        <input className={input} inputMode="numeric" placeholder="Not counted" value={f.rentalDollyStock ?? ""} onChange={(e) => set("rentalDollyStock", count(digits(e.target.value, 6)))} />
        <span className="mt-1 block text-sm text-slate-400">Never holds a booking up. If one needs more than you have, we tell you how many to buy and by when. Set how many come with each package under Pricing.</span>
      </label>
      <label className="block">
        <span className={label}>Notice you need before a drop-off</span>
        <span className="flex items-center gap-3">
          <input className={`${input} max-w-24`} inputMode="numeric" value={f.minNoticeDays} onChange={(e) => set("minNoticeDays", Number(digits(e.target.value, 2)))} />
          <span className="text-sm text-slate-300">{f.minNoticeDays === 1 ? "day" : "days"}</span>
        </span>
        <span className="mt-1 block text-sm text-slate-400">0 lets customers book for the same day.</span>
      </label>
      <SaveBar {...bar} />
    </form>
    <AutoEarlyPickup biz={p.biz} setBiz={p.setBiz} />
    </div>
  );
}

function AutoEarlyPickup({ biz, setBiz }: Pick<FormProps, "biz" | "setBiz">) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const on = biz.auto_early_pickup === true;
  return (
    <section className={card}>
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">Ask about early pickups for me</h2>
          <p className="mt-1 text-sm text-slate-400">
            When a booking is short on totes or gear and another customer&apos;s pickup is close, we email that customer once to ask if they&apos;re ready early. Off, you can still ask from the booking.
          </p>
        </div>
        <Switch
          on={on}
          busy={busy}
          label="Ask about early pickups for me"
          onClick={async () => {
            setBusy(true);
            setError("");
            const res = await setAutoEarlyPickup(!on).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
            setBusy(false);
            if (!res.ok) setError(res.error);
            else setBiz(res.business);
          }}
        />
      </div>
      {error && (
        <p className="mt-2 text-sm font-semibold text-red-400" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

// ── Logo and color ───────────────────────────────────────────────────────

export function LogoColorCard(p: FormProps) {
  const { biz, setBiz } = p;
  const { f, set, save, setNote, bar } = useBizForm(p, ["logoUrl", "brandColor"] as const);
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const upload = async (file: File) => {
    setUploading(true);
    setNote(null);
    const fd = new FormData();
    fd.append("file", file);
    const res = await uploadToteBusinessLogo(fd).catch(() => ({ ok: false as const, error: "Upload failed." }));
    setUploading(false);
    if (!res.ok) return setNote({ ok: false, text: res.error });
    set("logoUrl", res.url);
    setBiz({ ...biz, logo_url: res.url });
    setNote({ ok: true, text: "Logo saved." });
  };
  return (
    <form onSubmit={save} className={`${card} space-y-5`}>
      <div className="flex items-center gap-4">
        {f.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={f.logoUrl} alt="Your logo" className="h-16 w-16 rounded-xl bg-white object-contain" />
        ) : (
          <span className="flex h-16 w-16 items-center justify-center rounded-xl border border-dashed border-slate-600 text-sm text-slate-400">No logo</span>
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
        <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="flex min-h-11 items-center gap-2 rounded-lg bg-slate-800 px-4 text-sm font-bold hover:bg-slate-700 disabled:opacity-60">
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />}
          {f.logoUrl ? "Replace logo" : "Add your logo"}
        </button>
        {f.logoUrl && (
          <button type="button" onClick={() => set("logoUrl", "")} className="min-h-11 text-sm text-slate-400 underline hover:text-red-400">
            Remove
          </button>
        )}
      </div>
      <label className="block">
        <span className={label}>Brand color</span>
        <span className="flex items-center gap-2">
          <input type="color" value={f.brandColor} onChange={(e) => set("brandColor", e.target.value.toUpperCase())} className="h-11 w-16 cursor-pointer rounded-lg border border-slate-700 bg-slate-900" aria-label="Pick your brand color" />
          <input className={`${input} max-w-32`} value={f.brandColor} onChange={(e) => set("brandColor", e.target.value)} aria-label="Brand color code" />
        </span>
      </label>
      <SaveBar {...bar} />
    </form>
  );
}

// ── Web address ──────────────────────────────────────────────────────────

export function SubdomainCard(p: FormProps) {
  const { f, set, save, bar } = useBizForm(p, ["slug"] as const);
  return (
    <form onSubmit={save} className={`${card} space-y-4`}>
      <label className="block">
        <span className={label}>Your Storage Network address</span>
        <span className="flex items-center rounded-lg border border-slate-700 bg-slate-900 focus-within:border-yellow-400">
          <input className="min-w-0 flex-1 bg-transparent py-3 pl-3 text-base text-white outline-none" value={f.slug} onChange={(e) => set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} autoCapitalize="none" spellCheck={false} required />
          <span className="pr-3 text-sm text-slate-400">.{TOTE_BUSINESS_ROOT_DOMAIN}</span>
        </span>
      </label>
      {bar.dirty && <p className="text-sm text-yellow-200">Links and QR codes you&apos;ve already shared use the old address.</p>}
      <SaveBar {...bar} />
    </form>
  );
}

// ── City pages ───────────────────────────────────────────────────────────

const CITY_CHIPS = 8;

/** The /tote-rentals/<city> pages this business is listed on. */
export function CityPagesCard({ pages, listed, onSetArea }: { pages: CityPageLink[]; listed: boolean; onSetArea: () => void }) {
  const [all, setAll] = useState(false);
  const [home, ...rest] = pages;
  const shown = all ? rest : rest.slice(0, CITY_CHIPS);
  return (
    <section className={card}>
      {!home ? (
        <p className="text-sm text-slate-400">
          Set your delivery area and you&apos;ll be listed on the moving-tote page for every city you deliver to.{" "}
          <button type="button" onClick={onSetArea} className="font-semibold text-yellow-400 underline">
            Set delivery area
          </button>
        </p>
      ) : (
        <>
          <p className="text-sm text-slate-400">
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

// ── Service area ─────────────────────────────────────────────────────────

function coverageLabel(r: number): string {
  return r <= 15 ? "local neighborhood coverage" : r <= 30 ? "city-wide coverage" : r <= 50 ? "metro area coverage" : r <= 75 ? "regional coverage" : "multi-city coverage";
}

export function ServiceAreaCard({
  biz,
  setBiz,
  builderArea,
  onSaved,
  onUnsaved,
}: {
  biz: ToteBusiness;
  setBiz: (b: ToteBusiness) => void;
  builderArea: { homeZip: string; radius: number } | null;
  onSaved: () => void;
  onUnsaved: OnUnsaved;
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
  useUnsaved(dirty && !prefill, onUnsaved);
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
        <span className="text-sm font-semibold text-slate-300">Delivery radius</span>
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
        <span className="font-semibold text-white">{radius} miles</span> ≈ {coverageLabel(radius)}. {biz.home_zip && !dirty ? `You cover ${biz.service_zips.length.toLocaleString()} ZIP codes. ` : ""}Customers outside it are told you don&apos;t deliver
        there yet{biz.realtor_gifts_opt_in ? ", and realtor gift jobs are matched inside it" : ""}.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={busy || zip.length !== 5 || (!dirty && !prefill)}
          className="flex items-center gap-2 rounded-lg bg-yellow-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:bg-slate-800 disabled:text-slate-400"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save delivery area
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
    </section>
  );
}

/** Delivery charges by distance: "More than 30 miles: $30". */
export function DistanceFeesEditor({ biz, setBiz, onUnsaved, onSetArea }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void; onUnsaved: OnUnsaved; onSetArea: () => void }) {
  type Row = { miles: string; price: string };
  const fromBiz = (): Row[] => (biz.distance_fees ?? []).map((f) => ({ miles: String(f.over_miles), price: String(f.price_cents / 100) }));
  const [rows, setRows] = useState<Row[]>(fromBiz);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const saved = JSON.stringify(fromBiz());
  const dirty = JSON.stringify(rows) !== saved;
  useUnsaved(dirty, onUnsaved);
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
  if (!biz.home_zip)
    return (
      <div className={card}>
        <p className="text-sm text-slate-400">Charges are measured from your home ZIP, so set your delivery area first.</p>
        <button type="button" onClick={onSetArea} className="mt-3 min-h-11 rounded-lg bg-yellow-400 px-4 text-sm font-bold text-slate-950 hover:bg-yellow-300">
          Set delivery area
        </button>
      </div>
    );
  return (
    <div className={card}>
      <p className="text-sm text-slate-400">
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
                className="w-14 rounded-lg border border-slate-700 bg-slate-800 px-2 py-2.5 text-center font-bold text-white"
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
                  className="w-16 bg-transparent py-2.5 pl-1 font-bold text-white outline-none"
                />
              </span>
              <button type="button" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} aria-label={`Remove charge ${i + 1}`} className="ml-auto flex h-11 w-9 items-center justify-center text-slate-400 hover:text-red-400">
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {rows.length < 5 && radius > 5 && (
          <button type="button" onClick={add} className="rounded-lg bg-slate-800 px-4 py-2.5 text-sm font-bold text-slate-200 hover:text-white">
            Add a charge
          </button>
        )}
        {(dirty || msg) && (
          <button
            type="button"
            onClick={save}
            disabled={busy || !dirty}
            className="flex items-center gap-2 rounded-lg bg-yellow-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:bg-slate-800 disabled:text-slate-400"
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

export function PaymentsCard({ biz, setBiz }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void }) {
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
