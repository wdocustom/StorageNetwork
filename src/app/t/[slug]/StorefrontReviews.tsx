import type { StorefrontReview } from "@/app/actions/tote-business";
import { StarRow } from "@/components/totes/Stars";
import { isPraiseTag, tagLabel } from "@/lib/tote-reviews";
import { TagPills } from "./ReviewForm";

// Customer reviews on a booking site, the way people are used to reading
// them: an average up top, then each review with its stars and when.

const AVATAR = ["#1F6FEB", "#0F8A5F", "#C2410C", "#7C3AED", "#B91C1C", "#0E7490", "#A16207"];

function ago(iso: string, now = Date.now()): string {
  const days = Math.floor((now - new Date(iso).getTime()) / 86_400_000);
  if (days < 1) return "today";
  if (days < 2) return "yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 14) return "a week ago";
  if (days < 31) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 60) return "a month ago";
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  return days < 730 ? "a year ago" : `${Math.floor(days / 365)} years ago`;
}

export default function StorefrontReviews({ reviews, businessName }: { reviews: StorefrontReview[]; businessName: string }) {
  if (reviews.length === 0) return null;
  const avg = reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;
  // What customers praise most, store-review style: "On time (12)"
  const counts = new Map<string, number>();
  for (const r of reviews) for (const t of r.tags) if (isPraiseTag(t)) counts.set(t, (counts.get(t) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  return (
    <section className="mx-auto max-w-6xl px-4 pb-10" aria-labelledby="reviews">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <h2 id="reviews" className="text-[28px] leading-tight font-[number:var(--display-w)] [font-family:var(--display)] sm:text-[36px]">
          What customers say
        </h2>
        <p className="flex items-center gap-2 pb-1.5">
          <span className="text-2xl font-extrabold tabular-nums">{avg.toFixed(1)}</span>
          <StarRow rating={avg} size={20} label={`Rated ${avg.toFixed(1)} out of 5 by ${reviews.length} customers of ${businessName}`} />
          <span className="text-[#56657B]">
            {reviews.length} review{reviews.length === 1 ? "" : "s"}
          </span>
        </p>
      </div>
      {top.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label="What customers mention most">
          {top.map(([t, n]) => (
            <li key={t} className="rounded-full bg-white px-3.5 py-1.5 font-semibold ring-1 ring-[var(--line)]">
              {tagLabel(t)} <span className="font-normal text-[#56657B]">{n}</span>
            </li>
          ))}
        </ul>
      )}
      <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {reviews.map((r, i) => (
          <li key={i} className="rounded-[var(--r)] bg-white p-5 ring-1 ring-[var(--line)]">
            <div className="flex items-center gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg font-bold text-white"
                style={{ background: AVATAR[(r.name.charCodeAt(0) + r.name.length) % AVATAR.length] }}
                aria-hidden
              >
                {r.name.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="truncate font-bold">{r.name}</p>
                <p className="flex items-center gap-2 text-sm text-[#56657B]">
                  <StarRow rating={r.rating} size={14} />
                  <span>{ago(r.date)}</span>
                </p>
              </div>
            </div>
            <TagPills tags={r.tags} className="mt-3" />
            {r.body && <p className="mt-3 whitespace-pre-line leading-relaxed text-[#2A3A52]">{r.body}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
