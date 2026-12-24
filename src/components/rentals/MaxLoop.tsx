import Link from "next/link";
import { ArrowRight, Handshake, MessageCircle, MessagesSquare, RefreshCw, Search } from "lucide-react";
import { MAX_CLIENT_INTRO_LABEL, MAX_CLIENT_PRICE_LABEL } from "@/lib/max-clients";

// MAX with Marketing as a loop: what Storage Network does for a business,
// several times a day. Shown on /rentals and on lead pack pages
// (/rentals/for/<token>), with the plan for businesses that keep their own
// website and booking (/max).

const STEPS = [
  {
    icon: Search,
    title: "We find them",
    body: "Realtors' listing posts, moving and storage companies, U-Haul pages, people planning a renovation and campus parent groups, local to you.",
  },
  {
    icon: MessageCircle,
    title: "We warm up the comments",
    body: "We comment on those posts as Storage Network, so the people reading along hear about you before they need totes.",
  },
  {
    icon: MessagesSquare,
    title: "We talk in DMs",
    body: "We answer their questions, share your packages and prices, and sell the tote rental for you.",
  },
  {
    icon: Handshake,
    title: "They book with you",
    body: "On Storage Network, they book and pay on your booking site. You get the order, the details and the conversation so far.",
  },
] as const;

export default function MaxLoop({ dark = true, business, outsideHref = "/max" }: { dark?: boolean; business?: string; /** null: leave out the plan for businesses keeping their own website */ outsideHref?: string | null }) {
  const muted = dark ? "text-[#C3CEDD]" : "text-[#3F5068]";
  const card = dark ? "bg-white/[0.06] ring-1 ring-white/10" : "bg-white ring-1 ring-[#DCE3EC]";
  return (
    <div>
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => {
          const Icon = s.icon;
          return (
            <li key={s.title} className={`rounded-2xl p-5 ${card}`}>
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFC42E]">
                  <Icon className="h-5 w-5 text-[#0E1A2B]" strokeWidth={2.25} aria-hidden />
                </span>
                <span className={`text-sm font-extrabold tabular-nums ${muted}`}>Step {i + 1}</span>
              </div>
              <p className="mt-4 text-xl font-extrabold leading-tight">{s.title === "They book with you" && business ? `They book with ${business}` : s.title}</p>
              <p className={`mt-1.5 text-base leading-snug ${muted}`}>{s.body}</p>
            </li>
          );
        })}
      </ol>
      <p className={`mt-4 flex items-start gap-3 rounded-2xl p-4 text-lg leading-snug ${dark ? "bg-[#FFC42E] text-[#0E1A2B]" : "bg-[#0E1A2B] text-white"}`}>
        <RefreshCw className="mt-0.5 h-6 w-6 shrink-0" aria-hidden />
        <span>
          <strong>Several times a day, every day.</strong> We keep finding new people and circle back with the ones who weren&apos;t ready yet, so leads keep coming to you.
        </span>
      </p>
      {outsideHref && <div className={`mt-4 flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between ${card}`}>
        <p className={`text-lg leading-snug ${muted}`}>
          <strong className={dark ? "text-white" : "text-[#0E1A2B]"}>Keeping your own website and booking?</strong> That&apos;s fine too. Our outside marketing plan does all of
          the above and brings each lead to you, ready to talk, and you take it from there. ({MAX_CLIENT_PRICE_LABEL}, {MAX_CLIENT_INTRO_LABEL}.)
        </p>
        <Link
          href={outsideHref}
          className={`inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-lg font-extrabold ${dark ? "bg-white text-[#0E1A2B] hover:bg-[#F2F4F7]" : "bg-[#0E1A2B] text-white hover:bg-[#1B2D48]"}`}
        >
          See the outside plan <ArrowRight className="h-5 w-5" aria-hidden />
        </Link>
      </div>}
    </div>
  );
}
