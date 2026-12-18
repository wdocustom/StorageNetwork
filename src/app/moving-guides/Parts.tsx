import Link from "next/link";
import { StarRow } from "@/components/totes/Stars";
import { brandInk, formatCents } from "@/lib/tote-business";
import { bookingLink } from "@/lib/moving-guides";
import type { AreaReview, CityRentalBusiness } from "@/lib/server/tote-rental-cities";

// Server-rendered live blocks for the moving guides: always current
// prices, businesses and reviews, whatever day the article was written.

const span = (days: number) => (days % 7 === 0 ? `${days / 7} wk${days === 7 ? "" : "s"}` : `${days} days`);

export function SiteHeader({ crumbs }: { crumbs: { href: string; label: string }[] }) {
  return (
    <nav className="flex flex-wrap items-center justify-between gap-3">
      <Link href="/" aria-label="Storage Network home">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand-wordmark.png" alt="Storage Network" className="h-11 w-auto" />
      </Link>
      <ol className="flex flex-wrap items-center gap-1 text-sm text-[#C3CEDD]">
        {crumbs.map((c, i) => (
          <li key={c.href} className="flex items-center gap-1">
            {i > 0 && <span aria-hidden>›</span>}
            <Link href={c.href} className="hover:text-white hover:underline">
              {c.label}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function OperatorCards({ businesses, city, guideSlug }: { businesses: CityRentalBusiness[]; city: string; guideSlug: string }) {
  return (
    <ul className="space-y-4">
      {businesses.map((b, i) => {
        const book = bookingLink(b.url, guideSlug, "moving-guides");
        return (
          <li key={b.slug} className={`rounded-2xl bg-white p-4 sm:p-5 ${i === 0 ? "ring-2 ring-[#FFC42E]" : "ring-1 ring-[#DCE3EC]"}`}>
            <div className="flex items-center gap-4">
              {b.plan === "network" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src="/Header_avatar_logo.png" alt="" className="h-12 w-12 shrink-0 rounded-full" />
              ) : b.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={b.logoUrl} alt="" className="h-12 w-12 shrink-0 rounded-xl object-contain" />
              ) : (
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-xl font-black" style={{ background: b.color, color: brandInk(b.color) }}>
                  {b.name.charAt(0)}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <Link href={b.profileUrl} className="block text-lg font-extrabold hover:underline">
                  {b.name}
                </Link>
                <span className="block text-[15px] text-[#3F5068]">
                  {b.local ? `Based in ${city}` : b.homeCity ? `From ${b.homeCity}, delivering to ${city}` : `Delivering across ${city}`}
                  {b.rating && (
                    <span className="ml-2 inline-flex items-center gap-1 align-middle">
                      <StarRow rating={b.rating.value} /> <span className="font-bold text-[#0E1A2B]">{b.rating.value.toFixed(1)}</span>({b.rating.count})
                    </span>
                  )}
                </span>
              </span>
              <a href={book} className="shrink-0 rounded-lg bg-[#FFC42E] px-4 py-2 font-extrabold hover:bg-[#FFD35C]">
                Book
              </a>
            </div>
            {b.packages.length > 0 && (
              <table className="mt-3 w-full text-left text-[15px]">
                <caption className="sr-only">{b.name} prices</caption>
                <tbody>
                  {b.packages.map((p) => (
                    <tr key={p.name} className="border-t border-[#EEF1F5]">
                      <th scope="row" className="py-1.5 pr-3 font-bold">
                        {p.name} <span className="font-normal text-[#56657B]">· {p.toteCount} totes</span>
                      </th>
                      <td className="py-1.5 text-right">{p.tiers.map((t) => `${formatCents(t.price_cents)} / ${span(t.duration_days)}`).join(" · ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {(b.timeWindows.length > 0 || b.minNoticeDays > 0) && (
              <p className="mt-2 text-sm text-[#3F5068]">
                {b.timeWindows.length > 0 && <>Delivery windows: {b.timeWindows.join(", ")}. </>}
                {b.minNoticeDays > 0 && <>Book {b.minNoticeDays} {b.minNoticeDays === 1 ? "day" : "days"} ahead.</>}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function ReviewList({ reviews }: { reviews: AreaReview[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {reviews.map((r, i) => (
        <li key={i} className="rounded-2xl bg-white p-4 ring-1 ring-[#DCE3EC]">
          <StarRow rating={r.rating} />
          {r.body && <p className="mt-2">&ldquo;{r.body}&rdquo;</p>}
          <p className="mt-2 text-sm text-[#56657B]">
            {r.name} · {r.business}
          </p>
        </li>
      ))}
    </ul>
  );
}
