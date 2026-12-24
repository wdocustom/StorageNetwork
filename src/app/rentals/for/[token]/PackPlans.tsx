import { ArrowRight, Check } from "lucide-react";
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
  tag: string;
  name: string;
  price: number;
  was: number | null;
  note: string;
  body: string;
  points: string[];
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
}: {
  name: string;
  partners: number;
  known: string;
  /** Pointed out only when they told us, or we know how they take bookings today */
  rec: PlanPick | null;
  /** They told us which plan: it leads, and the rest are folded away */
  agreed: boolean;
  introOpen: boolean;
  go: (plan: PackPlan) => string;
}) {
  const own = TOTE_BUSINESS_PLANS.own_brand;
  const city = TOTE_BUSINESS_PLANS.network;
  const intro = (cents: number) => (introOpen ? { price: introCents(cents), was: cents, note: `First ${INTRO_OFFER.months} months, then ${usd(cents)}/month` } : { price: cents, was: null, note: "No contract" });
  const all: Plan[] = [
    {
      id: "own_brand",
      tag: "Keeps your name",
      name: own.name,
      ...intro(own.priceCents),
      body: "Your booking site under your own name. You reach out to the partners.",
      points: [`Your ${known}, already filled in`, "Bookings, payments and scheduling", `These ${partners} partners in your Sales list`],
      button: "Start with my brand",
    },
    {
      id: "max",
      tag: "Most hands-off",
      name: "MAX with Marketing",
      price: MAX_MARKETING_MONTHLY_CENTS,
      was: null,
      note: `First month ${MAX_FIRST_MONTH_PERCENT_OFF}% off`,
      body: "Everything in Your own brand, and we find and talk with customers for you.",
      points: ["Your booking site is included", "Comments and DMs as Storage Network", "New people found several times a day"],
      button: "Start with MAX",
    },
    {
      id: "outside",
      tag: "Keep your own site",
      name: "Just the marketing",
      price: Math.round(MAX_CLIENT_MONTHLY_CENTS * (1 - MAX_CLIENT_INTRO.percentOff / 100)),
      was: MAX_CLIENT_MONTHLY_CENTS,
      note: `First ${MAX_CLIENT_INTRO.months} months, then ${usd(MAX_CLIENT_MONTHLY_CENTS)}/month`,
      body: "Keep your website and booking. We find customers and send them there.",
      points: ["No booking site or dashboard with this one", "Comments and DMs as Storage Network", "A private page with every lead"],
      button: "Start the marketing",
    },
    {
      id: "network",
      tag: "No branding needed",
      name: "City site",
      ...intro(city.priceCents),
      body: "Run under Storage Network and your city's name. We handle the brand.",
      points: ["yourcity.storage-network.app", "Bookings, payments and scheduling", `These ${partners} partners in your Sales list`],
      button: "Start a city site",
    },
  ];
  const plans = rec ? [...all.filter((p) => p.id === rec.plan), ...all.filter((p) => p.id !== rec.plan)] : all;
  const card = (p: Plan) => {
      const pick = p.id === rec?.plan;
      return (
      <div key={p.id} className={`flex flex-col rounded-3xl p-6 sm:p-7 ${pick ? "bg-white ring-[3px] ring-[#0E1A2B]" : "bg-white ring-1 ring-[#DCE3EC]"}`}>
        <p className={`self-start rounded-md px-2 py-0.5 text-sm font-extrabold ${pick ? "bg-[#FFC42E]" : "bg-[#F2F4F7] text-[#56657B]"}`}>{pick ? `Best fit for ${name}` : p.tag}</p>
        {pick && <p className="mt-3 text-lg font-semibold leading-snug">{rec!.reason}</p>}
        <h3 className="mt-3 text-2xl font-extrabold">{p.name}</h3>
        <p className="mt-2 flex items-baseline gap-2">
          {p.was !== null && <s className="text-xl font-bold text-[#56657B]">{usd(p.was)}</s>}
          <span className="text-[40px] font-extrabold leading-none tabular-nums">{usd(p.price)}</span>
          <span className="text-lg font-semibold text-[#56657B]">/month</span>
        </p>
        <p className="mt-1.5 text-base font-semibold text-[#56657B]">{p.note}</p>
        <p className="mt-4 text-lg leading-snug text-[#3F5068]">{p.body}</p>
        <ul className="mb-6 mt-4 space-y-2 text-lg leading-snug">
          {p.points.map((x) => (
            <li key={x} className="flex gap-2">
              <Check className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={3} aria-hidden /> <span className="min-w-0 break-words">{x}</span>
            </li>
          ))}
        </ul>
        <a
          href={go(p.id)}
          className={`mt-auto flex min-h-14 items-center justify-center gap-2 rounded-xl px-4 text-lg font-extrabold ${pick || !rec ? "bg-[#0E1A2B] text-white hover:bg-[#1B2D48]" : "text-[#0E1A2B] ring-2 ring-[#0E1A2B] hover:bg-[#F2F4F7]"}`}
        >
          {p.button} <ArrowRight className="h-5 w-5 shrink-0" aria-hidden />
        </a>
      </div>
      );
  };
  return (
    <section id="plans" className="my-16 scroll-mt-6 sm:my-20" aria-labelledby="plans-h">
      <h2 id="plans-h" className="max-w-2xl text-[32px] font-extrabold leading-[1.08] tracking-tight sm:text-[44px]">
        Pick your plan. Your pack comes with you.
      </h2>
      <p className="mt-4 max-w-2xl text-xl leading-relaxed text-[#3F5068]">What we know about {name} is filled in for you. A booking site is free to set up, and you pay when you go live.</p>
      {agreed && rec ? (
        <>
          <div className="mt-8 max-w-xl">{card(plans[0])}</div>
          <details className="mt-6">
            <summary className="min-h-11 cursor-pointer text-lg font-bold underline underline-offset-4">See the other plans</summary>
            <div className="mt-4 grid gap-4 md:grid-cols-2">{plans.slice(1).map(card)}</div>
          </details>
        </>
      ) : (
        <div className="mt-8 grid gap-4 md:grid-cols-2">{plans.map(card)}</div>
      )}
    </section>
  );
}
