"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CalendarDays, Check, Copy, CreditCard, ExternalLink, Loader2, Mail, Package, Phone, Plus, Store, Trash2, Truck, Upload } from "lucide-react";
import {
  openToteBusinessBillingPortal,
  saveMyPackages,
  setBookingStatus,
  setToteBusinessLive,
  setToteBusinessPlan,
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
  type BookingStatus,
  type PricingTier,
  type ToteBusinessPlan,
} from "@/lib/tote-business";

const input =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-yellow-400";
const card = "rounded-2xl border border-slate-800 bg-slate-900/60 p-4";

type Tab = "bookings" | "packages" | "business";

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
}: {
  initialBusiness: ToteBusiness;
  initialPackages: ToteBusinessPackage[];
  initialBookings: ToteBusinessBooking[];
  links: { subdomain: string; path: string };
}) {
  const [biz, setBiz] = useState(initialBusiness);
  const [packages, setPackages] = useState(initialPackages);
  const [bookings, setBookings] = useState(initialBookings);
  const [tab, setTab] = useState<Tab>("bookings");
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveError, setLiveError] = useState("");
  const [copied, setCopied] = useState(false);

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

  const subscribed = subscriptionAllowsLive(biz.subscription_status);
  const checklist = [
    { done: subscribed, label: "Subscription active" },
    { done: !!biz.contact_email, label: "Contact email for booking requests" },
    { done: packages.some((p) => p.active), label: "At least one active package" },
    { done: biz.service_zips.length > 0, label: "Delivery ZIP codes (optional)" },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <header className="border-b border-slate-800 bg-slate-950/90">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-4">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-lg font-black"
            style={
              biz.plan === "network"
                ? { background: NETWORK_BRAND.color, color: NETWORK_BRAND.navy }
                : { background: biz.brand_color, color: "#0F172A" }
            }
          >
            {biz.plan === "own_brand" && biz.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={biz.logo_url} alt="" className="h-10 w-10 rounded-lg bg-white object-contain" />
            ) : (
              displayName(biz).replace(/^Storage Network /, "").charAt(0).toUpperCase()
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-extrabold">{displayName(biz)}</p>
            <p className="truncate text-xs text-slate-400">Rental dashboard</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${live ? "bg-emerald-400/15 text-emerald-300" : "bg-slate-800 text-slate-300"}`}>
            {live ? "Live" : "Draft"}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5">
        {/* Storefront link + go live */}
        <section className={card}>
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
          {!live && (
            <ul className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
              {checklist.map((c) => (
                <li key={c.label} className={`flex items-center gap-1.5 ${c.done ? "text-emerald-300" : "text-slate-400"}`}>
                  <Check className={`h-4 w-4 ${c.done ? "" : "opacity-30"}`} /> {c.label}
                </li>
              ))}
            </ul>
          )}
        </section>

        <BillingCard biz={biz} setBiz={setBiz} />

        {/* Tabs */}
        <nav className="flex gap-1 rounded-xl bg-slate-900 p-1" aria-label="Dashboard sections">
          {(
            [
              ["bookings", "Bookings", CalendarDays],
              ["packages", "Packages", Package],
              ["business", "Business", Store],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-current={tab === id ? "page" : undefined}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-sm font-bold ${
                tab === id ? "bg-slate-800 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4" /> {label}
              {id === "bookings" && pending > 0 && (
                <span className="rounded-full bg-yellow-400 px-1.5 text-xs font-black text-slate-950">{pending}</span>
              )}
            </button>
          ))}
        </nav>

        {tab === "bookings" && <BookingsPanel bookings={bookings} setBookings={setBookings} live={live} />}
        {tab === "packages" && <PackagesPanel packages={packages} setPackages={setPackages} />}
        {tab === "business" && <BusinessPanel biz={biz} setBiz={setBiz} />}

        <p className="pt-4 text-center text-xs text-slate-500">
          Need help? <Link href="/support" className="underline">Contact Storage Network</Link>
        </p>
      </main>
    </div>
  );
}

// ── Bookings ─────────────────────────────────────────────────────────────

function BookingsPanel({
  bookings,
  setBookings,
  live,
}: {
  bookings: ToteBusinessBooking[];
  setBookings: React.Dispatch<React.SetStateAction<ToteBusinessBooking[]>>;
  live: boolean;
}) {
  const [view, setView] = useState<"open" | "done">("open");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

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
    if (next === "cancelled" && !window.confirm(`Cancel ${b.customer_name}'s booking? We'll email them.`)) return;
    setBusy(b.id);
    setError("");
    const res = await setBookingStatus(b.id, next).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(null);
    if (!res.ok) setError(res.error);
    else setBookings((all) => all.map((x) => (x.id === b.id ? { ...x, status: res.status } : x)));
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
                  </div>
                  <p className="mt-0.5 text-sm text-slate-300">
                    {b.package_name} · {b.tote_count} totes · {b.duration_days} days · {formatCents(b.price_cents)}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <Truck className="h-4 w-4 text-slate-500" /> Drop-off&nbsp;<strong>{nice(b.delivery_date)}</strong>
                    </span>
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <Truck className="h-4 w-4 -scale-x-100 text-slate-500" /> Pickup&nbsp;<strong>{nice(b.pickup_date)}</strong>
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-slate-400">
                    {b.delivery_address}, {b.delivery_zip}
                  </p>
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
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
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
    </div>
  );
}

// ── Packages ─────────────────────────────────────────────────────────────

type DraftPackage = { id?: string; name: string; description: string; tote_count: number; active: boolean; tiers: { days: string; price: string }[] };

const toDraft = (p: ToteBusinessPackage): DraftPackage => ({
  id: p.id,
  name: p.name,
  description: p.description ?? "",
  tote_count: p.tote_count,
  active: p.active,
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
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={p.active} onChange={(e) => edit(i, { active: e.target.checked })} className="accent-yellow-400" />
              Show on booking site
            </label>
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
            onClick={() => setDrafts((d) => [...d, { name: "", description: "", tote_count: 20, active: true, tiers: [{ days: "7", price: "" }, { days: "14", price: "" }] }])}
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
    serviceZips: biz.service_zips.join(", "),
    minNoticeDays: biz.min_notice_days,
    realtorGiftsOptIn: biz.realtor_gifts_opt_in,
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
    setF((x) => ({ ...x, serviceZips: res.business.service_zips.join(", ") }));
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
        <label className="sm:col-span-2">
          <span className={label}>Delivery ZIP codes</span>
          <textarea className={input} rows={2} value={f.serviceZips} onChange={set("serviceZips")} placeholder="75201, 75202, 75204 (leave empty to accept any ZIP)" />
        </label>
        <label>
          <span className={label}>Notice needed before drop-off (days)</span>
          <input className={input} inputMode="numeric" value={f.minNoticeDays} onChange={(e) => setF((x) => ({ ...x, minNoticeDays: Number(e.target.value.replace(/\D/g, "")) || 0 }))} />
        </label>
      </div>
      <label className="flex items-start gap-2 rounded-xl bg-slate-950/60 p-3 text-sm text-slate-300">
        <input type="checkbox" checked={f.realtorGiftsOptIn} onChange={(e) => setF((x) => ({ ...x, realtorGiftsOptIn: e.target.checked }))} className="mt-0.5 accent-yellow-400" />
        <span>
          <strong className="text-white">I want realtor closing-gift jobs in my ZIP codes.</strong> Realtors on Storage Network send clients tote rentals as closing gifts, paid per drop-off and pickup. Routing to rental businesses is coming soon; check this and we&apos;ll set you up first.
        </span>
      </label>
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

function BillingCard({ biz, setBiz }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [returned, setReturned] = useState<"success" | "cancelled" | null>(null);
  const plan = TOTE_BUSINESS_PLANS[biz.plan];
  const subscribed = subscriptionAllowsLive(biz.subscription_status);
  const canSwitch = biz.subscription_status === "none" || biz.subscription_status === "canceled";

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

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center gap-3">
        <CreditCard className="h-5 w-5 shrink-0 text-yellow-400" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Plan</p>
          <p className="font-bold">
            {plan.name} · {formatCents(plan.priceCents)}/month
          </p>
          <span className={`mt-1 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold ${subscribed ? "bg-emerald-400/15 text-emerald-300" : "bg-slate-800 text-slate-300"}`}>
            {SUB_LABEL[biz.subscription_status] ?? biz.subscription_status}
          </span>
        </div>
        {subscribed || biz.subscription_status === "canceled" ? (
          <button type="button" onClick={() => go("portal")} disabled={!!busy} className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold hover:bg-slate-700 disabled:opacity-60">
            {busy === "portal" && <Loader2 className="h-4 w-4 animate-spin" />} Manage billing
          </button>
        ) : null}
        {!subscribed && (
          <button type="button" onClick={() => go("start")} disabled={!!busy} className="flex items-center gap-1.5 rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
            {busy === "start" && <Loader2 className="h-4 w-4 animate-spin" />} Subscribe
          </button>
        )}
      </div>
      {canSwitch && (
        <p className="mt-3 text-sm text-slate-400">
          {biz.plan === "network" ? "Want your own name and logo instead? " : "Rather run as Storage Network in your city? "}
          <button
            type="button"
            onClick={() => switchPlan(biz.plan === "network" ? "own_brand" : "network")}
            disabled={!!busy}
            className="font-semibold text-yellow-400 underline disabled:opacity-60"
          >
            Switch to {TOTE_BUSINESS_PLANS[biz.plan === "network" ? "own_brand" : "network"].name} (
            {formatCents(TOTE_BUSINESS_PLANS[biz.plan === "network" ? "own_brand" : "network"].priceCents)}/mo)
          </button>
        </p>
      )}
      {returned === "success" && !subscribed && (
        <p className="mt-2 text-sm text-emerald-300" role="status">Payment received. Your plan activates in a moment; refresh if it still says not subscribed.</p>
      )}
      {returned === "cancelled" && !subscribed && <p className="mt-2 text-sm text-slate-400">Checkout cancelled. Subscribe whenever you&apos;re ready.</p>}
      {error && <p className="mt-2 text-sm text-red-400" role="alert">{error}</p>}
    </section>
  );
}
