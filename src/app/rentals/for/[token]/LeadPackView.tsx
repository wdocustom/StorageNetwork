import Link from "next/link";
import { ArrowRight, AtSign, Check, Globe, Mail, Phone } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { igHandle, leadPackCount, packPackages, shortPackName, siteLabel, suggestPackSlug, telHref, type LeadPack, type LeadPackLead, type LeadPackPost } from "@/lib/lead-pack";
import { brandInk, formatCents } from "@/lib/tote-business";
import MaxLoop from "@/components/rentals/MaxLoop";

// The lead pack page's layout (./page.tsx loads the pack).

export default function LeadPackView({ pack, token }: { pack: LeadPack; token: string }) {
  const name = shortPackName(pack);
  const color = pack.business.color ?? "#0E1A2B";
  const partners = pack.groups.reduce((n, g) => n + g.leads.length, 0);
  const confirmed = pack.posts.filter((p) => p.confirmed);
  const reachable = pack.groups.reduce((n, g) => n + g.leads.filter((l) => l.phone || l.email).length, 0);
  const maybe = pack.posts.filter((p) => !p.confirmed);
  const go = (to?: string) => `/rentals/for/${token}/go${to ? `?to=${to}` : ""}`;

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      {/* ── Who it's for ── */}
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-5xl px-4 pb-14 pt-5 sm:pb-20">
          <nav className="flex items-center justify-between gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand-wordmark.png" alt="Storage Network" className="h-10 w-auto sm:h-11" />
            <span className="rounded-full bg-white/10 px-3 py-1 text-sm font-semibold text-[#C3CEDD]">Made for {name}</span>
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
            {i === Math.min(1, pack.groups.length - 1) && <Showcase pack={pack} name={name} color={color} partners={partners} go={go} />}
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
            <MaxLoop business={name} outsideHref={go("outside")} />
          </div>
          <a href={go("max")} className="mt-8 inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C]">
            See how MAX works <ArrowRight className="h-5 w-5" aria-hidden />
          </a>
        </section>

        {/* ── The close: gentle ── */}
        <section className="my-16 overflow-hidden rounded-3xl bg-white p-7 ring-1 ring-[#DCE3EC] sm:my-20 sm:p-12" aria-labelledby="more">
          <h2 id="more" className="max-w-2xl text-[32px] font-extrabold leading-[1.08] tracking-tight sm:text-[44px]">
            This was one search. We run them several times a day.
          </h2>
          <p className="mt-4 max-w-2xl text-xl leading-relaxed text-[#3F5068]">
            Storage Network runs the booking site, payments, scheduling and follow-ups for tote rental businesses, and keeps finding, warming up and talking with leads like
            these. Take a look at what it could do for {name}.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <a href={go("join")} className="inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-[#0E1A2B] px-4 text-lg sm:px-7 sm:text-xl font-extrabold text-white hover:bg-[#1B2D48]">
              Make this my booking site, free <ArrowRight className="h-5 w-5" aria-hidden />
            </a>
            <a href={go("plans")} className="inline-flex min-h-14 items-center justify-center rounded-xl px-7 text-xl font-bold text-[#0E1A2B] ring-2 ring-[#0E1A2B] hover:bg-[#F2F4F7]">
              See plans and pricing
            </a>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#DCE3EC] py-8 text-center text-sm text-[#56657B]">
        A one-time sample from{" "}
        <Link href="/rentals" className="font-semibold underline underline-offset-2">
          Storage Network
        </Link>
        . Contacts are from public business pages and posts.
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
function Showcase({ pack, name, color, partners, go }: { pack: LeadPack; name: string; color: string; partners: number; go: (to?: string) => string }) {
  const ink = brandInk(color);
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
            Here&apos;s {name} on Storage Network: your booking site with your packages and colors, card payments and dates, and every partner on this page in your Sales
            list with follow-ups set.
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
          <a href={go("join")} className="mt-7 flex min-h-14 items-center justify-center gap-2 rounded-xl bg-[#0E1A2B] px-4 text-lg sm:px-7 sm:text-xl font-extrabold text-white hover:bg-[#1B2D48]">
            Make this my booking site, free <ArrowRight className="h-5 w-5 shrink-0" aria-hidden />
          </a>
          <p className="mt-3 text-base text-[#56657B]">Your name, {pack.business.color ? "colors" : "area"} and these packages carry over. Free until you go live.</p>
          <a href={go("plans")} className="mt-2 inline-block py-1 text-lg font-bold underline underline-offset-4">
            See plans and pricing
          </a>
        </div>

        <div className="relative mx-auto flex w-full max-w-[460px] items-end justify-center gap-4" aria-hidden>
          {/* Their booking site, in a phone */}
          <div className="w-[230px] shrink-0 rounded-[34px] bg-[#0E1A2B] p-2.5 shadow-[0_30px_60px_-20px_rgba(14,26,43,0.55)]">
            <div className="overflow-hidden rounded-[26px] bg-white">
              <div className="flex items-center justify-center bg-[#F2F4F7] px-3 py-2 text-[10px] font-semibold text-[#56657B]">{slug}.storage-network.app</div>
              <div className="px-4 pb-3 pt-3" style={{ background: color, color: ink }}>
                <p className="text-[15px] font-extrabold leading-tight">{name}</p>
                <p className="text-[11px] opacity-80">{pack.business.area}</p>
                <p className="mt-3 text-[19px] font-extrabold leading-[1.1]">Moving totes, delivered to your door.</p>
              </div>
              <div className="space-y-1.5 p-3">
                {pkgs.slice(0, 3).map((p, i) => (
                  <div key={p.name} className={`rounded-xl p-2.5 ring-1 ${i === 0 ? "ring-2" : "ring-[#DCE3EC]"}`} style={i === 0 ? { boxShadow: `0 0 0 2px ${color}` } : undefined}>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate text-[12px] font-extrabold">{p.name}</p>
                      <p className="text-[12px] font-extrabold tabular-nums">{formatCents(p.price_cents).replace(/\.00$/, "")}</p>
                    </div>
                    <p className="text-[10px] text-[#56657B]">
                      {p.totes} totes{p.period ? `, ${p.period}` : ""}
                    </p>
                  </div>
                ))}
                <div className="mt-2 rounded-xl py-2 text-center text-[13px] font-extrabold" style={{ background: color, color: ink }}>
                  Book now
                </div>
              </div>
            </div>
          </div>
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
