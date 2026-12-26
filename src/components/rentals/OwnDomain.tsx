import { ArrowDown, Check, Lock } from "lucide-react";

// A business's own domain on its booking site: the feature, as a picture.
// Shown on /rentals and on lead pack pages. What it says matches Settings →
// Your domain (src/lib/site-domain.ts): one record, and both addresses work.

function Bar({ address, main }: { address: string; main?: boolean }) {
  return (
    <p className={`flex min-h-14 items-center gap-2.5 rounded-xl px-4 ${main ? "bg-white text-[#0E1A2B] ring-[3px] ring-[#FFC42E]" : "bg-white/[0.08] text-[#C3CEDD]"}`}>
      <Lock className={`h-4 w-4 shrink-0 ${main ? "" : "opacity-70"}`} aria-hidden />
      <span className={`min-w-0 [overflow-wrap:anywhere] ${main ? "text-lg font-extrabold sm:text-2xl" : "text-base font-semibold"}`}>{address}</span>
    </p>
  );
}

const STEPS = ["Type in your domain. We find out who manages it.", "Add the one record we give you, with steps for your company.", "We secure it and tell you when it's live."];

export default function OwnDomain({ domain, ours }: { /** "acmetotes.com"; null when they don't have one we know of */ domain: string | null; /** "acme" */ ours: string }) {
  const d = domain ?? "yourname.com";
  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:items-center lg:gap-14">
      <div className="rounded-3xl bg-[#0E1A2B] p-5 text-white sm:p-8">
        <p className="mb-2 text-base font-semibold text-[#C3CEDD]">The address we give you</p>
        <Bar address={`${ours}.storage-network.app`} />
        <ArrowDown className="mx-auto my-3 h-7 w-7 text-[#FFC42E]" strokeWidth={2.5} aria-hidden />
        <p className="mb-2 text-base font-semibold text-[#C3CEDD]">The address your customers see</p>
        <Bar address={`www.${d}`} main />
        <p className="mt-5 text-base leading-snug text-[#C3CEDD]">
          Keeping the website you have? Put booking next to it at <strong className="whitespace-nowrap text-white">book.{d}</strong>.
        </p>
      </div>
      <ol className="space-y-5">
        {STEPS.map((x, i) => (
          <li key={x} className="flex gap-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0E1A2B] text-lg font-extrabold text-[#FFC42E]" aria-hidden>
              {i === STEPS.length - 1 ? <Check className="h-5 w-5" strokeWidth={3} /> : i + 1}
            </span>
            <span className="pt-1.5 text-xl font-bold leading-snug">{x}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
