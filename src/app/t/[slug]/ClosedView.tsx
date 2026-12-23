import { legible } from "@/app/fonts/legible";
import { brandInk } from "@/lib/tote-business";
import type { ClosedStorefront } from "@/lib/server/storefront-closed";

// A booking site's public address before it's live (or while it's offline).

export default function ClosedView({ site: s }: { site: ClosedStorefront }) {
  return (
    <main className={`${legible.className} flex min-h-screen flex-col items-center justify-center bg-[#F2F4F7] px-5 py-12 text-center text-[#0E1A2B]`}>
      {s.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={s.logoUrl} alt="" className="h-20 w-20 rounded-2xl bg-white object-contain" />
      ) : (
        <span className="flex h-20 w-20 items-center justify-center rounded-2xl text-4xl font-black" style={{ background: s.color, color: brandInk(s.color) }} aria-hidden>
          {s.name.charAt(0).toUpperCase()}
        </span>
      )}
      <p className="mt-6 text-xl font-bold text-[#3F5068]">{s.name}</p>
      <h1 className="mt-1 max-w-xl text-[38px] font-extrabold leading-[1.06] tracking-tight sm:text-[52px]">
        {s.comingSoon ? "Moving tote rentals, coming soon." : "Not taking online bookings right now."}
      </h1>
      <p className="mt-4 max-w-md text-lg leading-relaxed text-[#3F5068]">
        {s.comingSoon ? "This booking site isn't open yet. Check back soon to rent reusable moving totes, dropped off and picked up." : "Check back soon."}
      </p>
      <p className="mt-10 text-base text-[#56657B]">
        Is this your site?{" "}
        <a href="https://storage-network.app/login?redirect=/rentals/dashboard" className="font-bold text-[#0E1A2B] underline underline-offset-4">
          Sign in to {s.comingSoon ? "finish setup" : "your dashboard"}
        </a>
      </p>
    </main>
  );
}
