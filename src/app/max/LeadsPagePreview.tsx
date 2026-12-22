"use client";

import HandoffCard from "@/components/max/HandoffCard";
import { handoffLines, type Handoff } from "@/lib/max-handoffs";
import type { HandoffView } from "@/lib/server/max-handoffs";

// /max: a phone showing a client's private leads page (/max/<token>), with
// sample hand-offs from different places. It renders the real HandoffCard,
// so it always matches what clients see; status taps only change the
// sample. Times are relative to a fixed "now" so server and browser agree.

const NOW = new Date("2027-04-08T17:00:00Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60000).toISOString();

type Sample = Omit<Handoff, "externalKey" | "leadId" | "businessId" | "profileUrl" | "conversationUrl"> & {
  id: string;
  minutesAgo: number;
  status: HandoffView["status"];
};

const SAMPLES: Sample[] = [
  {
    id: "realtor-referral",
    minutesAgo: 25,
    status: "new",
    readiness: "ready",
    name: "Priya and Sam N.",
    email: null,
    phone: "+14025550172",
    handle: null,
    source: "realtor referral",
    audience: "under_contract",
    contactBy: "call",
    moveDate: "2027-05-01",
    zip: "68154",
    toZip: "68022",
    homeSize: "4br",
    totes: 60,
    worries: ["between", "timing"],
    summary:
      "Their realtor connected us after we commented on her new listing. They close April 30 and get keys May 7, so they need totes for a week between homes. Asked for a quote on 60.",
  },
  {
    id: "facebook-group",
    minutesAgo: 130,
    status: "new",
    readiness: "ready",
    name: "Marcus T.",
    email: null,
    phone: null,
    handle: "Marcus T.",
    source: "facebook",
    audience: "box_seekers",
    contactBy: "message",
    moveDate: "2027-04-17",
    zip: "68131",
    toZip: null,
    homeSize: "2br",
    totes: 30,
    worries: ["cost"],
    summary:
      "Asked in his neighborhood group where to find free boxes. We explained totes get dropped off and picked up, no tape. He liked that it costs about the same as buying boxes.",
  },
  {
    id: "reddit",
    minutesAgo: 310,
    status: "new",
    readiness: "ready",
    name: "u/omaha_rn",
    email: null,
    phone: null,
    handle: "u/omaha_rn",
    source: "reddit",
    audience: "travel_workers",
    contactBy: "message",
    moveDate: "2027-05-03",
    zip: "68105",
    toZip: null,
    homeSize: "studio",
    totes: 15,
    worries: ["between"],
    summary: "Travel nurse finishing a 13-week contract. Asked the city subreddit about short-term storage; needs totes for two weeks before her next assignment.",
  },
  {
    id: "realtor-post",
    minutesAgo: 1500,
    status: "contacted",
    readiness: "ready",
    name: "Jess A.",
    email: "jess.a@example.com",
    phone: null,
    handle: null,
    source: "instagram",
    audience: "realtors",
    contactBy: "email",
    moveDate: "2027-05-15",
    zip: "68106",
    toZip: "68127",
    homeSize: "3br",
    totes: 45,
    worries: ["kids"],
    summary: "Commented on her realtor's \u201cunder contract\u201d post. We congratulated her; she asked how many totes a 3-bedroom needs. Two kids and a dog, wants everything labeled by room.",
  },
  {
    id: "nextdoor",
    minutesAgo: 1700,
    status: "new",
    readiness: "planning",
    name: "Linda P.",
    email: null,
    phone: "+14025550139",
    handle: null,
    source: "nextdoor",
    audience: "downsizing",
    contactBy: "call",
    moveDate: "2027-06-12",
    zip: "68114",
    toZip: "68124",
    homeSize: "3br",
    totes: 35,
    worries: ["stairs", "packing"],
    summary: "Downsizing after 30 years in the same house. Her daughter is helping pack in May. Wants to talk again in a few weeks.",
  },
  {
    id: "leasing-office",
    minutesAgo: 4300,
    status: "booked",
    readiness: "ready",
    name: "Tyler B.",
    email: null,
    phone: "+14025550186",
    handle: null,
    source: "leasing office referral",
    audience: "property_managers",
    contactBy: "call",
    moveDate: "2027-04-30",
    zip: "68144",
    toZip: "68137",
    homeSize: "1br",
    totes: 20,
    worries: [],
    summary: "The leasing office at his apartment passes our flyer to residents who give notice. His lease ends April 30.",
  },
];

const VIEWS: HandoffView[] = SAMPLES.map((s) => ({
  id: s.id,
  createdAt: ago(s.minutesAgo),
  readiness: s.readiness,
  status: s.status,
  name: s.name,
  email: s.email,
  phone: s.phone,
  profileUrl: null,
  conversationUrl: null,
  summary: s.summary,
  lines: handoffLines(s),
}));

export default function LeadsPagePreview() {
  const open = VIEWS.filter((h) => h.status === "new" || h.status === "contacted").length;
  return (
    <figure className="mx-auto w-full max-w-[380px]">
      <div className="rounded-[2.75rem] bg-[#1B2A40] p-3 shadow-[0_40px_80px_-30px_rgba(14,26,43,0.6)] ring-1 ring-[#2A3D5E]">
        <div
          className="h-[680px] overflow-y-auto overscroll-contain rounded-[2.1rem] bg-slate-950 px-4 pb-6 pt-5 text-white"
          tabIndex={0}
          aria-label="Sample leads page, scrollable"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand-wordmark.png" alt="" className="h-7 w-auto" />
          <p className="mt-5 text-2xl font-extrabold tracking-tight">Your Totes Co.</p>
          <p className="text-sm text-slate-400">MAX Marketing</p>
          <dl className="mt-4 grid grid-cols-3 gap-2">
            {(
              [
                [46, "people found this week"],
                [19, "we talked with"],
                [6, "handed to you"],
              ] as const
            ).map(([n, label]) => (
              <div key={label} className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5">
                <dt className="sr-only">{label}</dt>
                <dd>
                  <span className="block text-xl font-black text-yellow-400">{n}</span>
                  <span className="block text-[11px] leading-tight text-slate-400">{label}</span>
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-6 text-lg font-extrabold">
            Ready to book <span className="text-yellow-400">{open}</span>
          </p>
          <ul className="mt-3 space-y-2">
            {VIEWS.map((h) => (
              <HandoffCard key={h.id} handoff={h} now={NOW} compact onStatus={async () => true} />
            ))}
          </ul>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-sm text-[#56657B]">Sample leads page. Scroll it, and try the buttons.</figcaption>
    </figure>
  );
}
