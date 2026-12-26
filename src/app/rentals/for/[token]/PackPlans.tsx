import { ArrowRight, Check, X } from "lucide-react";
import { MAX_CLIENT_INTRO, MAX_CLIENT_MONTHLY_CENTS } from "@/lib/max-clients";
import type { PlanPick } from "@/lib/pack-details";
import type { PackWithDetails } from "@/lib/server/lead-packs";
import { INTRO_OFFER, MAX_FIRST_MONTH_PERCENT_OFF, MAX_MARKETING_MONTHLY_CENTS, TOTE_BUSINESS_PLANS, formatCents, introCents } from "@/lib/tote-business";

// The lead pack's plans: the one place on the page to choose. Each button
// goes to signup with that plan picked and the pack carried over.

export type PackPlan = "own_brand" | "network" | "max" | "outside";

const usd = (cents: number) => formatCents(cents).replace(/\.00$/, "");

/** What signup already has for them, "name, logo and prices" */
export function packKnown(pack: PackWithDetails): string {
  const d = pack.details;
  const have = ["name", d?.logoUrl && "logo", !d?.logoUrl && pack.business.color && "colors", pack.packages.length && "prices", d?.extras.length && "extras", d?.faqs.length && "FAQ"].filter(Boolean) as string[];
  return have.length > 1 ? `${have.slice(0, -1).join(", ")} and ${have[have.length - 1]}` : have[0];
}

interface Plan {
  id: PackPlan;
  name: string;
  price: number;
  was: number | null;
  note: string;
  body: string;
  has: { label: string; on: boolean }[];
  button: string;
}

export default function PackPlans({
  name,
  partners,
  known,
  rec,
  agreed,
  introOpen,
  go,
  cover,
}: {
  name: string;
  partners: number;
  known: string;
  /** The one that leads */
  rec: PlanPick;
  /** They told us which plan: it leads, and the rest are folded away */
  agreed: boolean;
  introOpen: boolean;
  go: (plan: PackPlan) => string;
  /** How many bookings, at which price, cover a month of MAX with Marketing */
  cover: { bookings: number; price: number };
}) {
  const own = TOTE_BUSINESS_PLANS.own_brand;
  const city = TOTE_BUSINESS_PLANS.network;
  const intro = (cents: number) => (introOpen ? { price: introCents(cents), was: cents, note: `First ${INTRO_OFFER.months} months, then ${usd(cents)}/month` } : { price: cents, was: null, note: "No contract" });
  const site = "Booking site that takes payment";
  const dash = "Dashboard: bookings, totes, schedule";
  const find = "We find and talk with customers";
  const brand = "Your own name, logo and domain";
  // The same rows on every card, so the difference is plain
  const has = (...on: string[]) => [site, dash, brand, find].map((label) => ({ label, on: on.includes(label) }));
  const all: Plan[] = [
    {
      id: "max",
      name: "MAX with Marketing",
      price: Math.round(MAX_MARKETING_MONTHLY_CENTS * (1 - MAX_FIRST_MONTH_PERCENT_OFF / 100)),
      was: MAX_MARKETING_MONTHLY_CENTS,
      note: `First month, then ${usd(MAX_MARKETING_MONTHLY_CENTS)}/month`,
      body: "The full plan. We build your booking site and bring you the customers.",
      has: has(site, dash, find, brand),
      button: "Get MAX with Marketing",
    },
    {
      id: "own_brand",
      name: own.name,
      ...intro(own.priceCents),
      body: `Your booking site. You find the customers, starting with these ${partners} partners.`,
      has: has(site, dash, brand),
      button: "Get my own brand",
    },
    {
      id: "network",
      name: "City site",
      ...intro(city.priceCents),
      body: "A booking site under Storage Network and your city's name. You find the customers.",
      has: has(site, dash),
      button: "Get a city site",
    },
    {
      id: "outside",
      name: "Leads Only",
      price: Math.round(MAX_CLIENT_MONTHLY_CENTS * (1 - MAX_CLIENT_INTRO.percentOff / 100)),
      was: MAX_CLIENT_MONTHLY_CENTS,
      note: `First ${MAX_CLIENT_INTRO.months} months, then ${usd(MAX_CLIENT_MONTHLY_CENTS)}/month`,
      body: "Only for keeping the website and booking you have. We send customers there.",
      has: has(find, brand),
      button: "Get Leads Only",
    },
  ];
  const plans = [...all.filter((p) => p.id === rec.plan), ...all.filter((p) => p.id !== rec.plan)];
  const card = (p: Plan) => {
    const pick = p.id === rec.plan;
    return (
      <div key={p.id} className={`flex flex-col rounded-3xl bg-white p-6 ${pick ? "ring-[3px] ring-[#0E1A2B]" : "ring-1 ring-[#DCE3EC]"}`}>
        {pick && <p className="mb-3 self-start rounded-md bg-[#FFC42E] px-2 py-0.5 text-sm font-extrabold">{agreed ? "The plan we talked about" : `Our pick for ${name}`}</p>}
        <h3 className="text-2xl font-extrabold">{p.name}</h3>
        <p className="mt-2 flex items-baseline gap-2">
          {p.was !== null && <s className="text-xl font-bold text-[#56657B]">{usd(p.was)}</s>}
          <span className="text-[40px] font-extrabold leading-none tabular-nums">{usd(p.price)}</span>
          <span className="text-lg font-semibold text-[#56657B]">/month</span>
        </p>
        <p className="mt-1.5 text-base font-semibold text-[#56657B]">{p.note}</p>
        <p className="mt-4 text-lg leading-snug text-[#3F5068]">{pick && !agreed ? rec.reason : p.body}</p>
        <ul className="mb-6 mt-4 space-y-2 text-lg leading-snug">
          {p.has.map((x) => (
            <li key={x.label} className={`flex gap-2 ${x.on ? "" : "text-[#56657B]"}`}>
              {x.on ? <Check className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={3} aria-hidden /> : <X className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={3} aria-hidden />}
              <span className="min-w-0 break-words">
                {!x.on && <span className="sr-only">Not included: </span>}
                <span className={x.on ? "" : "line-through"}>{x.label}</span>
              </span>
            </li>
          ))}
        </ul>
        <a
          href={go(p.id)}
          className={`mt-auto flex min-h-14 items-center justify-center gap-2 rounded-xl px-4 text-lg font-extrabold ${pick ? "bg-[#0E1A2B] text-white hover:bg-[#1B2D48]" : "text-[#0E1A2B] ring-2 ring-[#0E1A2B] hover:bg-[#F2F4F7]"}`}
        >
          {p.button} <ArrowRight className="h-5 w-5 shrink-0" aria-hidden />
        </a>
      </div>
    );
  };
  const max = all[0];
  // MAX with Marketing leads across the page unless they told us another plan
  const lead = (
    <div className="grid gap-8 rounded-3xl bg-[#FFC42E] p-6 sm:p-9 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:gap-12">
      <div>
        <p className="self-start text-lg font-extrabold">{agreed ? "The plan we talked about" : "Best value"}</p>
        <h3 className="mt-1 text-[32px] font-extrabold leading-tight sm:text-[40px]">{max.name}</h3>
        <p className="mt-4 flex flex-wrap items-baseline gap-x-3">
          <s className="text-2xl font-bold">{usd(MAX_MARKETING_MONTHLY_CENTS)}</s>
          <span className="text-[60px] font-extrabold leading-none tabular-nums">{usd(max.price)}</span>
        </p>
        <p className="mt-2 text-lg font-bold">{max.note}. Your booking site plan is included.</p>
        <p className="mt-4 text-lg leading-snug">{rec.reason}</p>
      </div>
      <div>
        <ul className="grid gap-x-6 gap-y-2.5 text-lg font-semibold leading-snug sm:grid-cols-2">
          {[
            "We find people near you who are about to move",
            "We talk with them and sell the rental",
            "Your booking site, on your own domain",
            "Payments, agreements and reminders",
            "Totes, bookings and schedule in one place",
            `These ${partners} partners in your Sales list`,
          ].map((x) => (
            <li key={x} className="flex gap-2.5">
              <Check className="mt-1 h-5 w-5 shrink-0" strokeWidth={3} aria-hidden />
              {x}
            </li>
          ))}
        </ul>
        <a href={go("max")} className="mt-7 flex min-h-16 items-center justify-center gap-2 rounded-xl bg-[#0E1A2B] px-4 text-xl font-extrabold text-white hover:bg-[#1B2D48] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0E1A2B]/40">
          {max.button} <ArrowRight className="h-5 w-5 shrink-0" aria-hidden />
        </a>
        <p className="mt-3 text-base font-semibold">
          {cover.bookings} {cover.bookings === 1 ? "booking" : "bookings"} at {usd(cover.price)} {cover.bookings === 1 ? "covers" : "cover"} a full month. No contract.
        </p>
      </div>
    </div>
  );
  const top = rec.plan === "max";
  const rest = plans.slice(1);
  return (
    <section id="plans" className="scroll-mt-0 border-y border-[#DCE3EC] bg-white" aria-labelledby="plans-h">
      <div className="mx-auto max-w-5xl px-4 py-16 sm:py-24">
        <h2 id="plans-h" className="max-w-2xl text-[34px] font-extrabold leading-[1.06] tracking-tight sm:text-[48px]">
          Pick your plan. Your pack comes with you.
        </h2>
        <p className="mt-4 max-w-2xl text-xl leading-relaxed text-[#3F5068]">
          Your {known} {known.includes(" and ") ? "are" : "is"} filled in for you. Booking sites are free to set up, and you pay when you go live. Leads Only is paid when you sign up.
        </p>
        <div className="mt-8">{top ? lead : <div className="max-w-xl">{card(plans[0])}</div>}</div>
        {agreed ? (
          <details className="mt-6">
            <summary className="flex min-h-11 cursor-pointer items-center text-lg font-bold underline underline-offset-4">See the other plans</summary>
            <div className="mt-4 grid gap-4 md:grid-cols-3">{rest.map(card)}</div>
          </details>
        ) : (
          <>
            <h3 className="mt-12 text-2xl font-extrabold">Or take part of it</h3>
            <div className="mt-4 grid gap-4 md:grid-cols-3">{rest.map(card)}</div>
          </>
        )}
      </div>
    </section>
  );
}
