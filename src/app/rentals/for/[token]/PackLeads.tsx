"use client";

import { useEffect, useState } from "react";
import { AtSign, Check, ChevronDown, Copy, Globe, Mail, Phone } from "lucide-react";
import { igHandle, siteLabel, telHref, type LeadPackGroup, type LeadPackLead } from "@/lib/lead-pack";
import { mailto, packIntro } from "@/lib/pack-intro";

// The leads as a working list: one kind of partner at a time, a message to
// send, and a check for each one reached out to (kept on this phone only).

type Business = { name: string; area: string; site: string | null };

export default function PackLeads({ groups, business, token }: { groups: LeadPackGroup[]; business: Business; token: string }) {
  const store = `pack-done-${token}`;
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(store) ?? "[]");
      if (Array.isArray(saved)) setDone(saved.filter((x) => typeof x === "string"));
    } catch {
      // Nothing saved, or storage is off
    }
  }, [store]);
  const toggle = (id: string) => {
    const next = done.includes(id) ? done.filter((x) => x !== id) : [...done, id];
    setDone(next);
    try {
      localStorage.setItem(store, JSON.stringify(next));
    } catch {
      // Still checked while the page is open
    }
  };
  const all = groups.flatMap((g) => g.leads.map((l) => `${g.title}|${l.name}`));
  const n = all.filter((id) => done.includes(id)).length;
  return (
    <div>
      <div className="flex items-center gap-4">
        <div className="h-3 flex-1 overflow-hidden rounded-full bg-[#DCE3EC]" role="progressbar" aria-label="Reached out to" aria-valuemin={0} aria-valuemax={all.length} aria-valuenow={n}>
          <div className="h-full rounded-full bg-[#0E1A2B] transition-[width] motion-reduce:transition-none" style={{ width: `${(n / Math.max(all.length, 1)) * 100}%` }} />
        </div>
        <p className="shrink-0 text-base font-bold tabular-nums" aria-live="polite">
          {n} of {all.length} reached out to
        </p>
      </div>
      <div className="mt-5 space-y-3">
        {groups.map((g, i) => (
          <Group key={g.title} group={g} first={i === 0} business={business} done={done} toggle={toggle} />
        ))}
      </div>
    </div>
  );
}

function Group({ group: g, first, business, done, toggle }: { group: LeadPackGroup; first: boolean; business: Business; done: string[]; toggle: (id: string) => void }) {
  const [copied, setCopied] = useState(false);
  const message = packIntro(g.title, business).body;
  const n = g.leads.filter((l) => done.includes(`${g.title}|${l.name}`)).length;
  return (
    <details open={first} className="group rounded-3xl bg-white ring-1 ring-[#DCE3EC]">
      <summary className="flex min-h-[72px] cursor-pointer list-none items-center gap-4 rounded-3xl px-5 py-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E] [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block text-xl font-extrabold leading-snug sm:text-2xl">{g.title}</span>
          <span className="mt-0.5 block text-base font-semibold text-[#56657B]">
            {g.leads.length} {g.leads.length === 1 ? "lead" : "leads"}
            {n > 0 && `, ${n} reached out to`}
          </span>
        </span>
        <ChevronDown className="h-6 w-6 shrink-0 text-[#56657B] transition group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
      </summary>
      <div className="px-5 pb-5">
        {g.blurb && <p className="max-w-3xl text-lg leading-snug text-[#3F5068]">{g.blurb}</p>}
        <details className="mt-4 rounded-2xl bg-[#F2F4F7]">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 text-lg font-bold underline underline-offset-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E] [&::-webkit-details-marker]:hidden">What to say to them</summary>
          <div className="px-4 pb-4">
            <p className="whitespace-pre-line text-lg leading-relaxed">{message}</p>
            <button
              type="button"
              onClick={() =>
                navigator.clipboard
                  .writeText(message)
                  .then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  })
                  .catch(() => {})
              }
              className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#0E1A2B] px-5 text-lg font-extrabold text-white hover:bg-[#1B2D48]"
            >
              {copied ? <Check className="h-5 w-5" aria-hidden /> : <Copy className="h-5 w-5" aria-hidden />}
              {copied ? "Copied" : "Copy message"}
            </button>
          </div>
        </details>
        <ul className="mt-2 grid gap-x-10 md:grid-cols-2">
          {g.leads.map((l) => {
            const id = `${g.title}|${l.name}`;
            return <Lead key={l.name} lead={l} on={done.includes(id)} toggle={() => toggle(id)} email={l.email && mailto(l.email, packIntro(g.title, business, l))} />;
          })}
        </ul>
      </div>
    </details>
  );
}

const chip = "inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-lg bg-[#F2F4F7] px-3 text-base font-semibold hover:bg-[#FFC42E] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]";

function Lead({ lead: l, on, toggle, email }: { lead: LeadPackLead; on: boolean; toggle: () => void; email: string | null }) {
  return (
    <li className="flex gap-3 border-b border-[#DCE3EC] py-4 last:border-0 md:[&:nth-last-child(2):nth-child(odd)]:border-0">
      <button type="button" role="checkbox" aria-checked={on} aria-label={`Reached out to ${l.name}`} onClick={toggle} className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]">
        <span className={`flex h-7 w-7 items-center justify-center rounded-md ${on ? "bg-[#0E1A2B] text-[#FFC42E]" : "ring-2 ring-[#9AA7B8]"}`}>{on && <Check className="h-5 w-5" strokeWidth={3} aria-hidden />}</span>
      </button>
      <div className="min-w-0 flex-1 pt-1.5">
        <p className={`text-lg font-extrabold leading-snug ${on ? "text-[#56657B] line-through" : ""}`}>{l.url ? (
            <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="underline decoration-[#C9D3E0] underline-offset-4 hover:decoration-current">
              {l.name}
            </a>
          ) : (
            l.name
          )}
        </p>
        {(l.note ?? l.area) && <p className="mt-0.5 text-base leading-snug text-[#3F5068]">{l.note ?? l.area}</p>}
        <div className="mt-2.5 flex flex-wrap gap-2">
          {l.phone && (
            <a className={chip} href={telHref(l.phone)}>
              <Phone className="h-4 w-4 shrink-0" aria-hidden /> {l.phone}
            </a>
          )}
          {email && (
            <a className={chip} href={email} title={l.email ?? undefined}>
              <Mail className="h-4 w-4 shrink-0" aria-hidden /> Email
            </a>
          )}
          {l.instagram && (
            <a className={chip} href={l.instagram} target="_blank" rel="noopener noreferrer nofollow">
              <AtSign className="h-4 w-4 shrink-0" aria-hidden /> <span className="truncate">{igHandle(l.instagram).replace(/^@/, "")}</span>
            </a>
          )}
          {l.url && !l.phone && !email && !l.instagram && (
            <a className={chip} href={l.url} target="_blank" rel="noopener noreferrer nofollow">
              <Globe className="h-4 w-4 shrink-0" aria-hidden /> <span className="truncate">{siteLabel(l.url)}</span>
            </a>
          )}
        </div>
      </div>
    </li>
  );
}
