import { ArrowRight, Check } from "lucide-react";
import { MAX_CLIENT_INTRO_LABEL, MAX_CLIENT_PRICE_LABEL } from "@/lib/max-clients";
import { INTRO_OFFER, MAX_FIRST_MONTH_PERCENT_OFF, MAX_MARKETING_MONTHLY_CENTS, TOTE_BUSINESS_PLANS, formatCents, introCents } from "@/lib/tote-business";

// The lead pack's plans: the one place on the page to choose. Each button
// goes to signup with that plan picked and the pack carried over.

export type PackPlan = "own_brand" | "network" | "max" | "outside";

const usd = (cents: number) => formatCents(cents).replace(/\.00$/, "");

export default function PackPlans({ name, color, partners, introOpen, go }: { name: string; color: boolean; partners: number; introOpen: boolean; go: (plan: PackPlan) => string }) {
  const own = TOTE_BUSINESS_PLANS.own_brand;
  const city = TOTE_BUSINESS_PLANS.network;
  const intro = (cents: number) => (introOpen ? { price: introCents(cents), was: cents, note: `First ${INTRO_OFFER.months} months, then ${usd(cents)}/month` } : { price: cents, was: null, note: "No contract" });
  const plans: { id: PackPlan; tag: string; name: string; price: number; was: number | null; note: string; body: string; points: string[]; button: string }[] = [
    {
      id: "own_brand",
      tag: `Best fit for ${name}`,
      name: own.name,
      ...intro(own.priceCents),
      body: "Your booking site under your own name. You reach out to the partners.",
      points: [`Your name${color ? " and colors" : ""}, already filled in`, "Bookings, payments and scheduling", `These ${partners} partners in your Sales list`],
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
      id: "network",
      tag: "No branding needed",
      name: "City site",
      ...intro(city.priceCents),
      body: "Run under Storage Network and your city's name. We handle the brand.",
      points: ["yourcity.storage-network.app", "Bookings, payments and scheduling", `These ${partners} partners in your Sales list`],
      button: "Start a city site",
    },
  ];
  return (
    <section id="plans" className="my-16 scroll-mt-6 sm:my-20" aria-labelledby="plans-h">
      <h2 id="plans-h" className="max-w-2xl text-[32px] font-extrabold leading-[1.08] tracking-tight sm:text-[44px]">
        Pick your plan. Your pack comes with you.
      </h2>
      <p className="mt-4 max-w-2xl text-xl leading-relaxed text-[#3F5068]">Setting up is free and takes a few minutes. No card needed until you go live or turn MAX on.</p>
      <div className="mt-8 grid gap-4 lg:grid-cols-3">
        {plans.map((p, i) => (
          <div key={p.id} className={`flex flex-col rounded-3xl p-6 sm:p-7 ${i === 0 ? "bg-white ring-[3px] ring-[#0E1A2B]" : "bg-white ring-1 ring-[#DCE3EC]"}`}>
            <p className={`self-start rounded-md px-2 py-0.5 text-sm font-extrabold ${i === 0 ? "bg-[#FFC42E]" : "bg-[#F2F4F7] text-[#56657B]"}`}>{p.tag}</p>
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
              className={`mt-auto flex min-h-14 items-center justify-center gap-2 rounded-xl px-4 text-lg font-extrabold ${i === 0 ? "bg-[#0E1A2B] text-white hover:bg-[#1B2D48]" : "text-[#0E1A2B] ring-2 ring-[#0E1A2B] hover:bg-[#F2F4F7]"}`}
            >
              {p.button} <ArrowRight className="h-5 w-5 shrink-0" aria-hidden />
            </a>
          </div>
        ))}
      </div>
      <p className="mt-5 text-lg text-[#3F5068]">
        Happy with your website and booking?{" "}
        <a href={go("outside")} className="font-bold text-[#0E1A2B] underline underline-offset-4">
          Get just the marketing
        </a>
        , {MAX_CLIENT_PRICE_LABEL}, {MAX_CLIENT_INTRO_LABEL}.
      </p>
    </section>
  );
}
