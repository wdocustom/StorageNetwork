import Link from "next/link";
import { formatCents } from "@/lib/tote-business";
import { CONTACT_KIND_LABEL, SOURCE_LABEL, type StoryView, type WeekPoint } from "@/lib/success-stories";

const fmtDate = (d: string, opts: Intl.DateTimeFormatOptions = { month: "long", year: "numeric" }) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
export const monthYear = (d: string) => fmtDate(d);
export const shortDate = (d: string) => fmtDate(d, { month: "short", day: "numeric" });
const num = (n: number) => n.toLocaleString("en-US");

/** Before and now, side by side. Rows without a "now" value are left out. */
export function NumbersTable({ view }: { view: StoryView }) {
  const rows: Array<{ label: string; before: string; now: string }> = [];
  if (view.before.social?.followers !== undefined || view.now.social?.followers !== undefined)
    rows.push({ label: "Social followers", before: view.before.social?.followers !== undefined ? num(view.before.social.followers) : "", now: view.now.social?.followers !== undefined ? num(view.now.social.followers) : "" });
  if (view.before.social?.posts !== undefined || view.now.social?.posts !== undefined)
    rows.push({ label: "Social posts", before: view.before.social?.posts !== undefined ? num(view.before.social.posts) : "", now: view.now.social?.posts !== undefined ? num(view.now.social.posts) : "" });
  rows.push({ label: "Bookings", before: num(view.before.bookings), now: num(view.now.bookings) });
  rows.push({ label: "Booked revenue", before: formatCents(view.before.bookedCents), now: formatCents(view.now.bookedCents) });
  if (view.now.visitors > 0) rows.push({ label: "Booking site visitors", before: "", now: num(view.now.visitors) });
  if (view.now.reviews > 0) rows.push({ label: "Reviews", before: "", now: `${num(view.now.reviews)}${view.now.avgRating ? `, ${view.now.avgRating} stars on average` : ""}` });

  return (
    <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-[#DCE3EC]">
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-[#DCE3EC] text-[14px] text-[#3F5068]">
            <th scope="col" className="px-4 py-3 font-semibold sm:px-5">
              <span className="sr-only">Measure</span>
            </th>
            <th scope="col" className="px-4 py-3 font-semibold sm:px-5">
              When they started
              <span className="block text-[13px] font-normal">{monthYear(view.startedOn)}</span>
            </th>
            <th scope="col" className="px-4 py-3 font-semibold sm:px-5">
              Now
              <span className="block text-[13px] font-normal">{view.weeksIn === 1 ? "1 week in" : `${view.weeksIn} weeks in`}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-b border-[#EEF2F6] last:border-0">
              <th scope="row" className="px-4 py-3 text-[15px] font-semibold sm:px-5">
                {r.label}
              </th>
              <td className="px-4 py-3 text-[17px] tabular-nums text-[#3F5068] sm:px-5">{r.before || <span className="text-[#8A9AB0]">Not tracked</span>}</td>
              <td className="px-4 py-3 text-[20px] font-extrabold tabular-nums sm:px-5">{r.now}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Bookings per week: one series, so no legend. Hover or focus a bar for the week. */
export function WeeklyChart({ weeks }: { weeks: WeekPoint[] }) {
  const max = Math.max(1, ...weeks.map((w) => w.bookings));
  return (
    <figure>
      <div className="rounded-2xl bg-white p-4 ring-1 ring-[#DCE3EC] sm:p-5">
        <div className="relative flex h-44 items-end gap-[2px] border-b border-[#C3CEDD]" role="img" aria-label={`Bookings per week, ${weeks.length} weeks. Table below.`}>
          <span className="pointer-events-none absolute -top-1 left-0 text-[12px] text-[#5A6B82]">{max}</span>
          {weeks.map((w) => (
            <div key={w.start} tabIndex={0} className="group relative flex h-full flex-1 items-end outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]">
              <div className="w-full rounded-t-[4px] bg-[#2563EB] transition-opacity group-hover:opacity-80" style={{ height: `${(w.bookings / max) * 100}%`, minHeight: w.bookings ? 4 : 0 }} />
              <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-[#0E1A2B] px-3 py-2 text-[13px] text-white shadow-lg group-hover:block group-focus-visible:block">
                <span className="block font-semibold">Week of {shortDate(w.start)}</span>
                {w.bookings} booking{w.bookings !== 1 ? "s" : ""}, {formatCents(w.bookedCents)}
                <span className="block text-[#C3CEDD]">{w.visitors} site visitor{w.visitors !== 1 ? "s" : ""}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-2 flex justify-between text-[12px] text-[#5A6B82]">
          <span>{shortDate(weeks[0].start)}</span>
          <span>{shortDate(weeks[weeks.length - 1].start)}</span>
        </div>
      </div>
      <figcaption className="mt-2 text-[14px] text-[#3F5068]">Confirmed bookings per week.</figcaption>
      <details className="mt-2 text-[14px]">
        <summary className="cursor-pointer font-semibold text-[#3F5068] hover:text-[#0E1A2B]">Show as a table</summary>
        <table className="mt-2 w-full rounded-xl bg-white text-left ring-1 ring-[#DCE3EC]">
          <thead>
            <tr className="text-[#3F5068]">
              <th className="px-3 py-2 font-semibold">Week of</th>
              <th className="px-3 py-2 font-semibold">Bookings</th>
              <th className="px-3 py-2 font-semibold">Booked</th>
              <th className="px-3 py-2 font-semibold">Visitors</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.start} className="border-t border-[#EEF2F6] tabular-nums">
                <td className="px-3 py-1.5">{shortDate(w.start)}</td>
                <td className="px-3 py-1.5">{w.bookings}</td>
                <td className="px-3 py-1.5">{formatCents(w.bookedCents)}</td>
                <td className="px-3 py-1.5">{w.visitors}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** Who they reached out to, as counts by kind: never names */
export function Outreach({ view }: { view: StoryView }) {
  const kinds = Object.entries(view.outreach.contacts)
    .filter(([k, c]) => k !== "customer" && c.total > 0)
    .sort((a, b) => b[1].total - a[1].total);
  const o = view.outreach;
  const items: string[] = [];
  for (const [k, c] of kinds) {
    const label = (CONTACT_KIND_LABEL[k] ?? "Other local businesses").toLowerCase();
    items.push(`${num(c.reached || c.total)} ${label} ${c.reached ? "contacted" : "listed"}${c.partners ? `, ${num(c.partners)} now partners` : ""}`);
  }
  if (o.maxAgentsFound) items.push(`${num(o.maxAgentsFound)} realtors with new listings found by MAX with Marketing, ${num(o.maxAgentsContacted)} contacted`);
  if (o.maxPostsFound) items.push(`${num(o.maxPostsFound)} people asking about moving found online, ${num(o.maxPostsAnswered)} answered`);
  if (!items.length && !view.bookingSources.length && !view.visitSources.length) return null;

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {items.length > 0 && (
        <div className="rounded-2xl bg-white p-5 ring-1 ring-[#DCE3EC] sm:col-span-2">
          <h3 className="text-[18px] font-extrabold">Who they reached out to</h3>
          <ul className="mt-3 space-y-2 text-[16px]">
            {items.map((t) => (
              <li key={t} className="flex gap-2">
                <span aria-hidden className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#FFC42E]" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      )}
      <SourceList title="Where bookings came from" rows={view.bookingSources} />
      <SourceList title="Where site visitors came from" rows={view.visitSources} />
    </div>
  );
}

function SourceList({ title, rows }: { title: string; rows: Array<{ source: string; count: number }> }) {
  if (!rows.length) return null;
  const total = rows.reduce((s, r) => s + r.count, 0);
  return (
    <div className="rounded-2xl bg-white p-5 ring-1 ring-[#DCE3EC]">
      <h3 className="text-[18px] font-extrabold">{title}</h3>
      <ul className="mt-3 space-y-2.5">
        {rows.slice(0, 6).map((r) => (
          <li key={r.source}>
            <div className="flex justify-between text-[15px]">
              <span>{SOURCE_LABEL[r.source] ?? r.source}</span>
              <span className="tabular-nums font-semibold">{num(r.count)}</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-[#EEF2F6]">
              <div className="h-2 rounded-full bg-[#2563EB]" style={{ width: `${Math.max(4, (r.count / total) * 100)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function StartCta() {
  return (
    <section className="rounded-3xl bg-[#0E1A2B] p-6 text-white sm:p-8">
      <h2 className="text-[26px] font-extrabold leading-tight">Start a tote rental business of your own</h2>
      <p className="mt-2 max-w-xl text-[17px] text-[#C3CEDD]">
        Your own booking site, payments, scheduling and outreach tools, set up for you. You deliver the totes.
      </p>
      <Link href="/rentals" className="mt-5 inline-flex rounded-xl bg-[#FFC42E] px-5 py-3 text-[16px] font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C]">
        See how it works
      </Link>
    </section>
  );
}
