import { ArrowDown, AtSign, Check, Globe, Mail, Phone } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { igHandle, leadPackCount, packPackages, shortPackName, siteLabel, suggestPackSlug, telHref, type LeadPackLead, type LeadPackPost } from "@/lib/lead-pack";
import { formatCents } from "@/lib/tote-business";
import { lookFor } from "@/lib/site-look";
import SiteMock from "@/components/sites/SiteMock";
import MaxLoop from "@/components/rentals/MaxLoop";
import PackPlans, { packKnown, type PackPlan } from "./PackPlans";
import { recommendPlan } from "@/lib/pack-details";
import type { PackWithDetails } from "@/lib/server/lead-packs";

// The lead pack page's layout (./page.tsx loads the pack).

export default function LeadPackView({ pack, token, introOpen }: { pack: PackWithDetails; token: string; introOpen: boolean }) {
  const name = shortPackName(pack);
  const partners = pack.groups.reduce((n, g) => n + g.leads.length, 0);
  const confirmed = pack.posts.filter((p) => p.confirmed);
  const reachable = pack.groups.reduce((n, g) => n + g.leads.filter((l) => l.phone || l.email).length, 0);
  const maybe = pack.posts.filter((p) => !p.confirmed);
  const go = (plan: PackPlan) => `/rentals/for/${token}/go?to=${plan === "outside" ? "outside" : `join&plan=${plan}`}`;

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      {/* ── Who it's for ── */}
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-5xl px-4 pb-14 pt-5 sm:pb-20">
          <nav className="flex items-center justify-between gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand-wordmark.png" alt="Storage Network" className="h-10 w-auto sm:h-11" />
            <a href="#plans" className="inline-flex min-h-11 items-center text-lg font-semibold text-[#C3CEDD] underline-offset-4 hover:text-white hover:underline">
              Plans
            </a>
          </nav>

          <p className="mt-12 text-lg font-bold text-[#FFC42E]">A free lead pack, on us</p>
          <h1 className="mt-2 max-w-3xl text-[40px] font-extrabold leading-[1.04] tracking-tight sm:text-[60px]">
            {leadPackCount(pack)} {pack.business.area} leads, picked for {name}.
          </h1>
          <p className="mt-4 max-w-2xl text-xl leading-relaxed text-[#C3CEDD]">
            Realtors, organizers and other local businesses whose clients need totes, plus people posting about their move. Every contact is public and ready to reach out to.
            Nothing was posted or sent in your name.
          </p>

          <dl className="mt-9 grid max-w-2xl grid-cols-3 gap-3">
            {(
              [
                [partners, partners === 1 ? "Partner" : "Partners"],
                [pack.groups.length, pack.groups.length === 1 ? "Kind of partner" : "Kinds of partners"],
                pack.posts.length > 0 ? [pack.posts.length, pack.posts.length === 1 ? "Moving post" : "Moving posts"] : [reachable, "Phone or email"],
              ] as const
            ).map(([n, label]) => (
              <div key={label} className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10">
                <dd className="text-[40px] font-extrabold leading-none tabular-nums text-[#FFC42E]">{n}</dd>
                <dt className="mt-1.5 text-base font-semibold text-[#C3CEDD]">{label}</dt>
              </div>
            ))}
          </dl>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4">
        {/* ── What we noticed ── */}
        {(pack.highlights.length > 0 || pack.catches.length > 0) && (
          <section className="-mt-8 grid items-start gap-4 md:grid-cols-[1.4fr_1fr]" aria-label="What we noticed">
            {pack.highlights.length > 0 && (
              <div className="rounded-2xl bg-white p-6 shadow-[0_18px_40px_-22px_rgba(14,26,43,0.45)] ring-1 ring-[#DCE3EC]">
                <h2 className="text-xl font-extrabold">Why these leads fit {name}</h2>
                <ul className="mt-3 space-y-2.5">
                  {pack.highlights.map((h) => (
                    <li key={h} className="flex gap-3 text-lg leading-snug text-[#3F5068]">
                      <Check className="mt-1 h-5 w-5 shrink-0 text-[#0E1A2B]" strokeWidth={3} aria-hidden />
                      {h}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {pack.catches.length > 0 && (
              <div className="rounded-2xl bg-[#FFC42E] p-6">
                <h2 className="text-xl font-extrabold">One thing we caught</h2>
                <ul className="mt-3 space-y-2.5">
                  {pack.catches.map((c) => (
                    <li key={c} className="text-lg leading-snug">
                      {c}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* ── People moving now ── */}
        {pack.posts.length > 0 && (
          <section className="mt-14" aria-labelledby="posts">
            <SectionHead id="posts" title="People talking about their move" sub={pack.window ? `Public posts, ${pack.window}` : "Public posts"} />
            <ul className="mt-5 space-y-3">
              {[...confirmed, ...maybe].map((p) => (
                <PostRow key={p.url} post={p} />
              ))}
            </ul>
          </section>
        )}

        {/* ── Partners, by kind ── */}
        {pack.groups.map((g, i) => (
          <section key={g.title} className="mt-14" aria-labelledby={`g${i}`}>
            <SectionHead id={`g${i}`} title={g.title} sub={g.blurb ?? `${g.leads.length} ${g.leads.length === 1 ? "business" : "businesses"}`} count={g.leads.length} />
            <ul className="mt-5 grid gap-3 md:grid-cols-2">
              {g.leads.map((l) => (
                <LeadCard key={l.name} lead={l} />
              ))}
            </ul>
            {/* Halfway down: what this looks like on Storage Network */}
            {i === Math.min(1, pack.groups.length - 1) && <Showcase pack={pack} name={name} partners={partners} />}
          </section>
        ))}

        {/* ── MAX: we make these connections for them ── */}
        <section className="mt-16 overflow-hidden rounded-3xl bg-[#0E1A2B] p-6 text-white sm:mt-20 sm:p-10" aria-labelledby="max">
          <p className="text-lg font-bold text-[#FFC42E]">MAX with Marketing</p>
          <h2 id="max" className="mt-1 max-w-3xl text-[32px] font-extrabold leading-[1.08] tracking-tight sm:text-[44px]">
            Rather not make {leadPackCount(pack)} calls? We&apos;ll make the connections.
          </h2>
          <p className="mt-4 max-w-2xl text-xl leading-relaxed text-[#C3CEDD]">
            With MAX, Storage Network warms up the comment sections where your customers are, talks with them in DMs, and sells the tote rental for {name}.
          </p>
          <div className="mt-8">
            <MaxLoop business={name} outsideHref={null} />
          </div>
        </section>

        {/* ── The plans: the one place to pick, every other button comes here ── */}
        <PackPlans name={name} partners={partners} introOpen={introOpen} go={go} known={packKnown(pack)} agreed={!!pack.plan} rec={recommendPlan(pack.details, pack.business.website, pack.plan)} />
      </main>

      <footer className="border-t border-[#DCE3EC] py-8 text-center text-sm text-[#56657B]">
        A one-time sample from Storage Network. Contacts are from public business pages and posts.
      </footer>
    </div>
  );
}

function SectionHead({ id, title, sub, count }: { id: string; title: string; sub: string; count?: number }) {
  return (
    <div className="flex items-end justify-between gap-4 border-b-2 border-[#0E1A2B] pb-3">
      <div>
        <h2 id={id} className="text-[26px] font-extrabold leading-tight sm:text-[30px]">
          {title}
        </h2>
        <p className="mt-1 text-lg text-[#56657B]">{sub}</p>
      </div>
      {count != null && <span className="shrink-0 text-[40px] font-black leading-none tabular-nums text-[#C9D3E0]">{count}</span>}
    </div>
  );
}

const chip = "inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#F2F4F7] px-3 text-[15px] font-semibold text-[#0E1A2B] hover:bg-[#FFC42E]";

function LeadCard({ lead: l }: { lead: LeadPackLead }) {
  return (
    <li className="flex flex-col rounded-2xl bg-white p-5 ring-1 ring-[#DCE3EC]">
      <p className="text-xl font-extrabold leading-snug">
        {l.url ? (
          <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:underline hover:underline-offset-4">
            {l.name}
          </a>
        ) : (
          l.name
        )}
      </p>
      {l.area && <p className="mt-1 text-base leading-snug text-[#56657B]">{l.area}</p>}
      {l.note && <p className="mt-2 text-base leading-snug text-[#3F5068]">{l.note}</p>}
      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        {l.url && (
          <a className={chip} href={l.url} target="_blank" rel="noopener noreferrer nofollow">
            <Globe className="h-4 w-4" aria-hidden /> {siteLabel(l.url)}
          </a>
        )}
        {l.instagram && (
          <a className={chip} href={l.instagram} target="_blank" rel="noopener noreferrer nofollow">
            <AtSign className="h-4 w-4" aria-hidden /> {igHandle(l.instagram).slice(1)}
          </a>
        )}
        {l.phone && (
          <a className={chip} href={telHref(l.phone)}>
            <Phone className="h-4 w-4" aria-hidden /> {l.phone}
          </a>
        )}
        {l.email && (
          <a className={`${chip} max-w-full`} href={`mailto:${l.email}`}>
            <Mail className="h-4 w-4 shrink-0" aria-hidden /> <span className="truncate">{l.email}</span>
          </a>
        )}
      </div>
    </li>
  );
}

function PostRow({ post: p }: { post: LeadPackPost }) {
  return (
    <li className="rounded-2xl bg-white p-5 ring-1 ring-[#DCE3EC]">
      <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
        {p.source && <span className="rounded-md bg-[#0E1A2B] px-2 py-0.5 text-white">{p.source}</span>}
        {p.posted && <span className="text-[#56657B]">{p.posted}</span>}
        <span className={`rounded-md px-2 py-0.5 ${p.confirmed ? "bg-[#FFC42E] text-[#0E1A2B]" : "bg-[#F2F4F7] text-[#56657B]"}`}>{p.confirmed ? "Moving locally" : "Worth a look"}</span>
      </div>
      <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 block text-xl font-extrabold leading-snug hover:underline hover:underline-offset-4">
        {p.title}
      </a>
      {p.note && <p className="mt-1.5 text-base leading-snug text-[#3F5068]">{p.note}</p>}
    </li>
  );
}

/** Their booking site and Sales list, as they'd look on Storage Network. */
function Showcase({ pack, name, partners }: { pack: PackWithDetails; name: string; partners: number }) {
  // Their own look once it's made; until then their color, plainly
  const { look, color: brand } = lookFor({ slug: pack.business.slug ?? "", plan: "own_brand", brand_color: pack.business.color ?? pack.look?.color ?? "#0E1A2B", city: pack.business.area?.split(",")[0] ?? null, look: pack.look });
  const slug = pack.business.slug ?? suggestPackSlug(pack.business.name);
  const pkgs = packPackages(pack);
  const sample = pack.groups.flatMap((g) => g.leads.map((l) => ({ l, kind: g.title }))).slice(0, 3);
  return (
    <aside className="mt-12 overflow-hidden rounded-3xl bg-white ring-1 ring-[#DCE3EC]" aria-labelledby="showcase">
      <div className="grid gap-10 p-6 sm:p-10 lg:grid-cols-[1fr_1.05fr] lg:items-center">
        <div>
          <p className="text-lg font-bold text-[#56657B]">A quick look</p>
          <h2 id="showcase" className="mt-1 text-[30px] font-extrabold leading-[1.08] tracking-tight sm:text-[40px]">
            {name}, booking itself.
          </h2>
          <p className="mt-3 text-xl leading-relaxed text-[#3F5068]">
            {look.art ? "We sketched your booking site: your name, your packages, your personality." : "Your booking site, with your packages and colors."} Every partner on this page goes into your Sales list with
            follow-ups set.
          </p>
          <ul className="mt-5 space-y-2">
            {["Customers book and pay online, any hour", "Drop-offs and pickups on one calendar", "Rental agreements signed at checkout", "Reminders and review requests sent for you"].map((x) => (
              <li key={x} className="flex gap-3 text-lg">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#FFC42E]">
                  <Check className="h-4 w-4" strokeWidth={3} aria-hidden />
                </span>
                {x}
              </li>
            ))}
          </ul>
          <a href="#plans" className="mt-7 flex min-h-14 items-center justify-center gap-2 rounded-xl bg-[#0E1A2B] px-4 text-lg font-extrabold text-white hover:bg-[#1B2D48] sm:px-7 sm:text-xl">
            Pick your plan <ArrowDown className="h-5 w-5 shrink-0" aria-hidden />
          </a>
          <p className="mt-3 text-base text-[#56657B]">Free to set up. You pay when you go live.</p>
        </div>

        <div className="relative mx-auto flex w-full max-w-[460px] items-end justify-center gap-4" aria-hidden>
          {/* Their booking site, in its own look */}
          <SiteMock
            look={look}
            brand={brand}
            name={name}
            logoUrl={pack.details?.logoUrl ?? null}
            address={`${slug}.storage-network.app`}
            packages={pkgs.slice(0, 2).map((p) => ({ name: p.name, what: `${p.totes} totes${p.period ? `, ${p.period}` : ""}`, price: formatCents(p.price_cents).replace(/\.00$/, "") }))}
            className="w-[270px]"
          />
          {/* Their Sales list, with this pack in it */}
          <div className="mb-6 hidden w-[210px] shrink-0 rounded-2xl bg-[#0E1A2B] p-3.5 text-white shadow-[0_24px_48px_-16px_rgba(14,26,43,0.5)] sm:block">
            <p className="text-[15px] font-extrabold">Sales</p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <div className="rounded-lg bg-white/[0.07] p-2">
                <p className="text-[20px] font-extrabold leading-none text-[#FFC42E] tabular-nums">{partners}</p>
                <p className="mt-1 text-[10px] text-[#C3CEDD]">Partners</p>
              </div>
              <div className="rounded-lg bg-white/[0.07] p-2">
                <p className="text-[20px] font-extrabold leading-none tabular-nums">{Math.min(partners, 5)}</p>
                <p className="mt-1 text-[10px] text-[#C3CEDD]">Follow up today</p>
              </div>
            </div>
            <div className="mt-2 space-y-1.5">
              {sample.map(({ l, kind }) => (
                <div key={l.name} className="rounded-lg bg-white/[0.07] p-2">
                  <p className="truncate text-[11px] font-bold">{l.name}</p>
                  <p className="truncate text-[9px] text-[#C3CEDD]">{kind}</p>
                  <p className="mt-0.5 text-[9px] font-bold text-[#FFC42E]">Follow up today</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
