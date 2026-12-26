import Image from "next/image";
import { Phone } from "lucide-react";
import { legible } from "@/app/fonts/legible";
import { siteStyle } from "@/components/sites/SiteHero";
import { DISPLAY, type SiteLook } from "@/lib/site-look";
import { NETWORK_BRAND, storefrontUrl, type ToteBusinessPlan } from "@/lib/tote-business";

// The frame around a customer's own pages on a booking site (their rental,
// their review, their agreement): dressed like the site they booked on, with
// its color and artwork behind the page's title.

export type ShellBusiness = {
  name: string;
  slug: string;
  custom_domain?: string | null;
  plan: ToteBusinessPlan;
  logo_url: string | null;
  contact_phone: string | null;
  look: SiteLook;
  /** The site's main color */
  color: string;
};

export function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

/** hero: the page's title, set beside the site's artwork, and what goes under both */
export default function CustomerShell({ business: b, hero, children }: { business: ShellBusiness; hero?: { title: string; under: React.ReactNode }; children: React.ReactNode }) {
  const network = b.plan === "network";
  const cityName = network ? b.name.replace(/^Storage Network\s*/, "") : "";
  return (
    <div className={`${legible.className} min-h-screen bg-[var(--page)] text-[#0E1A2B] print:bg-white`} style={siteStyle(b.look, b.color)}>
      <header className={`relative overflow-hidden bg-[var(--ground)] text-[var(--ground-ink)] ${b.look.ground === "#FFFFFF" ? "border-b border-[var(--line)]" : ""}`}>
        <div className="relative z-10 mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <a href={storefrontUrl(b.slug, b.custom_domain)} className="flex min-h-11 min-w-0 items-center gap-3">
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
                {b.logo_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.logo_url} alt="" className="h-11 w-11 shrink-0 rounded-[var(--r-in)] bg-white object-contain" />
                )}
                <span className="truncate text-2xl" style={DISPLAY}>
                  {b.name}
                </span>
              </>
            )}
          </a>
          {b.contact_phone && (
            <a
              href={telHref(b.contact_phone)}
              className="ml-auto flex min-h-11 shrink-0 items-center gap-2 rounded-[var(--r-btn)] bg-white px-4 text-base font-bold text-[#0E1A2B] shadow-sm hover:bg-[#F1F4F8] print:hidden"
            >
              <Phone className="h-4 w-4" aria-hidden /> Call
            </a>
          )}
        </div>
        {hero && (
          <div className="relative mx-auto max-w-2xl px-4 pb-11 sm:pb-14">
            <div className={`relative flex items-end ${b.look.art ? "min-h-[150px] sm:min-h-[210px]" : "pt-6"}`}>
              {b.look.art && (
                // Runs up behind the business's name, and fades out before the words under it
                <div
                  className="pointer-events-none absolute -right-4 -top-[34px] bottom-0 w-[56%] [mask-composite:intersect] [mask-image:linear-gradient(to_right,transparent,black_30%),linear-gradient(to_bottom,transparent,black_18%,black_80%,transparent)] sm:w-[52%] sm:[mask-image:linear-gradient(to_right,transparent,black_30%,black_85%,transparent),linear-gradient(to_bottom,transparent,black_18%,black_80%,transparent)]"
                  aria-hidden
                >
                  <Image src={b.look.art} alt="" fill priority sizes="(min-width: 640px) 350px, 56vw" className="object-cover object-[60%_50%]" />
                </div>
              )}
              <h1 className={`relative text-balance pt-3 text-[34px] leading-[1.05] sm:text-[48px] ${b.look.art ? "max-w-[62%]" : ""}`} style={DISPLAY}>
                {hero.title}
              </h1>
            </div>
            <div className="relative mt-3">{hero.under}</div>
          </div>
        )}
      </header>
      <main className={`relative mx-auto max-w-2xl px-4 pb-16 ${hero ? "-mt-5" : "pt-8"}`}>{children}</main>
      <footer className="px-4 pb-10 text-center text-sm text-[#56657B]">
        {network ? "A locally run part of Storage Network." : <>Bookings powered by <a href="https://storage-network.app/rentals" className="underline underline-offset-4">Storage Network</a>.</>}
      </footer>
    </div>
  );
}
