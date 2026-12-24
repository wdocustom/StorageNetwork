import { Facebook, Instagram, Phone, Star } from "lucide-react";
import type { Storefront } from "@/app/actions/tote-business";
import { legible } from "@/app/fonts/legible";
import { formatCents, isDemoSlug, titleCase } from "@/lib/tote-business";
import { heroLine } from "@/lib/site-look";
import SiteHero, { SiteButton, SiteSteps, siteStyle } from "@/components/sites/SiteHero";
import { DISPLAY } from "@/lib/site-look";
import StorefrontBooking from "./StorefrontBooking";
import StorefrontReviews from "./StorefrontReviews";
import StorefrontHelp from "./StorefrontHelp";
import StorefrontMerch from "./StorefrontMerch";
import VisitBeacon from "./VisitBeacon";

// The storefront a rental business's customers see. The personality is in the
// look (src/lib/site-look.ts): picture, headline, colors and typeface. The
// booking questions stay plain, so booking stays easy.

function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

export default function StorefrontView({ storefront: s }: { storefront: Storefront }) {
  const { business: b, packages } = s;
  // City sites wear Storage Network's brand; own-brand and MAX sites wear theirs.
  const network = b.plan === "network";
  const { look, brand: color } = s;
  const prices = packages.flatMap((p) => p.pricing_tiers.map((t) => t.price_cents));
  const from = prices.length ? Math.min(...prices) : null;
  const cityName = b.city ? titleCase(b.city) : "";
  const where = [cityName, b.state].filter(Boolean).join(", ");

  return (
    <div
      className={`${legible.className} min-h-screen bg-[var(--page)] text-[#0E1A2B]`}
      style={siteStyle(look, color)}
    >
      {!s.preview && <VisitBeacon slug={b.slug} />}
      {s.preview && (
        <div className="bg-[var(--deep)] px-4 py-2 text-center text-sm text-white">
          {s.previewOnly
            ? "Preview: only people with this link can see this page. Booking opens when the site goes live."
            : "Preview: only people with your preview link can see this page until you go live. You're signed in, so you can place a test booking."}
        </div>
      )}

      <SiteHero
        look={look}
        brand={color}
        headline={look.headline}
        line={heroLine(b.tagline, look.headline, network ? null : cityName || null)}
        bar={
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:py-4">
            {network ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src="/brand-wordmark.png" alt="Storage Network" className="h-12 w-auto" />
            ) : (
              b.logo_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={b.logo_url} alt="" className="h-12 w-12 shrink-0 rounded-[var(--r-in)] bg-white object-contain" />
              )
            )}
            <span className="min-w-0">
              <span className="block truncate text-xl font-extrabold leading-tight">{network ? cityName : b.name}</span>
              {!network && where && <span className="block text-sm">{where}</span>}
            </span>
            <span className="ml-auto flex items-center gap-4">
              {s.merch && (
                <a href="#merch" className="text-sm font-semibold underline underline-offset-4">
                  {s.merch.title}
                </a>
              )}
              {b.website_url && (
                <a href={b.website_url} rel="noopener" className="hidden text-sm font-semibold underline underline-offset-4 sm:inline">
                  Our website
                </a>
              )}
              {b.contact_phone && (
                <a href={telHref(b.contact_phone)} className="flex min-h-11 items-center gap-2 rounded-[var(--r-btn)] px-4 text-sm font-bold ring-2 ring-current hover:bg-white/10">
                  <Phone className="h-4 w-4" aria-hidden />
                  <span className="hidden sm:inline">{b.contact_phone}</span>
                  <span className="sm:hidden">Call</span>
                </a>
              )}
            </span>
          </div>
        }
      >
        {from !== null && (
          <SiteButton href="#book" look={look} brand={color}>
            Pick your totes, from {formatCents(from)}
          </SiteButton>
        )}
      </SiteHero>
      <SiteSteps steps={look.steps} />

      <main id="book" className="mx-auto max-w-6xl scroll-mt-2 px-4 pb-32 pt-8 lg:pb-16">
        {packages.length === 0 ? (
          <p className="rounded-[var(--r)] bg-white p-6 text-[#3F5068] ring-1 ring-[var(--line)]">No packages are available right now. Please check back soon.</p>
        ) : (
          <StorefrontBooking
            slug={b.slug}
            packages={packages}
            minNoticeDays={b.min_notice_days}
            servesZips={b.servesZips}
            businessName={b.name}
            paysOnline={b.paysOnline}
            lid={color}
            pickLabel={look.pick}
            agreement={s.agreement}
            extras={s.extras}
            distanceFees={s.distanceFees}
            timeWindows={s.timeWindows}
            schedule={s.schedule}
            hasDiscounts={s.hasDiscounts}
            previewOnly={s.previewOnly}
            sample={isDemoSlug(b.slug)}
          />
        )}
      </main>

      <StorefrontReviews reviews={s.reviews} businessName={b.name} />
      {s.merch && <StorefrontMerch merch={s.merch} businessName={b.name} />}
      <StorefrontHelp slug={b.slug} faqs={s.faqs} businessName={b.name} canMessage={!!b.contact_email && !s.preview} />

      <footer className="bg-[var(--deep)] pb-28 pt-12 text-white/80 lg:pb-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-start justify-between gap-6 px-4 text-sm">
          {look.signoff && (
            <p className="w-full text-balance text-[30px] leading-[1.1] text-white sm:text-[42px]" style={DISPLAY}>
              {look.signoff}
            </p>
          )}
          {(b.contact_phone || b.contact_email) && (
            <div>
              <p className="font-bold text-white">Questions before you book?</p>
              <p className="mt-1 space-x-4">
                {b.contact_phone && (
                  <a href={telHref(b.contact_phone)} className="font-semibold text-white underline underline-offset-4">
                    {b.contact_phone}
                  </a>
                )}
                {b.contact_email && (
                  <a href={`mailto:${b.contact_email}`} className="font-semibold text-white underline underline-offset-4">
                    {b.contact_email}
                  </a>
                )}
              </p>
            </div>
          )}
          {(s.links.instagram || s.links.facebook || s.links.google) && (
            <ul className="flex flex-wrap items-center gap-2" aria-label={`${b.name} elsewhere`}>
              {s.links.google && (
                <li>
                  <a href={s.links.google} target="_blank" rel="noopener" className="flex min-h-11 items-center gap-2 rounded-[var(--r-btn)] bg-white/10 px-3.5 font-bold text-white hover:bg-white/20">
                    <Star className="h-4 w-4" aria-hidden /> Our Google reviews
                  </a>
                </li>
              )}
              {s.links.instagram && (
                <li>
                  <a href={s.links.instagram} target="_blank" rel="noopener" className="flex h-11 w-11 items-center justify-center rounded-[var(--r-btn)] bg-white/10 text-white hover:bg-white/20" aria-label="Instagram">
                    <Instagram className="h-5 w-5" aria-hidden />
                  </a>
                </li>
              )}
              {s.links.facebook && (
                <li>
                  <a href={s.links.facebook} target="_blank" rel="noopener" className="flex h-11 w-11 items-center justify-center rounded-[var(--r-btn)] bg-white/10 text-white hover:bg-white/20" aria-label="Facebook">
                    <Facebook className="h-5 w-5" aria-hidden />
                  </a>
                </li>
              )}
            </ul>
          )}
          {s.cities.length > 0 && (
            <nav className="w-full" aria-label="Where we deliver">
              <p className="font-bold text-white">Where we deliver</p>
              <p className="mt-1 leading-relaxed">
                {s.cities.map((c, i) => (
                  <span key={c.slug}>
                    {i > 0 && ", "}
                    <a href={`https://storage-network.app/tote-rentals/${c.slug}`} className="hover:underline">
                      {c.city}
                    </a>
                  </span>
                ))}
              </p>
            </nav>
          )}
          {!s.preview && !isDemoSlug(b.slug) && (
            <p className="w-full">
              <a href={`https://storage-network.app/providers/${b.slug}`} className="font-bold text-white underline underline-offset-4">
                Verified provider on Storage Network{s.cities[0] ? ` ${s.cities[0].city}` : ""}
              </a>
            </p>
          )}
          <p className="max-w-sm">
            {network ? (
              <>
                {b.name} is a locally run part of{" "}
                <a href="https://storage-network.app" className="underline underline-offset-4">
                  Storage Network
                </a>
                .
              </>
            ) : (
              <>
                Bookings powered by{" "}
                <a href="https://storage-network.app/rentals" className="underline underline-offset-4">
                  Storage Network
                </a>
                .
              </>
            )}
          </p>
        </div>
      </footer>
    </div>
  );
}
