import { Handshake, MessageCircle, RefreshCw, Search, Send } from "lucide-react";

// MAX with Marketing as a loop: what Storage Network does for a business,
// over and over. Shown on /rentals and on lead pack pages (/rentals/for/<token>).

const STEPS = [
  { icon: Search, title: "We find them", body: "Realtors, organizers, movers and people posting about their move, near you. New ones every week." },
  { icon: Send, title: "We reach out", body: "As Storage Network, by comment, DM or email, so you're introduced, not cold-calling." },
  { icon: MessageCircle, title: "We talk with them", body: "Answer questions, share your packages and prices, and keep the conversation going." },
  { icon: Handshake, title: "We hand them to you", body: "When they're ready to book, you get their details and the conversation so far." },
] as const;

export default function MaxLoop({ dark = true, business }: { dark?: boolean; business?: string }) {
  const muted = dark ? "text-[#C3CEDD]" : "text-[#3F5068]";
  const card = dark ? "bg-white/[0.06] ring-1 ring-white/10" : "bg-white ring-1 ring-[#DCE3EC]";
  return (
    <div>
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => {
          const Icon = s.icon;
          return (
            <li key={s.title} className={`relative rounded-2xl p-5 ${card}`}>
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFC42E]">
                  <Icon className="h-5 w-5 text-[#0E1A2B]" strokeWidth={2.25} aria-hidden />
                </span>
                <span className={`text-sm font-extrabold tabular-nums ${muted}`}>Step {i + 1}</span>
              </div>
              <p className="mt-4 text-xl font-extrabold leading-tight">{s.title === "We hand them to you" && business ? `We hand them to ${business}` : s.title}</p>
              <p className={`mt-1.5 text-base leading-snug ${muted}`}>{s.body}</p>
            </li>
          );
        })}
      </ol>
      <p className={`mt-4 flex items-start gap-3 rounded-2xl p-4 text-lg leading-snug ${dark ? "bg-[#FFC42E] text-[#0E1A2B]" : "bg-[#0E1A2B] text-white"}`}>
        <RefreshCw className="mt-0.5 h-6 w-6 shrink-0" aria-hidden />
        <span>
          <strong>Then we do it again.</strong> The search never stops, and we circle back with people who weren&apos;t ready yet, so new leads keep coming to you.
        </span>
      </p>
    </div>
  );
}
