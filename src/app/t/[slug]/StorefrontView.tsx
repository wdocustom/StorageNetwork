import { Facebook, Instagram, Phone, Star } from "lucide-react";
import type { Storefront } from "@/app/actions/tote-business";
import { legible } from "@/app/fonts/legible";
import { NETWORK_BRAND, brandInk, isDemoSlug, titleCase } from "@/lib/tote-business";
import { ToteStacks } from "@/components/totes/ToteArt";
import StorefrontBooking from "./StorefrontBooking";
import StorefrontReviews from "./StorefrontReviews";
import StorefrontHelp from "./StorefrontHelp";
import StorefrontMerch from "./StorefrontMerch";
import VisitBeacon from "./VisitBeacon";

// The storefront a rental business's customers see. Quiet everywhere but
// the totes: charcoal bodies with lids in the business's own color.

function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

export default function StorefrontView({ storefront: s }: { storefront: Storefront }) {
  const { business: b, packages } = s;
  // City sites wear Storage Network's brand; own-brand sites wear theirs.
  const network = b.plan === "network";
  const color = network ? NETWORK_BRAND.color : b.brand_color;
  const cityName = b.city ? titleCase(b.city) : "";
  const where = [cityName, b.state].filter(Boolean).join(", ");

  return (
    <div
      className={`${legible.className} min-h-screen bg-[#F2F4F7] text-[#0E1A2B]`}
      style={{ ["--brand" as string]: color, ["--brand-ink" as string]: brandInk(color) }}
    >
      {!s.preview && <VisitBeacon slug={b.slug} />}
      {s.preview && (
        <div className="bg-[#0E1A2B] px-4 py-2 text-center text-sm text-white">
          {s.previewOnly
            ? "Preview: only people with this link can see this page. Booking opens when the site goes live."
            : "Preview: only people with your preview link can see this page until you go live. You're signed in, so you can place a test booking."}
        </div>
      )}

      <header className={network ? "bg-[#0E1A2B] text-white" : "border-b border-[#DCE2EA] bg-white"}>
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:py-4">
          {network ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-wordmark.png" alt="Storage Network" className="h-10 w-auto" />
              {cityName && (
                <span className="rounded-full px-3 py-1 text-sm font-extrabold" style={{ background: NETWORK_BRAND.color, color: NETWORK_BRAND.navy }}>
                  {cityName}
                </span>
              )}
            </>
          ) : (
            <>
              {b.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={b.logo_url} alt="" className="h-11 w-11 shrink-0 rounded-xl object-contain" />
              ) : (
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl font-black" style={{ background: "var(--brand)", color: "var(--brand-ink)" }}>
                  {b.name.charAt(0).toUpperCase()}
                </span>
              )}
              <span className="min-w-0">
                <span className="block truncate text-lg font-extrabold leading-tight">{b.name}</span>
                {where && <span className="block text-sm text-[#56657B]">{where}</span>}
              </span>
            </>
          )}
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
              <a
                href={telHref(b.contact_phone)}
                className={`flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold ${network ? "bg-white/10 hover:bg-white/15" : "bg-[#F2F4F7] hover:bg-[#E6EAF0]"}`}
              >
                <Phone className="h-4 w-4" aria-hidden />
                <span className="hidden sm:inline">{b.contact_phone}</span>
                <span className="sm:hidden">Call</span>
              </a>
            )}
          </span>
        </div>
      </header>

      <section className="bg-white">
        <div className="mx-auto grid max-w-6xl items-end gap-6 px-4 pb-8 pt-8 sm:pt-12 lg:grid-cols-[1fr_340px] lg:pb-12">
          <div>
            <h1 className="max-w-2xl text-[40px] font-extrabold leading-[1.04] tracking-tight sm:text-[56px]">
              Moving totes, delivered{cityName ? ` across ${cityName}` : ""}.
            </h1>
            <p className="mt-3 max-w-xl text-lg leading-relaxed text-[#3F5068] sm:text-xl">
              {b.tagline ?? "Sturdy, stackable totes dropped at your door and picked up when you're done. No boxes, no tape."}
            </p>
            <ol className="mt-7 flex max-w-xl items-start text-[15px] font-semibold leading-tight" aria-label="How it works">
              {["We drop them off", "You pack and move", "We pick them up"].map((step, i) => (
                <li key={step} className="flex flex-1 items-start gap-2">
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-extrabold"
                    style={{ background: "var(--brand)", color: "var(--brand-ink)" }}
                    aria-hidden
                  >
                    {i + 1}
                  </span>
                  <span className="pt-1 pr-2">{step}</span>
                </li>
              ))}
            </ol>
          </div>
          <ToteStacks lid={color} className="mx-auto hidden w-[300px] lg:block" />
        </div>
      </section>

      <main className="mx-auto max-w-6xl px-4 pb-32 pt-8 lg:pb-16">
        {packages.length === 0 ? (
          <p className="rounded-2xl bg-white p-6 text-[#3F5068] ring-1 ring-[#DCE2EA]">No packages are available right now. Please check back soon.</p>
        ) : (
          <StorefrontBooking
            slug={b.slug}
            packages={packages}
            minNoticeDays={b.min_notice_days}
            servesZips={b.servesZips}
            businessName={b.name}
            paysOnline={b.paysOnline}
            lid={color}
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

      <footer className="border-t border-[#DCE2EA] bg-white pb-28 pt-8 lg:pb-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-start justify-between gap-6 px-4 text-sm text-[#56657B]">
          {(b.contact_phone || b.contact_email) && (
            <div>
              <p className="font-bold text-[#0E1A2B]">Questions before you book?</p>
              <p className="mt-1 space-x-4">
                {b.contact_phone && (
                  <a href={telHref(b.contact_phone)} className="font-semibold text-[#0E1A2B] underline underline-offset-4">
                    {b.contact_phone}
                  </a>
                )}
                {b.contact_email && (
                  <a href={`mailto:${b.contact_email}`} className="font-semibold text-[#0E1A2B] underline underline-offset-4">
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
                  <a href={s.links.google} target="_blank" rel="noopener" className="flex min-h-11 items-center gap-2 rounded-xl bg-[#F2F4F7] px-3.5 font-bold text-[#0E1A2B] hover:bg-[#E6EAF0]">
                    <Star className="h-4 w-4" aria-hidden /> Our Google reviews
                  </a>
                </li>
              )}
              {s.links.instagram && (
                <li>
                  <a href={s.links.instagram} target="_blank" rel="noopener" className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F2F4F7] text-[#0E1A2B] hover:bg-[#E6EAF0]" aria-label="Instagram">
                    <Instagram className="h-5 w-5" aria-hidden />
                  </a>
                </li>
              )}
              {s.links.facebook && (
                <li>
                  <a href={s.links.facebook} target="_blank" rel="noopener" className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F2F4F7] text-[#0E1A2B] hover:bg-[#E6EAF0]" aria-label="Facebook">
                    <Facebook className="h-5 w-5" aria-hidden />
                  </a>
                </li>
              )}
            </ul>
          )}
          {s.cities.length > 0 && (
            <nav className="w-full" aria-label="Where we deliver">
              <p className="font-bold text-[#0E1A2B]">Where we deliver</p>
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
              <a href={`https://storage-network.app/providers/${b.slug}`} className="font-bold text-[#0E1A2B] underline underline-offset-4">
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
