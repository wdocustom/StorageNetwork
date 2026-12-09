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

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { CheckCircle2, Loader2, Phone } from "lucide-react";
import BookingModal from "@/components/booking/BookingModal";
import { useCurrency } from "@/components/currency/CurrencyContext";
import { startStructureBooking } from "@/app/actions/structure-projects";
import { frameStructure } from "@/lib/structures/framing";
import { customerBasics, projectHeadline } from "@/lib/structures/projects";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import type { CustomerProject } from "@/lib/server/structure-project-page";
import { formatCurrency } from "@/utils/paymentHelpers";

const StructureViewport3D = dynamic(() => import("@/components/structures/StructureViewport3D"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 flex items-center justify-center">
      <Loader2 className="h-7 w-7 animate-spin text-stone-400" />
    </div>
  ),
});

const noop = () => {};

export default function ProjectCustomerView({ project }: { project: CustomerProject }) {
  const { spec, installer } = project;
  const cur = useCurrency().currency;
  const money = (n: number) => formatCurrency(n, cur);
  const framing = useMemo(() => frameStructure(spec), [spec]);
  const slabs = useMemo(() => buildSurfaces(spec, framing), [spec, framing]);
  const basics = useMemo(() => customerBasics(spec, framing), [spec, framing]);
  const kind = spec.kind === "coop" ? "coop" : "shed";

  return (
    <div className="min-h-screen bg-[#fbfaf7] text-stone-900">
      <header className="border-b border-stone-200 bg-white px-4 sm:px-[5vw]">
        <div className="mx-auto flex min-h-16 max-w-[1200px] items-center gap-3 py-3">
          {installer.avatarUrl ? (
            <Image src={installer.avatarUrl} alt="" width={40} height={40} className="h-10 w-10 rounded-full object-cover" unoptimized />
          ) : (
            <span aria-hidden className="grid h-10 w-10 place-items-center rounded-full bg-[#e6cfa6] text-lg font-extrabold text-stone-800">
              {installer.name.slice(0, 1)}
            </span>
          )}
          <p className="min-w-0 leading-tight">
            <b className="block truncate">{installer.name}</b>
            {installer.location && <span className="text-sm text-stone-600">{installer.location}</span>}
          </p>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1200px] gap-6 px-4 py-6 sm:px-[5vw] lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <h1 className="text-[clamp(26px,3.2vw,38px)] font-extrabold leading-tight">{project.name}</h1>
          <p className="mt-1 text-stone-700">
            {projectHeadline(spec)}, designed by {installer.name}. Drag to turn it.
          </p>
          <div className="relative mt-4 h-[clamp(320px,55vh,560px)] overflow-hidden rounded-2xl bg-gradient-to-b from-[#d9e6ee] to-[#f4efe6]">
            <StructureViewport3D
              spec={spec}
              members={framing.members}
              slabs={slabs}
              run={framing.run}
              view="finished"
              floorTop={framing.floor.floorTop}
              selectedId={null}
              onSelect={noop}
              frameRequest={0}
              fitKey={`${spec.width}|${spec.depth}`}
            />
          </div>
        </div>

        <aside className="lg:row-span-2">
          <div className="lg:sticky lg:top-6">
            <PriceCard project={project} money={money} kind={kind} />
          </div>
        </aside>

        <section aria-labelledby="basics-heading" className="min-w-0">
          <h2 id="basics-heading" className="text-lg font-extrabold">
            What you&apos;re getting
          </h2>
          <div className="mt-3 grid items-start gap-3 sm:grid-cols-2">
            {basics.map((s) => (
              <section key={s.id} aria-labelledby={`basics-${s.id}`} className="rounded-xl border border-stone-200 bg-white">
                <h3 id={`basics-${s.id}`} className="border-b border-stone-100 px-3 py-2.5 text-[15px] font-bold">
                  {s.title}
                </h3>
                <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-1.5 px-3 py-2.5 text-sm">
                  {s.rows.map((r, i) => (
                    <div key={i} className="contents">
                      <dt className="text-stone-500">{r.label}</dt>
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

function PriceCard({ project, money, kind }: { project: CustomerProject; money: (n: number) => string; kind: string }) {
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
    setBusy(true);
    setError(null);
    const res = await startStructureBooking(project.token, { name, email, phone });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setBooking({ leadId: res.leadId, totalPrice: res.totalPrice, depositAmount: res.depositAmount });
  };

  const field = "mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-[15px] outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30";

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
      {price ? (
        <>
          <p className="text-sm font-semibold text-stone-600">Built and installed</p>
          <p className="text-4xl font-extrabold tabular-nums">{money(price)}</p>
          {deposit !== null && (
            <dl className="mt-3 space-y-1 border-t border-stone-100 pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-stone-600">Deposit to book</dt>
                <dd className="font-bold tabular-nums">{money(deposit)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-stone-600">At the build</dt>
                <dd className="tabular-nums">{money(Math.max(0, price - deposit))}, plus any sales tax</dd>
              </div>
            </dl>
          )}
        </>
      ) : (
        <p className="text-sm text-stone-700">{installer.name} is still pricing this {kind}. You&apos;ll be able to book here once the price is in.</p>
      )}

      {project.note && <p className="mt-4 whitespace-pre-line rounded-xl bg-stone-50 p-3 text-sm text-stone-800">{project.note}</p>}

      {booked ? (
        <p className="mt-4 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">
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
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <button type="submit" disabled={busy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Continue to the address and date
            </button>
          </form>
        ) : (
          <button type="button" onClick={() => setForm(true)} className="mt-4 flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-700 px-4 text-base font-semibold text-white hover:bg-blue-800">
            Book and pay the {money(deposit)} deposit
          </button>
        )
      ) : null}

      <div className="mt-4 border-t border-stone-100 pt-3 text-sm text-stone-700">
        Questions about the design? Ask {installer.name}
        {installer.phone ? (
          <a href={`tel:${installer.phone}`} className="mt-1 flex min-h-11 items-center gap-1.5 font-semibold text-blue-700">
            <Phone className="h-4 w-4" /> {installer.phone}
          </a>
        ) : (
          "."
        )}
        {installer.slug && (
          <a href={`/p/${installer.slug}`} className="block font-semibold text-blue-700 underline underline-offset-2">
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
