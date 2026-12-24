"use client";

// Settings: setting up a Google Business Profile, step by step, as a
// service-area business (no storefront customers visit, so the home address
// stays hidden). Everything Google asks for is filled in from what the
// business already gave us, with copy buttons, so the name, phone and cities
// match its booking site and city pages exactly: search engines trust a
// business more when those agree everywhere. The last step brings the
// profile's review link back here, which the review thank-you then offers.

import { useState } from "react";
import { Check, Copy, ExternalLink, MapPinned } from "lucide-react";
import type { ToteBusiness } from "@/app/actions/tote-business";
import { storefrontUrl, displayName } from "@/lib/tote-business";
import type { CityPageLink } from "@/lib/server/tote-rental-cities";

const card = "rounded-2xl border border-slate-800 bg-slate-900/60 p-4";
/** Google takes up to 20 service areas */
const MAX_AREAS = 20;

function CopyField({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="mt-1.5 flex items-center gap-2 rounded-lg bg-slate-950/60 px-3 py-2">
      <span className="min-w-0 flex-1 break-words font-mono text-xs text-slate-200">{value}</span>
      <button
        type="button"
        onClick={() => navigator.clipboard?.writeText(value).then(() => (setDone(true), setTimeout(() => setDone(false), 1500)))}
        className="flex shrink-0 items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-xs font-bold hover:bg-slate-700"
        aria-label={`Copy ${label}`}
      >
        {done ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
        {done ? "Copied" : "Copy"}
      </button>
    </span>
  );
}

export default function GoogleProfileCard({ biz, cities, onAddLink }: { biz: ToteBusiness; cities: CityPageLink[]; onAddLink: () => void }) {
  const name = displayName({ plan: biz.plan, name: biz.name, city: biz.city });
  const site = storefrontUrl(biz.slug, biz.custom_domain);
  const areas = cities.slice(0, MAX_AREAS).map((c) => `${c.city}, ${c.stateCode}`);
  const linked = !!biz.google_url;
  const steps: { title: string; body: React.ReactNode }[] = [
    {
      title: "Start your profile",
      body: (
        <>
          Open{" "}
          <a href="https://business.google.com/create" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-yellow-400 underline">
            Google Business Profile <ExternalLink className="h-3 w-3" />
          </a>{" "}
          and enter your business name exactly as customers see it:
          <CopyField value={name} label="business name" />
        </>
      ),
    },
    {
      title: "Pick your category",
      body: <>Type &ldquo;moving&rdquo; or &ldquo;rental&rdquo; and choose the closest match to renting moving totes.</>,
    },
    {
      title: "Choose “No” for a location customers visit",
      body: <>You deliver, so you&apos;re a service-area business. Google keeps your home address off your profile; it only uses it to verify you.</>,
    },
    {
      title: "Add the areas you serve",
      body: areas.length ? (
        <>
          Your service area, biggest first{cities.length > MAX_AREAS ? ` (Google takes ${MAX_AREAS})` : ""}:
          <CopyField value={areas.join("; ")} label="service areas" />
        </>
      ) : (
        <>Set your service area above first; your cities will show here.</>
      ),
    },
    {
      title: "Use the same phone and your booking site",
      body: (
        <>
          {biz.contact_phone ? (
            <>
              Phone (the same one on your booking site):
              <CopyField value={biz.contact_phone} label="phone" />
            </>
          ) : (
            <>Add a phone number to your profile here first, then use that same number on Google.</>
          )}
          <span className="mt-2 block">Website:</span>
          <CopyField value={site} label="website" />
        </>
      ),
    },
    {
      title: "Verify",
      body: <>Google confirms you&apos;re real, usually by a short video or a code. It can take a few days.</>,
    },
    {
      title: "Bring your review link back here",
      body: (
        <>
          In your profile, tap <strong>Ask for reviews</strong>, copy the link, and paste it in{" "}
          <button type="button" onClick={onAddLink} className="font-semibold text-yellow-400 underline">
            Google reviews link
          </button>
          . After every review on your booking site, customers are offered your Google page too.
        </>
      ),
    },
  ];

  return (
    <section className={card}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-400/10 text-yellow-400">
          <MapPinned className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold">Show up on Google Maps</h2>
          <p className="text-sm text-slate-400">
            A free Google Business Profile puts you in map results for &ldquo;moving totes near me&rdquo;. About 10 minutes, then Google verifies you.
          </p>
        </div>
        {linked && (
          <span className="ml-auto flex shrink-0 items-center gap-1 rounded-full bg-emerald-400/10 px-2.5 py-1 text-xs font-bold text-emerald-400">
            <Check className="h-3.5 w-3.5" /> Linked
          </span>
        )}
      </div>
      <ol className="mt-4 space-y-3">
        {steps.map((s, i) => {
          const done = linked && i === steps.length - 1;
          return (
            <li key={s.title} className="flex gap-3">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${done ? "bg-emerald-400 text-slate-950" : "bg-slate-800 text-yellow-400"}`}
              >
                {done ? <Check className="h-4 w-4" /> : i + 1}
              </span>
              <div className="min-w-0 flex-1 text-sm text-slate-300">
                <p className="font-bold text-white">{s.title}</p>
                <div className="mt-0.5">{s.body}</div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
