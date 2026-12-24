import { Phone } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { siteStyle } from "@/components/sites/SiteHero";
import { networkLook } from "@/lib/site-look";
import { NETWORK_BRAND, type ToteBusinessPlan } from "@/lib/tote-business";

// The frame around a customer's own pages on a booking site (their rental,
// their review): the business's header, a quiet footer.

export type ShellBusiness = {
  name: string;
  slug: string;
  plan: ToteBusinessPlan;
  logo_url: string | null;
  brand_color: string;
  city: string | null;
  contact_phone: string | null;
  contact_email: string | null;
};

export function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

export default function CustomerShell({ business: b, children }: { business: ShellBusiness; children: React.ReactNode }) {
  const network = b.plan === "network";
  const color = network ? NETWORK_BRAND.color : b.brand_color;
  const cityName = network ? b.name.replace(/^Storage Network\s*/, "") : "";
  return (
    <div
      className={`${legible.className} min-h-screen bg-[var(--page)] text-[#0E1A2B]`}
      style={siteStyle(network ? networkLook(b.slug, b.city) : { font: "network", shape: "soft", ground: "#FFFFFF" }, color)}
    >
      <header className={network ? "bg-[var(--deep)] text-white" : "border-b border-[var(--line)] bg-white"}>
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <a href="/" className="flex min-w-0 items-center gap-3">
            {network ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand-wordmark.png" alt="Storage Network" className="h-9 w-auto" />
                {cityName && (
                  <span className="rounded-full px-3 py-0.5 text-sm font-extrabold" style={{ background: NETWORK_BRAND.color, color: NETWORK_BRAND.navy }}>
                    {cityName}
                  </span>
                )}
              </>
            ) : (
              <>
                {b.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.logo_url} alt="" className="h-10 w-10 shrink-0 rounded-[var(--r-btn)] object-contain" />
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--r-btn)] text-lg font-black" style={{ background: "var(--brand)", color: "var(--brand-ink)" }}>
                    {b.name.charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="truncate text-lg font-extrabold">{b.name}</span>
              </>
            )}
          </a>
          {b.contact_phone && (
            <a
              href={telHref(b.contact_phone)}
              className={`ml-auto flex min-h-11 shrink-0 items-center gap-2 rounded-[var(--r-btn)] px-3 text-sm font-bold ${network ? "bg-white/10 hover:bg-white/15" : "bg-[var(--page)] hover:bg-[#E6EAF0]"}`}
            >
              <Phone className="h-4 w-4" aria-hidden /> Call
            </a>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-8">{children}</main>
      <footer className="pb-10 text-center text-sm text-[#56657B]">
        {network ? "A locally run part of Storage Network." : <>Bookings powered by <a href="https://storage-network.app/rentals" className="underline underline-offset-4">Storage Network</a>.</>}
      </footer>
    </div>
  );
}
