// ═══════════════════════════════════════════════════════════════════════════
// Admin → Tote rental businesses
//
// Every tote rental business with its owner, setup progress, Stripe,
// subscription and activity. Admin only: non-admins are sent to /dashboard
// and the data action refuses them too.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Check, ChevronDown, ExternalLink, Package } from "lucide-react";

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { getAdminToteBusinesses, type AdminToteBusiness, type StripeState } from "@/app/actions/admin-tote-businesses";
import { storefrontUrl } from "@/lib/tote-business";
import { SERVER_FUNNEL_EVENTS } from "@/lib/rentals-funnel";
import { funnelSteps } from "@/lib/server/rentals-funnel";
import OpenFromHash from "./OpenFromHash";
import FillBlanks from "./FillBlanks";
import OwnerLinkButton from "./OwnerLinkButton";

const SERVER_STEPS = new Set<string>(SERVER_FUNNEL_EVENTS);
const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const day = (iso: string | null) =>
  iso ? new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: iso.length === 10 ? "UTC" : "America/Chicago" }) : "—";
const ago = (iso: string | null) => {
  if (!iso) return "never";
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};
const callTime = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"} CT`;
};

const STRIPE: Record<StripeState, { label: string; cls: string }> = {
  ready: { label: "Stripe ready", cls: "bg-emerald-400/15 text-emerald-300" },
  incomplete: { label: "Stripe started, not finished", cls: "bg-amber-400/15 text-amber-300" },
  not_started: { label: "No Stripe", cls: "bg-slate-800 text-slate-400" },
  unknown: { label: "Stripe: couldn't check", cls: "bg-slate-800 text-slate-400" },
};

function subLabel(b: AdminToteBusiness): { label: string; cls: string } {
  const s = b.subscriptionStatus;
  if (s === "active" || s === "trialing") return { label: `Paying${b.installerRate ? " (installer rate)" : ""}`, cls: "bg-emerald-400/15 text-emerald-300" };
  if (s === "past_due") return { label: "Past due", cls: "bg-red-400/15 text-red-300" };
  if (s === "canceled") return { label: "Canceled", cls: "bg-slate-800 text-slate-400" };
  return { label: "Not subscribed", cls: "bg-slate-800 text-slate-400" };
}

function Pill({ children, cls }: { children: React.ReactNode; cls: string }) {
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${cls}`}>{children}</span>;
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-t border-slate-800 py-2 text-sm first:border-t-0">
      <dt className="text-slate-400">{k}</dt>
      <dd className="min-w-0 break-words text-right text-slate-100">{v ?? "—"}</dd>
    </div>
  );
}

function BusinessCard({ b }: { b: AdminToteBusiness }) {
  const done = b.setup.filter((s) => s.done).length;
  const sub = subLabel(b);
  const stripe = STRIPE[b.stripe];
  const site = storefrontUrl(b.slug);
  return (
    <details id={b.id} className="group scroll-mt-6 rounded-2xl border border-slate-800 bg-slate-900 open:border-slate-700">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 p-4 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1 basis-56">
          <p className="truncate text-base font-extrabold text-white">{b.name}</p>
          <p className="truncate text-sm text-slate-400">
            {b.owner.name}
            {b.city ? ` · ${b.city}${b.state ? `, ${b.state}` : ""}` : ""}
            {b.owner.isInstaller ? " · Installer" : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Pill cls={b.status === "live" ? "bg-emerald-400/15 text-emerald-300" : "bg-slate-800 text-slate-300"}>{b.status === "live" ? "Live" : "Draft"}</Pill>
          <Pill cls={sub.cls}>{sub.label}</Pill>
          <Pill cls={stripe.cls}>{stripe.label}</Pill>
        </div>
        <div className="flex items-center gap-5 text-right">
          <div>
            <p className="text-lg font-black text-white">{b.bookings.total}</p>
            <p className="text-xs text-slate-500">bookings</p>
          </div>
          <div>
            <p className="text-lg font-black text-white">
              {done}/{b.setup.length}
            </p>
            <p className="text-xs text-slate-500">setup</p>
          </div>
          <ChevronDown className="h-5 w-5 text-slate-500 transition-transform group-open:rotate-180" />
        </div>
      </summary>

      <div className="grid gap-5 border-t border-slate-800 p-4 md:grid-cols-3">
        <section>
          <h3 className="mb-1 text-sm font-bold text-yellow-400">Owner and contact</h3>
          <dl>
            <Row k="Owner" v={b.owner.id ? b.owner.name : "No owner yet"} />
            <Row k="Account email" v={b.owner.email ? <a className="text-yellow-300 hover:underline" href={`mailto:${b.owner.email}`}>{b.owner.email}</a> : null} />
            <Row k="Business email" v={b.contactEmail} />
            <Row k="Phone" v={b.contactPhone ?? b.owner.phone} />
            <Row k="Legal name" v={b.legalName} />
            <Row k="Website" v={b.websiteUrl ? <a className="text-yellow-300 hover:underline" href={b.websiteUrl} target="_blank" rel="noopener noreferrer">{b.websiteUrl.replace(/^https?:\/\//, "")}</a> : null} />
            <Row k="Signed up" v={day(b.createdAt)} />
            <Row k="Last activity" v={ago(b.lastActivityAt)} />
            <Row k="Launch call" v={b.launchCall ? `${day(b.launchCall.date)}, ${callTime(b.launchCall.time)}` : "Not booked"} />
          </dl>
          {!b.owner.id && <OwnerLinkButton businessId={b.id} />}
          {b.filledIn && b.filledIn.length > 0 && <p className="mt-3 text-sm text-slate-400">We filled in: {b.filledIn.join(", ")}</p>}
          <FillBlanks businessId={b.id} blanks={b.blanks} website={b.websiteUrl} />
        </section>

        <section>
          <h3 className="mb-1 text-sm font-bold text-yellow-400">Setup and billing</h3>
          <ul className="mb-3 grid grid-cols-2 gap-x-3 gap-y-1">
            {b.setup.map((s) => (
              <li key={s.label} className={`flex items-center gap-1.5 text-sm ${s.done ? "text-emerald-300" : "text-slate-500"}`}>
                {s.done ? <Check className="h-4 w-4" /> : <span className="h-3.5 w-3.5 rounded-full border-2 border-slate-600" aria-hidden />}
                {s.label}
              </li>
            ))}
          </ul>
          <dl>
            <Row k="Plan" v={b.plan === "own_brand" ? "Own brand" : "Network"} />
            <Row k="Billing" v={b.billing ?? "—"} />
            <Row k="Subscription" v={b.subscriptionStatus} />
            <Row k="Tote manager add-on" v={b.totesAddonStatus ?? "none"} />
            <Row k="Card payments at booking" v={b.cardPaymentsOn ? "On" : "Off"} />
            <Row k="Realtor gift jobs" v={b.realtorGifts ? "Opted in" : "Off"} />
            <Row k="Service area" v={b.homeZip ? `${b.serviceRadiusMiles ?? "?"} mi from ${b.homeZip}` : null} />
          </dl>
        </section>

        <section>
          <h3 className="mb-1 text-sm font-bold text-yellow-400">Activity</h3>
          <dl>
            <Row k="Bookings (all time)" v={b.bookings.total} />
            <Row k="Bookings, last 30 days" v={b.bookings.last30} />
            <Row k="Upcoming drop-offs" v={b.bookings.upcoming} />
            <Row k="Paid online" v={money(b.bookings.paidCents)} />
            <Row k="Last booking" v={ago(b.bookings.lastAt)} />
            <Row k="Active packages" v={b.packages} />
            <Row k="Totes tracked" v={b.totes} />
            <Row k="Messages" v={b.messages} />
            <Row k="Reviews" v={b.reviews.count ? `${b.reviews.count} (${b.reviews.avg} avg)` : "0"} />
            <Row k="Sales contacts" v={b.contacts} />
          </dl>
          <a href={site} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-yellow-300 hover:underline">
            Open booking site <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </section>
      </div>
    </details>
  );
}

export default async function ToteBusinessesAdminPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");
  const { data: me } = await getServiceClient().from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const [res, funnel] = await Promise.all([getAdminToteBusinesses(), funnelSteps(30).catch(() => [])]);
  const list = res.ok ? res.businesses : [];
  const stats = [
    { k: "Businesses", v: list.length },
    { k: "Live", v: list.filter((b) => b.status === "live").length },
    { k: "Paying", v: list.filter((b) => ["active", "trialing", "past_due"].includes(b.subscriptionStatus)).length },
    { k: "Stripe ready", v: list.filter((b) => b.stripe === "ready").length },
    { k: "Bookings, 30 days", v: list.reduce((s, b) => s + b.bookings.last30, 0) },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <Link href="/dashboard/partner" className="mb-6 inline-flex items-center gap-2 text-sm text-stone-400 hover:text-yellow-400">
          <ArrowLeft className="h-4 w-4" />
          Partner portal
        </Link>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-black sm:text-3xl">
              <Package className="h-7 w-7 text-yellow-400" /> Tote rental businesses
            </h1>
            <p className="mt-1 text-sm text-stone-400">Admin only. Tap a business for its owner, setup, Stripe and activity.</p>
          </div>
          <Link href="/dashboard/platform-analytics?tab=totes" className="text-sm font-semibold text-yellow-300 hover:underline">
            Activity feed in Platform analytics
          </Link>
        </div>

        {funnel.length > 0 && (
          <details className="mb-6 rounded-xl border border-slate-800 bg-slate-900 p-4">
            <summary className="cursor-pointer font-extrabold">Signup funnel, last 30 days</summary>
            <table className="mt-3 w-full text-left text-sm">
              <thead className="text-xs text-stone-500">
                <tr>
                  <th className="py-1 font-semibold">Step</th>
                  <th className="py-1 text-right font-semibold">People</th>
                  <th className="py-1 text-right font-semibold">From lead packs</th>
                </tr>
              </thead>
              <tbody>
                {funnel.map((f) => (
                  <tr key={f.event} className="border-t border-slate-800">
                    <td className="py-1.5">{f.label}</td>
                    <td className="py-1.5 text-right font-bold tabular-nums">{f.total}</td>
                    <td className="py-1.5 text-right tabular-nums text-stone-400">{f.event === "business_created" || !SERVER_STEPS.has(f.event) ? f.fromLeads : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}

        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {stats.map((s) => (
            <div key={s.k} className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <p className="text-2xl font-black">{s.v}</p>
              <p className="text-xs text-stone-500">{s.k}</p>
            </div>
          ))}
        </div>

        {!res.ok ? (
          <p className="text-red-400">{res.error}</p>
        ) : list.length === 0 ? (
          <p className="text-stone-400">No tote rental businesses yet.</p>
        ) : (
          <div className="space-y-3">
            {list.map((b) => (
              <BusinessCard key={b.id} b={b} />
            ))}
            <OpenFromHash />
          </div>
        )}
      </div>
    </div>
  );
}
