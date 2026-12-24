"use client";

// Gifts: totes realtors on Storage Network send clients as closing gifts,
// delivered by this business. Jobs come first; each opens on its own page.
// Not taking them yet: what it is, and the switch.
// Addresses: ?tab=gifts#g-<id>, #done, #setup

import { useCallback, useEffect, useState } from "react";
import { Check, ChevronRight, Gift, Loader2, MapPin, Settings2 } from "lucide-react";
import { setToteBusinessGiftSettings, type ToteBusiness } from "@/app/actions/tote-business";
import { listInstallerToteJobs, markGiftDelivered, markGiftReturned, type InstallerToteJob } from "@/app/actions/realtor-gift-fulfillment";
import { billingAllowsLive, formatCents } from "@/lib/tote-business";
import type { SettingsId } from "@/lib/rental-settings";
import { AreaBar, MenuRow, Spinner, Toast, groupTitle, list, reachBtn, row, usePlace } from "./area-ui";
import { SaveBar, card, input, label, type SaveNote } from "./settings-ui";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "No date yet");
const dayTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-US", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }) : "To be scheduled";
const digits = (s: string) => s.replace(/\D/g, "");
const totes = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "tote" : "totes"}`;
/** Where the totes go next */
const nextDate = (j: InstallerToteJob) => (j.status === "assigned" ? j.delivery_window_start : j.pickup_window_start);

export default function GiftsPanel({
  biz,
  setBiz,
  page,
  onPage,
  onBack,
  onHome,
  onSettings,
  onPlan,
}: {
  biz: ToteBusiness;
  setBiz: (b: ToteBusiness) => void;
  page: string | null;
  onPage: (id: string) => void;
  onBack: () => void;
  onHome: () => void;
  onSettings: (to: SettingsId) => void;
  onPlan: () => void;
}) {
  const [jobs, setJobs] = useState<InstallerToteJob[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [toast, setToast] = useState("");
  const load = useCallback(() => {
    setFailed(false);
    listInstallerToteJobs()
      .then(setJobs)
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const on = biz.realtor_gifts_opt_in;
  const all = jobs ?? [];
  const job = page?.startsWith("g-") ? (all.find((j) => `g-${j.id}` === page) ?? null) : null;
  const waiting = !!page?.startsWith("g-") && jobs === null && !failed;
  const at = job || waiting || page === "done" || (page === "setup" && on) ? page : null;
  const { heading, leaving } = usePlace(at);
  const open = (id: string) => {
    leaving();
    setToast("");
    onPage(id);
  };
  const byDate = (a: InstallerToteJob, b: InstallerToteJob) => (nextDate(a) ?? "9999").localeCompare(nextDate(b) ?? "9999");
  const deliver = all.filter((j) => j.status === "assigned").sort(byDate);
  // Ready early goes first
  const pickup = all.filter((j) => j.status === "delivered").sort((a, b) => Number(!a.pickup_early_requested_at) - Number(!b.pickup_early_requested_at) || byDate(a, b));
  const done = all.filter((j) => j.status === "returned").reverse();
  const paid = done.filter((j) => j.paid_at).reduce((n, j) => n + j.payout_cents, 0);

  const h1 = (text: string) => (
    <h1 ref={heading} tabIndex={-1} className="mb-4 text-2xl font-black outline-none">
      {text}
    </h1>
  );
  const group = (id: string, title: string, items: InstallerToteJob[]) =>
    items.length > 0 && (
      <section aria-labelledby={id}>
        <h2 id={id} className={groupTitle}>
          {title} <span className="tabular-nums">{items.length}</span>
        </h2>
        <ul className={list}>
          {items.map((j) => (
            <li key={j.id}>
              <button type="button" onClick={() => open(`g-${j.id}`)} className={`${row} min-h-14`}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{j.recipient_name}</span>
                  <span className="block text-sm text-slate-400">
                    {totes(j.tote_count)}, you earn {formatCents(j.payout_cents)}
                  </span>
                </span>
                <span className={`shrink-0 text-sm ${j.status === "delivered" && j.pickup_early_requested_at ? "font-semibold text-amber-300" : "text-slate-300"}`}>
                  {j.status === "delivered" && j.pickup_early_requested_at ? "Ready early" : day(nextDate(j))}
                </span>
                <ChevronRight className="-ml-1.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <div className="mx-auto max-w-2xl">
      {at === null ? (
        <>
          <AreaBar back="Home" onBack={onHome} />
          {h1("Realtor gifts")}
          <div className="space-y-6">
            {on && !billingAllowsLive(biz) && (
              <button type="button" onClick={onPlan} className="flex min-h-12 w-full items-center rounded-2xl bg-amber-400/15 px-4 py-3 text-left text-sm font-semibold text-amber-200">
                Gift jobs start once your plan is active. See your plan.
              </button>
            )}
            {!on && <Join biz={biz} setBiz={setBiz} onSettings={onSettings} onPlan={onPlan} onJoined={() => setToast("You're in. New gift jobs show up here and in your email.")} />}
            {failed ? (
              <div className="rounded-2xl bg-slate-900 p-4 text-sm">
                <p>We couldn&apos;t load your gift jobs.</p>
                <button type="button" onClick={load} className="mt-1 min-h-11 font-semibold text-yellow-400">
                  Try again
                </button>
              </div>
            ) : jobs === null ? (
              on && <Spinner />
            ) : (
              <>
                {group("deliver", "To drop off", deliver)}
                {group("pickup", "To pick up", pickup)}
                {on && !deliver.length && !pickup.length && (
                  <div className="rounded-2xl bg-slate-900 p-4 text-sm text-slate-300">
                    <p className="text-base font-bold text-white">{done.length ? "No gift jobs right now" : "You're ready for your first gift"}</p>
                    <p className="mt-1">When a realtor sends one in your delivery area, it shows up here and in your email.</p>
                  </div>
                )}
              </>
            )}
            {(on || done.length > 0) && (
              <ul className={list} aria-label="More">
                {on && <MenuRow icon={Settings2} title="What you can take" now={totes(biz.gift_tote_stock)} onOpen={() => open("setup")} />}
                {done.length > 0 && <MenuRow icon={Check} title="Finished" now={paid ? `${formatCents(paid)} paid` : String(done.length)} onOpen={() => open("done")} />}
              </ul>
            )}
          </div>
        </>
      ) : at === "setup" ? (
        <>
          <AreaBar back="Realtor gifts" onBack={onBack} />
          {h1("What you can take")}
          <Setup
            biz={biz}
            setBiz={setBiz}
            onDone={(text) => {
              setToast(text);
              onBack();
            }}
          />
        </>
      ) : at === "done" ? (
        <>
          <AreaBar back="Realtor gifts" onBack={onBack} />
          {h1("Finished")}
          {jobs === null && !failed ? (
            <Spinner />
          ) : done.length ? (
            <ul className={list}>
              {done.map((j) => (
                <li key={j.id} className="flex min-h-14 items-center gap-3 px-3.5 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{j.recipient_name}</span>
                    <span className="block text-sm text-slate-400">
                      {totes(j.tote_count)}
                      {j.returned_at ? `, back ${day(j.returned_at)}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-bold">{formatCents(j.payout_cents)}</span>
                    <span className={`block text-sm ${j.paid_at ? "text-emerald-300" : "text-slate-400"}`}>{j.paid_at ? "Paid" : "On its way"}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-2xl bg-slate-900 p-4 text-sm text-slate-300">Finished gift jobs show up here with what you were paid.</p>
          )}
        </>
      ) : !job ? (
        <>
          <AreaBar back="Realtor gifts" onBack={onBack} />
          <Spinner />
        </>
      ) : (
        <>
          <AreaBar back="Realtor gifts" onBack={onBack} />
          {h1(job.recipient_name)}
          <JobPage
            key={job.id}
            job={job}
            onMoved={(to) => {
              setJobs((l) => (l ?? []).map((j) => (j.id === job.id ? { ...j, status: to } : j)));
              setToast(to === "delivered" ? "Marked as dropped off." : `Picked up. ${formatCents(job.payout_cents)} is on its way to you.`);
              onBack();
            }}
          />
        </>
      )}
      <Toast>{toast}</Toast>
    </div>
  );
}

const OOPS = "Something went wrong. Try again.";

function useGiftForm(biz: ToteBusiness, setBiz: (b: ToteBusiness) => void) {
  const start = { stock: String(biz.gift_tote_stock || ""), capacity: String(biz.gift_capacity || "") };
  const [f, setF] = useState(start);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<SaveNote>(null);
  const save = async (optIn: boolean) => {
    setBusy(true);
    setNote(null);
    const res = await setToteBusinessGiftSettings({ optIn, stock: Number(f.stock), capacity: Number(f.capacity) }).catch(() => ({ ok: false as const, error: OOPS }));
    setBusy(false);
    if (!res.ok) {
      setNote({ ok: false, text: res.error });
      return false;
    }
    setBiz(res.business);
    return true;
  };
  const fields = (
    <div className="grid grid-cols-2 items-end gap-3">
      <label>
        <span className={label}>Totes to set aside</span>
        <input className={input} inputMode="numeric" value={f.stock} onChange={(e) => setF((x) => ({ ...x, stock: digits(e.target.value) }))} placeholder="30" required />
      </label>
      <label>
        <span className={label}>Gifts at one time</span>
        <input className={input} inputMode="numeric" value={f.capacity} onChange={(e) => setF((x) => ({ ...x, capacity: digits(e.target.value) }))} placeholder="2" required />
      </label>
    </div>
  );
  return { fields, busy, note, save, dirty: f.stock !== start.stock || f.capacity !== start.capacity };
}

function Join({ biz, setBiz, onSettings, onPlan, onJoined }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void; onSettings: (to: SettingsId) => void; onPlan: () => void; onJoined: () => void }) {
  const { fields, busy, note, save } = useGiftForm(biz, setBiz);
  const needs = [
    { ok: !!biz.home_zip, text: "Delivery area set", fix: "Set your delivery area", go: () => onSettings("service-area") },
    { ok: biz.payments_enabled, text: "Card payments on", fix: "Turn on card payments", go: () => onSettings("payments") },
    { ok: billingAllowsLive(biz), text: "Plan active", fix: "Start your plan", go: onPlan },
  ];
  const missing = needs.filter((n) => !n.ok);
  return (
    <section className={card}>
      <Gift className="h-7 w-7 text-yellow-400" aria-hidden />
      <h2 className="mt-3 text-xl font-extrabold leading-tight">Deliver closing gifts for realtors</h2>
      <p className="mt-2 text-slate-300">
        Realtors on Storage Network give clients a tote rental when they close on a home. You drop off and pick up the ones in your area, and get your full price in your Stripe account once the totes are back.
      </p>
      {missing.length > 0 ? (
        <div className="mt-4">
          <p className="mb-1.5 text-sm font-semibold text-slate-300">First, finish {missing.length === 1 ? "this" : "these"}:</p>
          <ul className="divide-y divide-slate-800 overflow-hidden rounded-xl bg-slate-950">
            {missing.map((n) => (
              <li key={n.fix}>
                <button type="button" onClick={n.go} className={`${row} min-h-12`}>
                  <span className="flex-1 font-semibold">{n.fix}</span>
                  <ChevronRight className="h-4 w-4 text-slate-600" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <form
          className="mt-4 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await save(true)) onJoined();
          }}
        >
          {fields}
          <button type="submit" disabled={busy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Start taking gift jobs
          </button>
          {note && !note.ok && (
            <p className="text-sm font-semibold text-red-400" role="alert">
              {note.text}
            </p>
          )}
        </form>
      )}
    </section>
  );
}

function Setup({ biz, setBiz, onDone }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void; onDone: (text: string) => void }) {
  const { fields, busy, note, save, dirty } = useGiftForm(biz, setBiz);
  return (
    <div className="space-y-4">
      <form
        className={`${card} space-y-4`}
        onSubmit={async (e) => {
          e.preventDefault();
          if (await save(true)) onDone("Saved.");
        }}
      >
        {fields}
        <p className="text-sm text-slate-400">We take each gift&apos;s totes off this number, and add them back when you pick them up.</p>
        <SaveBar busy={busy} dirty={dirty} note={note} />
      </form>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          if (window.confirm("Stop taking gift jobs? You'll still finish the ones you have.") && (await save(false))) onDone("You won't get new gift jobs.");
        }}
        className="min-h-11 px-1 text-sm font-semibold text-slate-400 hover:text-red-400 disabled:opacity-60"
      >
        Stop taking gift jobs
      </button>
    </div>
  );
}

function JobPage({ job: j, onMoved }: { job: InstallerToteJob; onMoved: (to: "delivered" | "returned") => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const move = async (to: "delivered" | "returned") => {
    setBusy(true);
    setError("");
    const res = await (to === "delivered" ? markGiftDelivered(j.id) : markGiftReturned(j.id)).catch(() => ({ ok: false, error: OOPS }));
    setBusy(false);
    if (!res.ok) setError(res.error ?? OOPS);
    else onMoved(to);
  };
  const dropping = j.status === "assigned";
  const line = (k: string, v: React.ReactNode) => (
    <div className="flex gap-4 px-3.5 py-3">
      <dt className="w-24 shrink-0 text-slate-400">{k}</dt>
      <dd className="min-w-0 flex-1 font-semibold">{v}</dd>
    </div>
  );
  return (
    <div className="space-y-4">
      {!dropping && j.status === "delivered" && j.pickup_early_requested_at && <p className="rounded-2xl bg-amber-400/15 px-4 py-3 text-sm font-semibold text-amber-200">They&apos;re done early and ready for pickup.</p>}
      <dl className={list}>
        {j.status !== "returned" && line(dropping ? "Drop off" : "Pick up", dayTime(nextDate(j)))}
        {j.delivery_address && line("Address", j.delivery_address)}
        {line("Totes", `${j.tote_count} (${j.package_name}), ${j.duration_days} days`)}
        {line("You earn", `${formatCents(j.payout_cents)}${j.status === "returned" ? (j.paid_at ? ", paid" : ", on its way") : " once they're picked up"}`)}
      </dl>
      {j.delivery_address && j.status !== "returned" && (
        <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(j.delivery_address)}`} target="_blank" rel="noopener noreferrer" className={reachBtn}>
          <MapPin className="h-4 w-4" aria-hidden /> Open in Maps
        </a>
      )}
      {error && (
        <p className="text-sm font-semibold text-red-400" role="alert">
          {error}
        </p>
      )}
      {j.status !== "returned" && (
        <button type="button" disabled={busy} onClick={() => move(dropping ? "delivered" : "returned")} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {dropping ? "I dropped off the totes" : "I picked up the totes"}
        </button>
      )}
    </div>
  );
}
