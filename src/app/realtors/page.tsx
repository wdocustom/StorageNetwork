import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, Mail } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { formatCents } from "@/lib/tote-business";
import { GIFT_DAYS, GIFT_SIZES, giftPriceRanges, localGiftBusiness, type LocalGift } from "@/lib/server/realtor-landing";

// ═══════════════════════════════════════════════════════════════════════════
// /realtors — the closing gift, for agents. With ?from=<business slug> (the
// link Grokbot sends listing agents for a tote rental business) it names that
// business and shows its prices. Prices are the local business's own plus
// Storage Network's share (src/lib/gift-pricing.ts).
// ═══════════════════════════════════════════════════════════════════════════

export const revalidate = 600;

type Props = { searchParams: Promise<{ from?: string }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { from } = await searchParams;
  const local = await localGiftBusiness(from);
  const title = local ? `Closing gifts in ${local.area ?? "your area"}, delivered by ${local.name}` : "A closing gift they'll use the week they move | Storage Network";
  const description =
    "Moving totes for your buyer or seller, dropped off before the move and picked up after by a local tote rental business. You send a link, they pick the days. Free account, pay only when you send.";
  return {
    title,
    description,
    alternates: { canonical: "/realtors" },
    openGraph: { title, description, type: "website" },
    robots: local ? { index: false, follow: true } : { index: true, follow: true },
  };
}

const weeks = (d: number) => (d === 7 ? "1 week" : d === 14 ? "2 weeks" : `${d} days`);
const BEST_FOR: Record<number, string> = { 20: "Studio or 1 bedroom", 30: "2 bedrooms", 40: "3 bedrooms", 50: "4+ bedrooms" };

function GiftEmail({ local }: { local: LocalGift | null }) {
  const accent = local?.color ?? "#FFC42E";
  return (
    <div className="relative mx-auto w-full max-w-[400px]" aria-hidden>
      <div className="rounded-[28px] bg-white p-6 shadow-[0_24px_60px_-20px_rgba(14,26,43,0.35)] ring-1 ring-[#DCE3EC]">
        <div className="flex items-center gap-3 border-b border-[#DCE3EC] pb-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0E1A2B] text-sm font-extrabold text-white">AR</span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">A gift from Alex Rivera</p>
            <p className="truncate text-sm text-[#56657B]">to Jordan, about your move</p>
          </div>
          <Mail className="ml-auto h-5 w-5 shrink-0 text-[#56657B]" />
        </div>
        <p className="mt-5 text-2xl font-extrabold leading-tight">Jordan, your moving totes are on us.</p>
        <p className="mt-3 text-base leading-snug text-[#3F5068]">
          &ldquo;Congrats on the new place! Skip the cardboard. These get dropped off before you pack and picked up once you&apos;re in.&rdquo;
        </p>
        <div className="mt-5 grid grid-cols-3 gap-2 text-center">
          {[
            ["30", "totes"],
            ["2", "weeks"],
            ["$0", "for you"],
          ].map(([n, l]) => (
            <div key={l} className="rounded-xl bg-[#F5F7FA] py-3">
              <p className="text-xl font-extrabold tabular-nums">{n}</p>
              <p className="text-xs text-[#56657B]">{l}</p>
            </div>
          ))}
        </div>
        <div className="mt-5 flex min-h-12 items-center justify-center rounded-xl text-base font-extrabold text-[#0E1A2B]" style={{ background: accent }}>
          Pick your days
        </div>
        <p className="mt-3 text-center text-xs text-[#56657B]">Delivered by {local?.name ?? "your local tote rental"}</p>
      </div>
    </div>
  );
}

export default async function RealtorsPage({ searchParams }: Props) {
  const { from } = await searchParams;
  const local = await localGiftBusiness(from);
  const ranges = local ? null : await giftPriceRanges();
  const join = `/realtors/join${local ? `?from=${local.slug}` : ""}`;
  const hasPrices = local ? Object.keys(local.prices).length > 0 : Object.keys(ranges ?? {}).length > 0;
  const priceCell = (totes: number, days: number): string | null => {
    const k = `${totes}-${days}`;
    if (local) return local.prices[k] != null ? formatCents(local.prices[k]) : null;
    const r = ranges?.[k];
    if (!r) return null;
    return r.low === r.high ? formatCents(r.low) : `${formatCents(r.low)} to ${formatCents(r.high)}`;
  };

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      {/* Hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-12 sm:pt-16 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <p className="text-lg font-bold text-[#3F5068]">{local ? `Closing gifts in ${local.area ?? "your area"}` : "Closing gifts for agents"}</p>
          <h1 className="mt-3 text-[40px] font-extrabold leading-[1.05] sm:text-[56px]">A closing gift they&apos;ll use the week they move.</h1>
          <p className="mt-5 max-w-xl text-xl leading-snug text-[#3F5068]">
            Moving totes for your buyer or seller, dropped off before the move and picked up after by {local ? <strong className="text-[#0E1A2B]">{local.name}</strong> : "a local tote rental business"}. You send a link. They pick the days.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href={join} className="inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-[#0E1A2B] px-7 text-lg font-extrabold text-white hover:bg-[#1B2D48]">
              Create my free account <ArrowRight className="h-5 w-5" aria-hidden />
            </Link>
            {hasPrices && (
              <a href="#prices" className="inline-flex min-h-14 items-center justify-center rounded-xl border-2 border-[#0E1A2B] px-7 text-lg font-extrabold hover:bg-white">
                See prices
              </a>
            )}
          </div>
          <p className="mt-4 text-base text-[#56657B]">
            Free to join. You pay only when you send a gift.{" "}
            <Link href="/realtors/login" className="font-bold text-[#0E1A2B] underline underline-offset-4">
              Sign in
            </Link>
          </p>
        </div>
        <GiftEmail local={local} />
      </section>

      {/* How it works */}
      <section className="border-y border-[#DCE3EC] bg-white">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-3xl font-extrabold sm:text-4xl">Two minutes for you. Nothing to ship.</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {[
              ["You send it", "Pick how many totes and for how long, add a note, and pay. We email them the gift link with your name on it."],
              ["They pick the days", "From the link, they choose when the totes arrive and when they're picked up, so it lines up with the move, not the signing."],
              ["Totes arrive, then leave", `${local?.name ?? "The local tote rental"} drops them off and picks them up. You get an email when it's scheduled and when it's done.`],
            ].map(([t, d], i) => (
              <li key={t}>
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#FFC42E] text-lg font-extrabold">{i + 1}</span>
                <p className="mt-4 text-xl font-extrabold">{t}</p>
                <p className="mt-2 text-lg leading-snug text-[#3F5068]">{d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Prices */}
      <section id="prices" className="mx-auto max-w-6xl scroll-mt-6 px-5 py-16">
        <h2 className="text-3xl font-extrabold sm:text-4xl">{local ? `Prices with ${local.name}` : "What it costs"}</h2>
        <p className="mt-3 max-w-2xl text-lg leading-snug text-[#3F5068]">
          {local
            ? "Delivery and pickup are included. You see the exact price for the address before you pay."
            : "Each gift is priced by the local tote rental business that delivers it, so it varies a little by area. Delivery and pickup are included, and you see the exact price for the address before you pay."}
        </p>
        {hasPrices ? (
          <div className="mt-8 overflow-hidden rounded-2xl bg-white ring-1 ring-[#DCE3EC]">
            <table className="w-full text-left text-lg">
              <thead className="bg-[#0E1A2B] text-white">
                <tr>
                  <th scope="col" className="px-5 py-4 font-bold">
                    Totes
                  </th>
                  {GIFT_DAYS.map((d) => (
                    <th key={d} scope="col" className="px-5 py-4 font-bold">
                      {weeks(d)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {GIFT_SIZES.map((t) => (
                  <tr key={t} className="border-t border-[#DCE3EC]">
                    <th scope="row" className="px-5 py-4">
                      <span className="font-extrabold">{t} totes</span>
                      <span className="block text-base font-normal text-[#56657B]">{BEST_FOR[t]}</span>
                    </th>
                    {GIFT_DAYS.map((d) => (
                      <td key={d} className="px-5 py-4 font-bold tabular-nums">
                        {priceCell(t, d) ?? <span className="font-normal text-[#56657B]">Ask us</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-6 rounded-2xl bg-white p-5 text-lg ring-1 ring-[#DCE3EC]">Enter your client&apos;s ZIP after you sign up to see the price there.</p>
        )}
      </section>

      {/* Why */}
      <section className="bg-[#0E1A2B] text-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-[1fr_1.2fr]">
          <h2 className="text-3xl font-extrabold sm:text-4xl">Why agents send it</h2>
          <ul className="space-y-5">
            {[
              ["Used during the move, not put on a shelf.", "It arrives the week they pack, which is when they're thinking about you."],
              ["Your name is on it.", "The gift email and their gift page carry your name and your note."],
              ["Nothing to buy, store or deliver.", "No boxes in your trunk. A local business handles drop-off and pickup."],
            ].map(([t, d]) => (
              <li key={t} className="flex gap-4">
                <Check className="mt-1 h-6 w-6 shrink-0 text-[#FFC42E]" aria-hidden />
                <p className="text-lg leading-snug text-[#C3CEDD]">
                  <strong className="text-white">{t}</strong> {d}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Questions */}
      <section className="mx-auto max-w-3xl px-5 py-16">
        <h2 className="text-3xl font-extrabold sm:text-4xl">Questions</h2>
        <div className="mt-6 divide-y divide-[#DCE3EC] rounded-2xl bg-white ring-1 ring-[#DCE3EC]">
          {[
            ["What if nobody delivers where my client is?", "You'll know before you pay: we check the ZIP when you enter it, and you're never charged for a gift that can't be delivered."],
            ["When should I send it?", "As soon as you have a closing date. Your client picks the drop-off and pickup days from the link, so the totes show up the week they pack."],
            ["Can I cancel?", "Yes. Until the local business takes the job (right after your client picks their days), cancelling refunds you in full."],
            ["Can they pick up somewhere else?", "Yes. If they're moving within the area, the totes can be dropped off at the old place and picked up at the new one."],
            ["Do I need a subscription?", "No. The account is free and you pay per gift."],
          ].map(([q, a]) => (
            <details key={q} className="group p-5">
              <summary className="cursor-pointer list-none text-lg font-extrabold">{q}</summary>
              <p className="mt-2 text-lg leading-snug text-[#3F5068]">{a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Start */}
      <section className="mx-auto max-w-6xl px-5 pb-20">
        <div className="flex flex-col items-start gap-5 rounded-3xl bg-[#FFC42E] p-8 sm:flex-row sm:items-center sm:justify-between sm:p-10">
          <p className="max-w-xl text-2xl font-extrabold leading-tight sm:text-3xl">Send your first one in about two minutes.</p>
          <Link href={join} className="inline-flex min-h-14 items-center gap-2 rounded-xl bg-[#0E1A2B] px-7 text-lg font-extrabold text-white hover:bg-[#1B2D48]">
            Create my free account <ArrowRight className="h-5 w-5" aria-hidden />
          </Link>
        </div>
        <p className="mt-8 text-center text-base text-[#56657B]">
          Run a tote rental business?{" "}
          <Link href="/rentals" className="font-bold text-[#0E1A2B] underline underline-offset-4">
            Take gift jobs in your area
          </Link>
        </p>
      </section>
    </div>
  );
}
