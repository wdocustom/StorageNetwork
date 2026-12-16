"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Copy, CreditCard, ExternalLink, Loader2, LogOut, Mail, Pencil, Plus, Store, Upload, X } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import {
  connectNetworkStripe,
  createNetworkInvite,
  openNetworkBillingPortal,
  removeNetworkLocation,
  revokeNetworkInvite,
  startNetworkSubscription,
  updateNetworkLocation,
  updateNetworkTerms,
  updateToteNetwork,
  uploadToteNetworkLogo,
  type NetworkDashboard as Dash,
  type NetworkInvite,
  type NetworkLocation,
  type ToteNetwork,
} from "@/app/actions/tote-network";
import { formatCents, storefrontUrl } from "@/lib/tote-business";
import { describeNetworkCut, networkLocationName, type NetworkCutType } from "@/lib/tote-network";
import { changeLabel, type NetworkAnalytics } from "@/lib/network-analytics";
import { SOURCE_LABEL, type BookingSource } from "@/lib/booking-source";
import { ONBOARDING_NEXT, nextOnboardingStep, onboardingProgress, onboardingSteps, type OnboardingStep } from "@/lib/network-onboarding";

const card = "rounded-2xl border border-[#2A3D5E] bg-[#13233A] p-4 sm:p-5";
const input =
  "w-full rounded-lg border border-[#2A3D5E] bg-[#0E1A2B] px-3 py-2.5 text-sm text-[#F4F6F9] outline-none placeholder:text-[#8FA0B8] focus:border-[#FFC42E]";
const label = "mb-1 block text-xs font-bold uppercase tracking-wider text-[#8FA0B8]";
const primary = "flex items-center justify-center gap-2 rounded-lg bg-[#FFC42E] px-4 py-2.5 text-sm font-bold text-[#0E1A2B] hover:bg-[#FFD35C] disabled:opacity-60";
const secondary = "flex items-center justify-center gap-1.5 rounded-lg bg-[#1C2F4A] px-3 py-2 text-sm font-semibold text-[#DCE4EE] hover:bg-[#2A3D5E] disabled:opacity-60";

const fail = { ok: false as const, error: "Something went wrong. Please try again." };

export default function NetworkDashboard({ initial }: { initial: Dash }) {
  const [network, setNetwork] = useState(initial.network);
  const [locations, setLocations] = useState(initial.locations);
  const [invites, setInvites] = useState(initial.invites);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("billing") === "success") setNotice("Your network plan is active. Covered locations can go live.");
    if (q.get("stripe") === "return") setNotice("Stripe is connected. Your cut will be paid there.");
  }, []);

  const signOut = async () => {
    await getSupabaseBrowserClient()
      .auth.signOut()
      .catch(() => {});
    window.location.replace("/login?redirect=/rentals/network");
  };

  const live = locations.filter((l) => l.status === "live" && l.paidUp).length;
  const bookings = locations.reduce((n, l) => n + l.bookings30, 0);
  const sales = locations.reduce((n, l) => n + l.revenue30Cents, 0);
  const covered = locations.filter((l) => l.coversPlan).length;

  return (
    <div className="min-h-screen bg-[#0E1A2B] text-[#F4F6F9]">
      <header className="border-b border-[#2A3D5E]">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <BrandMark network={network} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-extrabold leading-tight">{network.name}</p>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#FFC42E]">Network dashboard</p>
          </div>
          {initial.ownBusiness && (
            <Link href="/rentals/dashboard" className={secondary}>
              <Store className="h-4 w-4" /> <span className="hidden sm:inline">My booking site</span>
            </Link>
          )}
          <button type="button" onClick={signOut} aria-label="Sign out" title="Sign out" className="flex h-9 w-9 items-center justify-center rounded-lg text-[#C3CEDD] hover:bg-[#13233A] hover:text-white">
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
        {notice && (
          <p className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm font-semibold text-emerald-300" role="status">
            {notice}
          </p>
        )}

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Locations live" value={`${live} of ${locations.length}`} />
          <Stat label="Bookings, 30 days" value={String(bookings)} />
          <Stat label="Location sales, 30 days" value={formatCents(sales)} />
          <Stat label="Your cut paid" value={formatCents(initial.totals.paidCents)} sub={pendingLine(initial.totals)} accent />
        </section>

        {!initial.payouts.ready && <PayoutsCard connected={initial.payouts.connected} />}

        <OnboardingCard locations={locations} invites={invites} />
        <AnalyticsCard a={initial.analytics} />
        <LocationsCard locations={locations} setLocations={setLocations} networkName={network.name} />
        <InviteCard network={network} invites={invites} setInvites={setInvites} />
        <PlanCard covered={covered} seatCents={initial.plan.seatCents} active={initial.plan.active} status={initial.plan.status} hasCustomer={!!network.stripe_customer_id} />
        <EarningsCard earnings={initial.earnings} />
        <BrandCard network={network} setNetwork={setNetwork} />
        <TermsCard network={network} setNetwork={setNetwork} />
        {initial.payouts.ready && <PayoutsCard connected ready />}

        <p className="pt-4 text-center text-xs text-[#8FA0B8]">
          Need help? <Link href="/support" className="underline">Contact Storage Network</Link>
        </p>
      </main>
    </div>
  );
}

function pendingLine(t: Dash["totals"]): string | undefined {
  const parts = [t.pendingCents > 0 ? `${formatCents(t.pendingCents)} on the way` : "", t.owedCents > 0 ? `${formatCents(t.owedCents)} owed` : ""].filter(Boolean);
  return parts.length ? parts.join(" · ") : undefined;
}

function BrandMark({ network, size = "h-10 w-10" }: { network: Pick<ToteNetwork, "logo_url" | "brand_color" | "name">; size?: string }) {
  if (network.logo_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={network.logo_url} alt="" className={`${size} shrink-0 rounded-lg bg-white object-contain`} />;
  }
  return (
    <span className={`${size} flex shrink-0 items-center justify-center rounded-lg text-lg font-black text-[#0E1A2B]`} style={{ background: network.brand_color }}>
      {network.name.charAt(0).toUpperCase()}
    </span>
  );
}

function Stat({ label: l, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className={`${card} !p-4`}>
      <p className="text-xs font-bold uppercase tracking-wider text-[#8FA0B8]">{l}</p>
      <p className={`mt-1 text-2xl font-black ${accent ? "text-[#FFC42E]" : ""}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-[#C3CEDD]">{sub}</p>}
    </div>
  );
}

// ── Locations ────────────────────────────────────────────────────────────

function LocationsCard({ locations, setLocations, networkName }: { locations: NetworkLocation[]; setLocations: (l: NetworkLocation[]) => void; networkName: string }) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <section className={card}>
      <h2 className="text-lg font-black">Locations</h2>
      {locations.length === 0 ? (
        <p className="mt-2 text-sm text-[#C3CEDD]">No locations yet. Invite your first one below: they get their own booking site under your brand.</p>
      ) : (
        <ul className="mt-3 divide-y divide-[#2A3D5E]">
          {locations.map((l) => (
            <li key={l.businessId} className="py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <div className="min-w-0 flex-1">
                  <p className="font-extrabold">{l.name}</p>
                  <a href={storefrontUrl(l.slug)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-[#8FA0B8] hover:text-[#FFC42E]">
                    {l.slug}.storage-network.app <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <StatusPill l={l} />
                <span className="text-sm text-[#C3CEDD]">
                  {l.bookings30} {l.bookings30 === 1 ? "booking" : "bookings"} · {formatCents(l.revenue30Cents)}
                </span>
                <button type="button" onClick={() => setEditing(editing === l.businessId ? null : l.businessId)} className={secondary} aria-expanded={editing === l.businessId}>
                  <Pencil className="h-4 w-4" /> Edit
                </button>
              </div>
              <p className="mt-1 text-sm text-[#C3CEDD]">
                Your cut: <b className="text-[#F4F6F9]">{describeNetworkCut(l.cut)}</b> · Plan: {l.coversPlan ? "you pay" : "they pay"}
              </p>
              {editing === l.businessId && (
                <LocationEditor
                  l={l}
                  networkName={networkName}
                  onClose={() => setEditing(null)}
                  onSaved={(next) => setLocations(locations.map((x) => (x.businessId === next.businessId ? next : x)))}
                  onRemoved={() => setLocations(locations.filter((x) => x.businessId !== l.businessId))}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ── Onboarding: every invite and location, from invite to first booking ─

const ago = (iso: string) => {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};

function OnboardingCard({ locations, invites }: { locations: NetworkLocation[]; invites: NetworkInvite[] }) {
  const rows = [
    ...invites.map((i) => ({
      id: i.id,
      name: i.location,
      sub: `Invited ${ago(i.createdAt)}${i.openedAt ? ` · opened ${ago(i.openedAt)}` : ""}${i.email ? ` · ${i.email}` : ""}`,
      steps: onboardingSteps({ invite: { openedAt: i.openedAt } }),
    })),
    ...locations.map((l) => ({
      id: l.businessId,
      name: l.name,
      sub: l.joinedAt ? `Joined ${ago(l.joinedAt)}` : "Joined",
      steps: onboardingSteps({ location: { ...l.setup, live: l.status === "live" && l.paidUp } }),
    })),
  ].sort((a, b) => onboardingProgress(a.steps).done - onboardingProgress(b.steps).done);
  if (!rows.length) return null;

  const live = locations.filter((l) => l.status === "live" && l.paidUp).length;
  const settingUp = locations.length - live;
  return (
    <section className={card} aria-labelledby="onboarding">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="onboarding" className="text-lg font-black">
          Onboarding
        </h2>
        <p className="text-sm text-[#C3CEDD]">
          <b className="text-emerald-300">{live} live</b> · <b className="text-[#F4F6F9]">{settingUp} setting up</b> · <b className="text-[#FFC42E]">{invites.length} invited</b>
        </p>
      </div>
      <p className="mt-1 text-sm text-[#8FA0B8]">Every location from invite to first booking, and what each one needs next.</p>
      <ul className="mt-3 divide-y divide-[#2A3D5E]">
        {rows.map((r) => {
          const next = nextOnboardingStep(r.steps);
          const { done, total } = onboardingProgress(r.steps);
          return (
            <li key={r.id} className="py-3">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <p className="font-extrabold">{r.name}</p>
                <p className="text-xs text-[#8FA0B8]">{r.sub}</p>
                <p className="ml-auto text-xs font-bold tabular-nums text-[#C3CEDD]">
                  {done} of {total}
                </p>
              </div>
              <ol className="mt-2 grid grid-cols-4 gap-1 sm:grid-cols-8" aria-label={`${r.name}: ${done} of ${total} steps done`}>
                {r.steps.map((s) => (
                  <StepChip key={s.key} s={s} next={next?.key === s.key} />
                ))}
              </ol>
              <p className={`mt-2 text-sm ${next ? "text-[#DCE4EE]" : "text-emerald-300"}`}>
                {next ? (
                  <>
                    <b className="text-[#FFC42E]">Next:</b> {ONBOARDING_NEXT[next.key]}
                  </>
                ) : (
                  "All set: live and taking bookings."
                )}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function StepChip({ s, next }: { s: OnboardingStep; next: boolean }) {
  return (
    <li
      className={`rounded-md px-1.5 py-1 text-[11px] font-bold leading-tight ${
        s.done ? "bg-emerald-400/15 text-emerald-300" : next ? "bg-[#FFC42E]/15 text-[#FFC42E] ring-1 ring-[#FFC42E]/50" : "bg-[#0E1A2B] text-[#8FA0B8]"
      }`}
    >
      <span className="flex items-center gap-1">
        {s.done && <Check className="h-3 w-3 shrink-0" aria-hidden />}
        {s.label}
      </span>
      {s.detail && <span className="block font-semibold opacity-80">{s.detail}</span>}
      <span className="sr-only">{s.done ? " (done)" : next ? " (next)" : " (to do)"}</span>
    </li>
  );
}

function StatusPill({ l }: { l: NetworkLocation }) {
  const [text, cls] =
    l.status === "live" && l.paidUp
      ? ["Live", "bg-emerald-400/15 text-emerald-300"]
      : !l.paidUp && l.coversPlan
        ? ["Needs your plan", "bg-[#FFC42E]/15 text-[#FFC42E]"]
        : ["Setting up", "bg-[#1C2F4A] text-[#C3CEDD]"];
  return <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${cls}`}>{text}</span>;
}

function CutFields({ type, value, onType, onValue }: { type: NetworkCutType; value: string; onType: (t: NetworkCutType) => void; onValue: (v: string) => void }) {
  return (
    <div>
      <span className={label}>Your cut of each booking</span>
      <div className="flex gap-2">
        <select className={`${input} !w-36`} value={type} onChange={(e) => onType(e.target.value as NetworkCutType)} aria-label="Cut type">
          <option value="percent">Percent</option>
          <option value="flat">Flat fee</option>
        </select>
        <div className="relative flex-1">
          {type === "flat" && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#8FA0B8]">$</span>}
          <input className={`${input} ${type === "flat" ? "pl-7" : "pr-8"}`} inputMode="decimal" value={value} onChange={(e) => onValue(e.target.value.replace(/[^\d.]/g, ""))} aria-label="Cut amount" />
          {type === "percent" && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-[#8FA0B8]">%</span>}
        </div>
      </div>
    </div>
  );
}

function CoversToggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#2A3D5E] p-3">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#FFC42E]" />
      <span className="text-sm">
        <b>We pay this location&rsquo;s Storage Network plan</b>
        <span className="block text-[#8FA0B8]">Billed to you monthly with your other covered locations. Unchecked: the location picks and pays its own plan.</span>
      </span>
    </label>
  );
}

function LocationEditor({
  l,
  networkName,
  onClose,
  onSaved,
  onRemoved,
}: {
  l: NetworkLocation;
  networkName: string;
  onClose: () => void;
  onSaved: (l: NetworkLocation) => void;
  onRemoved: () => void;
}) {
  const [f, setF] = useState({ location: l.location, type: l.cut.type, value: String(l.cut.value), covers: l.coversPlan });
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState("");
  const save = async () => {
    setBusy("save");
    setError("");
    const res = await updateNetworkLocation(l.businessId, { location: f.location, cutType: f.type, cutValue: Number(f.value), coversPlan: f.covers }).catch(() => fail);
    setBusy(null);
    if (!res.ok) return setError(res.error);
    onSaved({ ...l, location: f.location.trim(), name: networkLocationName(networkName, f.location), cut: { type: f.type, value: Number(f.value) || 0 }, coversPlan: f.covers });
    onClose();
  };
  const remove = async () => {
    if (!window.confirm(`Remove ${l.name} from your network? Their booking site keeps running on their own, and your cut stops.`)) return;
    setBusy("remove");
    const res = await removeNetworkLocation(l.businessId).catch(() => fail);
    setBusy(null);
    if (!res.ok) return setError(res.error);
    onRemoved();
  };
  return (
    <div className="mt-3 space-y-3 rounded-xl bg-[#0E1A2B] p-3 sm:p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className={label}>Location name</span>
          <input className={input} value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} maxLength={40} />
          <span className="mt-1 block text-xs text-[#8FA0B8]">Customers see “{networkLocationName(networkName, f.location)}”</span>
        </label>
        <CutFields type={f.type} value={f.value} onType={(type) => setF({ ...f, type })} onValue={(value) => setF({ ...f, value })} />
      </div>
      <CoversToggle on={f.covers} onChange={(covers) => setF({ ...f, covers })} />
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={save} disabled={!!busy} className={primary}>
          {busy === "save" && <Loader2 className="h-4 w-4 animate-spin" />} Save
        </button>
        <button type="button" onClick={onClose} className={secondary}>
          Cancel
        </button>
        <button type="button" onClick={remove} disabled={!!busy} className="ml-auto text-sm font-semibold text-[#8FA0B8] hover:text-red-400">
          {busy === "remove" ? "Removing…" : "Remove from network"}
        </button>
      </div>
    </div>
  );
}

// ── Invites ──────────────────────────────────────────────────────────────

function InviteCard({ network, invites, setInvites }: { network: ToteNetwork; invites: NetworkInvite[]; setInvites: (i: NetworkInvite[]) => void }) {
  const blank = { location: "", email: "", type: network.default_cut_type, value: String(network.default_cut_value), covers: network.default_covers_plan };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<string | null>(null);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await createNetworkInvite({ location: f.location, email: f.email, cutType: f.type, cutValue: Number(f.value), coversPlan: f.covers }).catch(() => fail);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setInvites([res.invite, ...invites]);
    setF(blank);
    copy(res.invite);
  };
  const copy = async (i: NetworkInvite) => {
    try {
      await navigator.clipboard.writeText(i.url);
      setCopied(i.id);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      /* blocked: the link is on screen */
    }
  };
  const revoke = async (i: NetworkInvite) => {
    if (!window.confirm(`Cancel the invite for ${i.location}? The link stops working.`)) return;
    const res = await revokeNetworkInvite(i.id).catch(() => fail);
    if (res.ok) setInvites(invites.filter((x) => x.id !== i.id));
  };
  const mailto = (i: NetworkInvite) =>
    `mailto:${encodeURIComponent(i.email ?? "")}?subject=${encodeURIComponent(`Join ${network.name} on Storage Network`)}&body=${encodeURIComponent(
      `Here's your link to set up the ${networkLocationName(network.name, i.location)} booking site:\n\n${i.url}\n\nIt takes a few minutes. You'll get your own dashboard for packages, bookings and payments.`,
    )}`;

  return (
    <section className={card}>
      <h2 className="text-lg font-black">Invite a location</h2>
      <p className="mt-1 text-sm text-[#C3CEDD]">Each location gets its own link. They set up their booking site under your brand, on the terms you pick here.</p>
      <form onSubmit={create} className="mt-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            <span className={label}>Location (city or area)</span>
            <input className={input} value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Dallas" maxLength={40} required />
            {f.location.trim() && <span className="mt-1 block text-xs text-[#8FA0B8]">Their site: “{networkLocationName(network.name, f.location)}”</span>}
          </label>
          <label>
            <span className={label}>Their email (optional)</span>
            <input className={input} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="owner@example.com" />
          </label>
        </div>
        <CutFields type={f.type} value={f.value} onType={(type) => setF({ ...f, type })} onValue={(value) => setF({ ...f, value })} />
        <CoversToggle on={f.covers} onChange={(covers) => setF({ ...f, covers })} />
        {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
        <button type="submit" disabled={busy} className={primary}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create invite link
        </button>
      </form>

      {invites.length > 0 && (
        <div className="mt-5">
          <p className={label}>Waiting to join</p>
          <ul className="divide-y divide-[#2A3D5E]">
            {invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-2 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{i.location}</p>
                  <p className="text-xs text-[#8FA0B8]">
                    {describeNetworkCut(i.cut)} · {i.coversPlan ? "you pay their plan" : "they pay their plan"}
                    {i.email ? ` · ${i.email}` : ""}
                  </p>
                  <p className="mt-1 break-all font-mono text-xs text-[#C3CEDD]">{i.url}</p>
                </div>
                <button type="button" onClick={() => copy(i)} className={secondary}>
                  {copied === i.id ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />} {copied === i.id ? "Copied" : "Copy"}
                </button>
                <a href={mailto(i)} className={secondary}>
                  <Mail className="h-4 w-4" /> Email
                </a>
                <button type="button" onClick={() => revoke(i)} aria-label={`Cancel invite for ${i.location}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-[#8FA0B8] hover:bg-[#1C2F4A] hover:text-red-400">
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// ── Plan, payouts, earnings ──────────────────────────────────────────────

function PlanCard({ covered, seatCents, active, status, hasCustomer }: { covered: number; seatCents: number; active: boolean; status: string; hasCustomer: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true);
    setError("");
    const res = await (active || hasCustomer ? openNetworkBillingPortal() : startNetworkSubscription()).catch(() => fail);
    if (!res.ok) {
      setBusy(false);
      return setError(res.error);
    }
    window.location.href = res.url;
  };
  const start = async () => {
    setBusy(true);
    setError("");
    const res = await startNetworkSubscription().catch(() => fail);
    if (!res.ok) {
      setBusy(false);
      return setError(res.error);
    }
    window.location.href = res.url;
  };
  return (
    <section className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-black">Your plan for covered locations</h2>
          <p className="mt-1 text-sm text-[#C3CEDD]">
            {covered === 0
              ? "You're not covering any location's plan. Each location pays its own."
              : `${covered} ${covered === 1 ? "location" : "locations"} × ${formatCents(seatCents)}/month = ${formatCents(covered * seatCents)}/month`}
          </p>
          <p className="mt-1 text-xs text-[#8FA0B8]">Adding or removing a covered location updates the bill, prorated.</p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${active ? "bg-emerald-400/15 text-emerald-300" : "bg-[#1C2F4A] text-[#C3CEDD]"}`}>
          {active ? (status === "past_due" ? "Payment due" : "Active") : "Not started"}
        </span>
      </div>
      {error && <p className="mt-2 text-sm text-red-400" role="alert">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {!active && covered > 0 && (
          <button type="button" onClick={start} disabled={busy} className={primary}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Start plan · {formatCents(covered * seatCents)}/month
          </button>
        )}
        {(active || hasCustomer) && (
          <button type="button" onClick={go} disabled={busy} className={secondary}>
            <CreditCard className="h-4 w-4" /> Manage billing
          </button>
        )}
      </div>
    </section>
  );
}

function PayoutsCard({ connected, ready = false }: { connected: boolean; ready?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true);
    setError("");
    const res = await connectNetworkStripe().catch(() => fail);
    if (!res.ok) {
      setBusy(false);
      return setError(res.error);
    }
    window.location.href = res.url;
  };
  return (
    <section className={`${card} ${ready ? "" : "border-[#FFC42E]/50"}`}>
      <h2 className="text-lg font-black">{ready ? "Payouts" : "Get paid your cut"}</h2>
      <p className="mt-1 text-sm text-[#C3CEDD]">
        {ready
          ? "Your Stripe account is connected. Your cut of each card booking is sent there a few days after the customer pays."
          : "Connect Stripe so your cut of each booking can be sent to you. Cuts collected before then wait for you."}
      </p>
      {error && <p className="mt-2 text-sm text-red-400" role="alert">{error}</p>}
      <button type="button" onClick={go} disabled={busy} className={`mt-3 ${ready ? secondary : primary}`}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} {ready ? "Open Stripe settings" : connected ? "Finish Stripe setup" : "Connect Stripe"}
      </button>
    </section>
  );
}

const EARNING_LABEL: Record<string, string> = { held: "On the way", processing: "On the way", paid: "Paid", owed: "Owed by location", void: "Cancelled" };

function EarningsCard({ earnings }: { earnings: Dash["earnings"] }) {
  return (
    <section className={card}>
      <h2 className="text-lg font-black">Your cut, booking by booking</h2>
      {earnings.length === 0 ? (
        <p className="mt-2 text-sm text-[#C3CEDD]">Nothing yet. Your cut shows here as each location takes bookings.</p>
      ) : (
        <div className="-mx-4 mt-3 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <table className="w-full min-w-[30rem] text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-[#8FA0B8]">
              <tr>
                <th className="py-2 font-bold">Date</th>
                <th className="py-2 font-bold">Location</th>
                <th className="py-2 text-right font-bold">Booking</th>
                <th className="py-2 text-right font-bold">Your cut</th>
                <th className="py-2 pl-3 font-bold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A3D5E]">
              {earnings.map((e) => (
                <tr key={e.id}>
                  <td className="py-2 text-[#C3CEDD]">{new Date(e.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</td>
                  <td className="py-2">{e.location}</td>
                  <td className="py-2 text-right text-[#C3CEDD]">{formatCents(e.bookingCents)}</td>
                  <td className="py-2 text-right font-bold">{formatCents(e.amountCents)}</td>
                  <td className={`py-2 pl-3 ${e.status === "paid" ? "text-emerald-300" : e.status === "owed" ? "text-[#FFC42E]" : "text-[#8FA0B8]"}`}>{EARNING_LABEL[e.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-[#8FA0B8]">
        Card bookings: your cut is taken from the payment and paid to you automatically. Bookings paid another way show as owed, for you to settle with the location.
      </p>
    </section>
  );
}

// ── Brand and defaults ───────────────────────────────────────────────────

function BrandCard({ network, setNetwork }: { network: ToteNetwork; setNetwork: (n: ToteNetwork) => void }) {
  const [f, setF] = useState({
    name: network.name,
    brandColor: network.brand_color,
    websiteUrl: network.website_url ?? "",
    contactEmail: network.contact_email ?? "",
    type: network.default_cut_type,
    value: String(network.default_cut_value),
    covers: network.default_covers_plan,
  });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await updateToteNetwork({
      name: f.name,
      brandColor: f.brandColor,
      websiteUrl: f.websiteUrl,
      contactEmail: f.contactEmail,
      defaultCutType: f.type,
      defaultCutValue: Number(f.value),
      defaultCoversPlan: f.covers,
    }).catch(() => fail);
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    setNetwork(res.network);
    setMsg({ ok: true, text: "Saved. Every location's site now shows it." });
  };
  const upload = async (file: File) => {
    setUploading(true);
    setMsg(null);
    const fd = new FormData();
    fd.append("file", file);
    const res = await uploadToteNetworkLogo(fd).catch(() => fail);
    setUploading(false);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    setNetwork({ ...network, logo_url: res.url });
    setMsg({ ok: true, text: "Logo updated on every location's site." });
  };

  return (
    <form onSubmit={save} className={`${card} space-y-4`}>
      <div>
        <h2 className="text-lg font-black">Your brand</h2>
        <p className="mt-1 text-sm text-[#C3CEDD]">Shown on every location&rsquo;s booking site. Locations can&rsquo;t change it.</p>
      </div>
      <div className="flex items-center gap-3">
        <BrandMark network={{ ...network, name: f.name || network.name, brand_color: f.brandColor }} size="h-14 w-14" />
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
        <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className={secondary}>
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} {network.logo_url ? "Replace logo" : "Upload logo"}
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className={label}>Company name</span>
          <input className={input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={60} required />
        </label>
        <label>
          <span className={label}>Brand color</span>
          <div className="flex items-center gap-2">
            <input type="color" value={f.brandColor} onChange={(e) => setF({ ...f, brandColor: e.target.value })} className="h-10 w-14 cursor-pointer rounded border border-[#2A3D5E] bg-[#0E1A2B]" aria-label="Brand color" />
            <input className={input} value={f.brandColor} onChange={(e) => setF({ ...f, brandColor: e.target.value })} aria-label="Brand color hex" />
          </div>
        </label>
        <label>
          <span className={label}>Website (linked from each site)</span>
          <input className={input} value={f.websiteUrl} onChange={(e) => setF({ ...f, websiteUrl: e.target.value })} placeholder="https://yourcompany.com" />
        </label>
        <label>
          <span className={label}>Contact email</span>
          <input className={input} type="email" value={f.contactEmail} onChange={(e) => setF({ ...f, contactEmail: e.target.value })} />
        </label>
      </div>
      <div className="rounded-xl bg-[#0E1A2B] p-3 sm:p-4">
        <p className="mb-3 text-sm font-bold">New invites start with</p>
        <div className="space-y-3">
          <CutFields type={f.type} value={f.value} onType={(type) => setF({ ...f, type })} onValue={(value) => setF({ ...f, value })} />
          <CoversToggle on={f.covers} onChange={(covers) => setF({ ...f, covers })} />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className={primary}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
        </button>
        {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
      </div>
    </form>
  );
}


// ── Rental terms ─────────────────────────────────────────────────────────

function TermsCard({ network, setNetwork }: { network: ToteNetwork; setNetwork: (n: ToteNetwork) => void }) {
  const [text, setText] = useState(network.terms ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await updateNetworkTerms(text).catch(() => fail);
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    setNetwork(res.network);
    setMsg({ ok: true, text: res.network.terms ? "Saved. New bookings at every location sign them." : "Removed. New bookings sign the standard terms only." });
  };
  return (
    <form onSubmit={save} className={`${card} space-y-3`}>
      <div>
        <h2 className="text-lg font-black">Your rental terms</h2>
        <p className="mt-1 text-sm text-[#C3CEDD]">
          Optional. Paste {network.name}&rsquo;s own rental terms and every location&rsquo;s customers sign them when they book. Yours apply first. Storage Network&rsquo;s standard
          agreement covers anything yours don&rsquo;t: card on file, damage and late fees, cancellations, liability, e-signature. Bookings already made keep the version they signed.
        </p>
      </div>
      <textarea
        className={`${input} min-h-[10rem] font-mono text-xs leading-relaxed`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={20000}
        placeholder={"Paste your terms. Leave a blank line between paragraphs.\n\n- Lines starting with a dash become a list."}
        aria-label="Your rental terms"
      />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className={primary}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save terms
        </button>
        <span className="text-xs text-[#8FA0B8]">{text.length.toLocaleString()} / 20,000</span>
        {network.terms_updated_at && <span className="text-xs text-[#8FA0B8]">Last updated {new Date(network.terms_updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>}
        {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
      </div>
    </form>
  );
}

// ── Analytics ────────────────────────────────────────────────────────────

const sourceName = (s: BookingSource | "unknown") => (s === "unknown" ? "Not tracked (older bookings)" : SOURCE_LABEL[s]);
const shortDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function Growth({ label: l, now, before, fmt }: { label: string; now: number; before: number; fmt: (n: number) => string }) {
  const change = changeLabel(now, before);
  const up = now > before;
  return (
    <div className="rounded-xl bg-[#0E1A2B] p-3">
      <p className="text-xs font-bold uppercase tracking-wider text-[#8FA0B8]">{l}</p>
      <p className="mt-1 text-xl font-black">{fmt(now)}</p>
      <p className="text-xs text-[#C3CEDD]">
        <span className={up ? "font-bold text-emerald-300" : "font-bold text-[#C3CEDD]"}>{change}</span> vs the 30 days before ({fmt(before)})
      </p>
    </div>
  );
}

function AnalyticsCard({ a }: { a: NetworkAnalytics }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...a.weeks.map((w) => w.bookings));
  const total90 = a.sources.reduce((n, s) => n + s.bookings, 0);
  const shown = hover ?? a.weeks.length - 1;
  const w = a.weeks[shown];
  return (
    <section className={`${card} space-y-5`}>
      <div>
        <h2 className="text-lg font-black">Network growth</h2>
        <p className="mt-1 text-sm text-[#C3CEDD]">Every location&rsquo;s bookings since joining, and where customers come from.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Growth label="Bookings, 30 days" now={a.growth.bookings} before={a.growth.prevBookings} fmt={String} />
        <Growth label="Network sales, 30 days" now={a.growth.cents} before={a.growth.prevCents} fmt={formatCents} />
        <Growth label="Locations" now={a.growth.locations} before={a.growth.prevLocations} fmt={String} />
      </div>

      <div>
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <p className="text-sm font-bold">Bookings by week</p>
          <p className="text-xs text-[#C3CEDD]" aria-live="polite">
            Week of {shortDate(w.start)}: <strong className="text-[#F4F6F9]">{w.bookings}</strong> booking{w.bookings === 1 ? "" : "s"} · {formatCents(w.cents)}
          </p>
        </div>
        <div className="flex h-32 items-end gap-[2px] border-b border-[#2A3D5E]" role="img" aria-label={`Bookings by week, last 12 weeks: ${a.weeks.map((x) => x.bookings).join(", ")}`}>
          {a.weeks.map((x, i) => (
            <button
              key={x.start}
              type="button"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-label={`Week of ${shortDate(x.start)}: ${x.bookings} bookings, ${formatCents(x.cents)}`}
              className="flex h-full flex-1 items-end justify-center"
            >
              <span
                className={`block w-full max-w-[28px] rounded-t ${i === shown ? "bg-[#FFC42E]" : "bg-[#FFC42E]/55"}`}
                style={{ height: x.bookings ? `${Math.max(4, (x.bookings / max) * 100)}%` : "2px" }}
              />
            </button>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-[#8FA0B8]">
          <span>{shortDate(a.weeks[0].start)}</span>
          <span>This week</span>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <p className="mb-2 text-sm font-bold">Where bookings come from <span className="font-normal text-[#8FA0B8]">· 90 days</span></p>
          {a.sources.length === 0 ? (
            <p className="text-sm text-[#C3CEDD]">No bookings yet. Each one shows its source here: Instagram, your website, Google and more.</p>
          ) : (
            <ul className="space-y-2">
              {a.sources.map((s) => (
                <li key={s.source}>
                  <div className="flex justify-between text-sm">
                    <span>{sourceName(s.source)}</span>
                    <span className="text-[#C3CEDD]">
                      <strong className="text-[#F4F6F9]">{s.bookings}</strong> · {Math.round((s.bookings / total90) * 100)}% · {formatCents(s.cents)}
                    </span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-[#0E1A2B]">
                    <div className="h-2 rounded-full bg-[#FFC42E]" style={{ width: `${(s.bookings / total90) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {a.details.length > 0 && (
            <div className="mt-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#8FA0B8]">Top campaigns and sites</p>
              <ul className="mt-1 space-y-0.5 text-sm text-[#C3CEDD]">
                {a.details.map((d) => (
                  <li key={`${d.source}|${d.detail}`} className="flex justify-between gap-2">
                    <span className="truncate">
                      {SOURCE_LABEL[d.source]} · {d.detail}
                    </span>
                    <span className="text-[#F4F6F9]">{d.bookings}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="mt-3 text-xs text-[#8FA0B8]">
            Tip: tag each location&rsquo;s Instagram link with <code className="text-[#DCE4EE]">?utm_source=instagram&amp;utm_campaign=houston</code> to see which pages book.
          </p>
        </div>
        <div>
          <p className="mb-2 text-sm font-bold">Markets <span className="font-normal text-[#8FA0B8]">· 90 days</span></p>
          {a.markets.length === 0 ? (
            <p className="text-sm text-[#C3CEDD]">Invite your first location to see markets here.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-[#8FA0B8]">
                <tr>
                  <th className="py-1 font-bold">Location</th>
                  <th className="py-1 text-right font-bold">Bookings</th>
                  <th className="py-1 text-right font-bold">Sales</th>
                  <th className="py-1 pl-3 font-bold">Top source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2A3D5E]">
                {a.markets.map((m) => (
                  <tr key={m.id}>
                    <td className="py-1.5">{m.name}</td>
                    <td className="py-1.5 text-right font-bold">{m.bookings}</td>
                    <td className="py-1.5 text-right text-[#C3CEDD]">{formatCents(m.cents)}</td>
                    <td className="py-1.5 pl-3 text-[#C3CEDD]">{m.topSource ? SOURCE_LABEL[m.topSource] : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
}
