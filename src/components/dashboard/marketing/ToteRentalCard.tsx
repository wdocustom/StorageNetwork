// Tote rental cross-sell: a pitch for installers who haven't looked yet, a
// small shortcut for those who have.

import Link from "next/link";
import { ArrowRight, Boxes, Check } from "lucide-react";
import { INSTALLER_TOTE_PRICE_CENTS, storefrontUrl } from "@/lib/tote-business";
import { secondaryBtn } from "./ui";

const POINTS = [
  "People unpacking into a new garage are your next rack customers",
  "Realtors buy tote rentals as closing gifts and send jobs your way",
  "Recurring income with the truck you already drive",
];

export default function ToteRentalCard({ business }: { business: { live: boolean } | null }) {
  if (business) {
    return (
      <Link
        href="/rentals/dashboard"
        className="flex min-h-[64px] items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 transition hover:border-emerald-400/60"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-400/10 text-emerald-400">
          <Boxes className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-extrabold text-white">
            Tote Rental Business <span className="text-emerald-400">· {business.live ? "Active" : "Previewing"}</span>
          </span>
          <span className="block text-sm text-slate-400">Open tote rental dashboard</span>
        </span>
        <ArrowRight className="h-4 w-4 shrink-0 text-emerald-400" />
      </Link>
    );
  }

  const price = Math.round(INSTALLER_TOTE_PRICE_CENTS / 100);
  return (
    <section className="rounded-2xl bg-[#0E1A2B] p-5 ring-1 ring-[#FFC42E]/25" aria-label="Tote rental business">
      <p className="text-[11px] font-bold uppercase tracking-wider text-[#FFC42E]">Add a second business</p>
      <h2 className="mt-1 text-xl font-extrabold leading-tight text-white">Rent moving totes. Meet your next rack customers.</h2>
      <ul className="mt-4 space-y-2 text-sm">
        {POINTS.map((p) => (
          <li key={p} className="flex gap-2 text-slate-200">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#FFC42E]" aria-hidden />
            {p}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-slate-300">
        <span className="text-2xl font-extrabold text-[#FFC42E]">${price}</span>/month installer rate. Set up and preview free; billing starts when you go live.
      </p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Link
          href="/dashboard/tote-rentals"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#FFC42E] px-4 text-sm font-extrabold text-slate-950 transition hover:brightness-110"
        >
          Set it up free <ArrowRight className="h-4 w-4" />
        </Link>
        {/* Not /rentals: that page sells the regular plans, not the installer rate */}
        <a href={storefrontUrl("demo-totes")} target="_blank" rel="noopener noreferrer" className={secondaryBtn}>
          See a sample booking site
        </a>
      </div>
    </section>
  );
}
