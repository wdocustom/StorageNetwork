import type { Storefront } from "@/app/actions/tote-business";
import { NETWORK_BRAND, brandInk, titleCase } from "@/lib/tote-business";
import StorefrontBooking from "./StorefrontBooking";

/** The storefront itself, from its data (the page fetches; this renders). */
export default function StorefrontView({ storefront: s }: { storefront: Storefront }) {
  const { business: b, packages } = s;
  const where = [b.city, b.state].filter(Boolean).join(", ");
  // City sites wear Storage Network's own brand; own-brand sites wear theirs.
  const city = b.plan === "network";
  const color = city ? NETWORK_BRAND.color : b.brand_color;
  const cityName = b.city ? titleCase(b.city) : "";

  return (
    <div className="min-h-screen bg-stone-50 text-slate-900" style={{ ["--brand" as string]: color, ["--brand-ink" as string]: brandInk(color) }}>
      {s.preview && (
        <div className="bg-slate-900 px-4 py-2 text-center text-sm text-white">
          Preview: only you can see this page until you go live in your dashboard.
        </div>
      )}
      {city ? (
        <header style={{ background: NETWORK_BRAND.navy }}>
          <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand-wordmark.png" alt="Storage Network" className="h-10 w-auto" />
            <span className="rounded-full px-3 py-1 text-sm font-extrabold" style={{ background: NETWORK_BRAND.color, color: NETWORK_BRAND.navy }}>
              {cityName}
            </span>
            {b.contact_phone && (
              <a href={`tel:${b.contact_phone.replace(/[^\d+]/g, "")}`} className="ml-auto hidden text-sm font-semibold text-white sm:block">
                {b.contact_phone}
              </a>
            )}
          </div>
        </header>
      ) : (
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-4">
          {b.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={b.logo_url} alt="" className="h-10 w-10 rounded-lg object-contain" />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-lg text-lg font-black" style={{ background: "var(--brand)", color: "var(--brand-ink)" }}>
              {b.name.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-extrabold">{b.name}</p>
            {where && <p className="text-sm text-stone-500">{where}</p>}
          </div>
          {b.website_url && (
            <a href={b.website_url} rel="noopener" className="text-sm font-semibold text-slate-700 underline">
              Our website
            </a>
          )}
          {b.contact_phone && (
            <a href={`tel:${b.contact_phone.replace(/[^\d+]/g, "")}`} className="hidden text-sm font-semibold text-slate-700 sm:block">
              {b.contact_phone}
            </a>
          )}
        </div>
      </header>
      )}

      <main className="mx-auto max-w-4xl px-4 pb-16 pt-8">
        <h1 className="text-3xl font-black leading-tight sm:text-4xl">
          {city && cityName ? `Moving totes, delivered across ${cityName}.` : "Moving totes, delivered."}
        </h1>
        <p className="mt-2 max-w-2xl text-lg text-stone-600">
          {b.tagline ?? "Sturdy, stackable totes dropped at your door and picked up when you're done. No boxes, no tape."}
        </p>
        <ol className="mt-5 grid gap-2 text-sm text-stone-700 sm:grid-cols-3">
          {["Pick a package and dates", "We drop off your totes", "We pick them up, empty"].map((t, i) => (
            <li key={t} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5 shadow-sm ring-1 ring-stone-200">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold" style={{ background: "var(--brand)", color: "var(--brand-ink)" }}>
                {i + 1}
              </span>
              {t}
            </li>
          ))}
        </ol>

        {packages.length === 0 ? (
          <p className="mt-10 rounded-2xl bg-white p-6 text-stone-600 ring-1 ring-stone-200">No packages are available right now. Please check back soon.</p>
        ) : (
          <StorefrontBooking slug={b.slug} packages={packages} minNoticeDays={b.min_notice_days} servesZips={b.servesZips} businessName={b.name} paysOnline={b.paysOnline} />
        )}
      </main>

      <footer className="border-t border-stone-200 bg-white py-5 text-center text-xs text-stone-500">
        {b.contact_email && (
          <p className="mb-1">
            Questions? <a href={`mailto:${b.contact_email}`} className="font-semibold text-slate-700 underline">{b.contact_email}</a>
          </p>
        )}
        {city ? (
          <p>
            {b.name} is a locally run part of the{" "}
            <a href="https://storage-network.app" className="underline">
              Storage Network
            </a>
            .
          </p>
        ) : (
          <p>
            Booking by{" "}
            <a href="https://storage-network.app/rentals" className="underline">
              Storage Network
            </a>
          </p>
        )}
      </footer>
    </div>
  );
}
