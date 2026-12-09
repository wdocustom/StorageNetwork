"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — what the customer sees at /projects/<token>
//
//   ┌──────────────────────────────┬───────────────────┐
//   │ installer · project name     │                   │
//   │ 3D view (turn it, no edits)  │  price · deposit  │
//   │                              │  note · Book      │
//   │ the basics, by section       │  installer        │
//   └──────────────────────────────┴───────────────────┘
// On a phone: view, then the price card, then the basics.
//
// Book: their name, email and phone make a lead at the project's price
// (server side), then the same booking modal as the installer's other
// services takes the address, the date and the deposit.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { Check, CheckCircle2, Loader2, Phone } from "lucide-react";
import StructurePreview3D from "@/components/structures/StructurePreview3D";
import BookingModal from "@/components/booking/BookingModal";
import { useCurrency } from "@/components/currency/CurrencyContext";
import { startStructureBooking } from "@/app/actions/structure-projects";
import { frameStructure } from "@/lib/structures/framing";
import { customerBasics, projectHeadline } from "@/lib/structures/projects";
import type { CustomerProject } from "@/lib/server/structure-project-page";
import type { BuildProgress } from "@/lib/structures/build-progress";
import { formatCurrency } from "@/utils/paymentHelpers";


/** `sample`: the demo page installers see; booking only explains itself */
export default function ProjectCustomerView({ project, sample = false }: { project: CustomerProject; sample?: boolean }) {
  const { spec, installer } = project;
  const cur = useCurrency().currency;
  const money = (n: number) => formatCurrency(n, cur);
  const framing = useMemo(() => frameStructure(spec), [spec]);
  const basics = useMemo(() => customerBasics(spec, framing), [spec, framing]);
  const kind = spec.kind === "coop" ? "coop" : "shed";

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <header className="border-b border-slate-800 bg-slate-900 px-4 sm:px-[5vw]">
        <div className="mx-auto flex min-h-16 max-w-[1200px] items-center gap-3 py-3">
          {installer.avatarUrl ? (
            <Image src={installer.avatarUrl} alt="" width={40} height={40} className="h-10 w-10 rounded-full object-cover" unoptimized />
          ) : (
            <span aria-hidden className="grid h-10 w-10 place-items-center rounded-full bg-slate-900 text-lg font-extrabold text-slate-100">
              {installer.name.slice(0, 1)}
            </span>
          )}
          <p className="min-w-0 leading-tight">
            <b className="block truncate">{installer.name}</b>
            {installer.location && <span className="text-sm text-slate-300">{installer.location}</span>}
          </p>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1200px] gap-6 px-4 py-6 sm:px-[5vw] lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <h1 className="text-[clamp(26px,3.2vw,38px)] font-extrabold leading-tight">{project.name}</h1>
          <p className="mt-1 text-slate-200">
            {projectHeadline(spec)}, designed by {installer.name}. Drag to turn it.
          </p>
          <StructurePreview3D spec={spec} className="mt-4 h-[clamp(320px,55vh,560px)]" />
        </div>

        <aside className="lg:row-span-2">
          <div className="lg:sticky lg:top-6">
            <PriceCard project={project} money={money} kind={kind} sample={sample} />
          </div>
        </aside>

        {project.progress && <ProgressCard progress={project.progress} installer={installer.name} kind={kind} />}

        <section aria-labelledby="basics-heading" className="min-w-0">
          <h2 id="basics-heading" className="text-lg font-extrabold">
            What you&apos;re getting
          </h2>
          <div className="mt-3 grid items-start gap-3 sm:grid-cols-2">
            {basics.map((s) => (
              <section key={s.id} aria-labelledby={`basics-${s.id}`} className="rounded-xl border border-slate-800 bg-slate-900">
                <h3 id={`basics-${s.id}`} className="border-b border-slate-800 px-3 py-2.5 text-[15px] font-bold">
                  {s.title}
                </h3>
                <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-1.5 px-3 py-2.5 text-sm">
                  {s.rows.map((r, i) => (
                    <div key={i} className="contents">
                      <dt className="text-slate-400">{r.label}</dt>
                      <dd>{r.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

function PriceCard({ project, money, kind, sample }: { project: CustomerProject; money: (n: number) => string; kind: string; sample: boolean }) {
  const { price, deposit, installer } = project;
  const [form, setForm] = useState(false);
  const [name, setName] = useState(project.customerName);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booking, setBooking] = useState<{ leadId: string; totalPrice: number; depositAmount: number } | null>(null);
  const [booked, setBooked] = useState(project.booked);

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sample) return setError("This is a sample. On a real project, this opens booking: the address, a date, and the deposit, paid to the installer.");
    setBusy(true);
    setError(null);
    const res = await startStructureBooking(project.token, { name, email, phone });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setBooking({ leadId: res.leadId, totalPrice: res.totalPrice, depositAmount: res.depositAmount });
  };

  const field = "mt-1 block min-h-11 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-[15px] outline-none focus:border-yellow-400 focus:ring-2 focus:ring-yellow-400/30";

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      {price ? (
        <>
          <p className="text-sm font-semibold text-slate-300">Built and installed</p>
          <p className="text-4xl font-extrabold tabular-nums">{money(price)}</p>
          {deposit !== null && (
            <dl className="mt-3 space-y-1 border-t border-slate-800 pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-300">Deposit to book</dt>
                <dd className="font-bold tabular-nums">{money(deposit)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-300">At the build</dt>
                <dd className="tabular-nums">{money(Math.max(0, price - deposit))}, plus any sales tax</dd>
              </div>
            </dl>
          )}
        </>
      ) : (
        <p className="text-sm text-slate-200">{installer.name} is still pricing this {kind}. You&apos;ll be able to book here once the price is in.</p>
      )}

      {project.note && <p className="mt-4 whitespace-pre-line rounded-xl bg-slate-800/60 p-3 text-sm text-slate-100">{project.note}</p>}

      {booked ? (
        <p className="mt-4 flex items-start gap-2 rounded-xl bg-emerald-500/10 p-3 text-sm font-semibold text-emerald-100">
          <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none" /> Booked. Your deposit is paid, and {installer.name} will be in touch about the build.
        </p>
      ) : price && deposit !== null ? (
        form ? (
          <form onSubmit={(e) => void start(e)} className="mt-4 space-y-3">
            <label className="block text-sm font-medium">
              Your name
              <input required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={120} className={field} />
            </label>
            <label className="block text-sm font-medium">
              Email
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={200} className={field} />
            </label>
            <label className="block text-sm font-medium">
              Phone
              <input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" maxLength={40} className={field} />
            </label>
            {error && (
              <p role="alert" className="text-sm text-red-300">
                {error}
              </p>
            )}
            <button type="submit" disabled={busy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 px-4 font-semibold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Continue to the address and date
            </button>
          </form>
        ) : (
          <button type="button" onClick={() => setForm(true)} className="mt-4 flex min-h-12 w-full items-center justify-center rounded-xl bg-yellow-400 px-4 text-base font-semibold text-slate-950 hover:bg-yellow-300">
            Book and pay the {money(deposit)} deposit
          </button>
        )
      ) : null}

      <div className="mt-4 border-t border-slate-800 pt-3 text-sm text-slate-200">
        Questions about the design? Ask {installer.name}
        {installer.phone ? (
          <a href={`tel:${installer.phone}`} className="mt-1 flex min-h-11 items-center gap-1.5 font-semibold text-yellow-300">
            <Phone className="h-4 w-4" /> {installer.phone}
          </a>
        ) : (
          "."
        )}
        {installer.slug && (
          <a href={`/p/${installer.slug}`} className="block font-semibold text-yellow-300 underline underline-offset-2">
            See their work
          </a>
        )}
      </div>

      {booking && (
        <BookingModal
          isOpen
          onClose={() => setBooking(null)}
          leadId={booking.leadId}
          depositAmount={booking.depositAmount}
          totalPrice={booking.totalPrice}
          installerId={installer.id}
          source="partner_link"
          customerEmail={email}
          customerName={name}
          installerLeadTime={installer.leadTimeDays}
          installerWorkingDays={installer.workingDays}
          schedulingEnabled={installer.schedulingEnabled}
          totalCols={0}
          onSuccess={() => setBooked(true)}
        />
      )}
    </div>
  );
}

/** A date in the reader's own time zone: the server's page says it in UTC, then the browser puts it right */
function Day({ iso }: { iso: string }) {
  const [local, setLocal] = useState(false);
  useEffect(() => setLocal(true), []);
  return <time dateTime={iso}>{new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(local ? {} : { timeZone: "UTC" }) })}</time>;
}

/** How far along the build is: the steps the builder has marked done in their guide */
function ProgressCard({ progress, installer, kind }: { progress: BuildProgress; installer: string; kind: string }) {
  const { done, total, phases, steps, lastAt } = progress;
  const finished = done === total;
  return (
    <section aria-labelledby="progress-heading" className="min-w-0 rounded-xl border border-slate-800 bg-slate-900 p-4">
      <h2 id="progress-heading" className="text-lg font-extrabold">
        {finished ? `Your ${kind} is built` : `Your ${kind} is being built`}
      </h2>
      <p className="mt-1 text-sm text-slate-300">
        {installer} has done {done} of {total} steps
        {lastAt && (
          <>
            , most recently on <Day iso={lastAt} />
          </>
        )}
        .
      </p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-800" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Steps done">
        <div className="h-full rounded-full bg-emerald-400" style={{ width: `${(done / total) * 100}%` }} />
      </div>
      <ul className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {phases.map((p) => (
          <li key={p.phase} className="flex items-center gap-2">
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${p.done === p.total ? "bg-emerald-400 text-slate-950" : p.done > 0 ? "border-2 border-emerald-400" : "border-2 border-slate-600"}`}
              aria-hidden
            >
              {p.done === p.total && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
            </span>
            <span className="min-w-0 flex-1">{p.name}</span>
            <span className="tabular-nums text-slate-400">
              {p.done} of {p.total}
            </span>
          </li>
        ))}
      </ul>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-semibold text-yellow-300 hover:text-yellow-200">See every step</summary>
        <ol className="mt-2 space-y-1.5">
          {steps.map((s, i) => (
            <li key={s.id} className={`flex gap-2 ${s.doneAt ? "" : "text-slate-400"}`}>
              <span className="w-6 shrink-0 text-right tabular-nums text-slate-500">{i + 1}.</span>
              <span className="min-w-0 flex-1">{s.title}</span>
              {s.doneAt ? (
                <span className="flex items-center gap-1 text-emerald-300">
                  <Check className="h-3.5 w-3.5" aria-hidden /> <Day iso={s.doneAt} />
                </span>
              ) : (
                <span className="sr-only">not done yet</span>
              )}
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}

