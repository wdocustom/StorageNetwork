// Shared pieces of the admin area. No client code, so any page can use them.

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import PageHeader from "@/components/dashboard/PageHeader";

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400";
export const smallBtn = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-800 px-4 text-sm font-bold text-white hover:bg-slate-700 disabled:opacity-50 ${focus}`;
export const smallPrimary = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-yellow-400 px-4 text-sm font-extrabold text-slate-950 hover:bg-yellow-300 disabled:opacity-50 ${focus}`;

/** Every admin page: header with a way back, one column */
export function AdminPage({ title, subtitle, back = "/dashboard/admin", actions, wide, children }: { title: string; subtitle?: string; back?: string; actions?: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <PageHeader title={title} subtitle={subtitle} back={back} actions={actions} />
      <main className={`mx-auto space-y-3 p-4 pb-10 ${wide ? "max-w-4xl" : "max-w-2xl"}`}>{children}</main>
    </div>
  );
}

/** What a page is for, when its title isn't enough */
export function Intro({ children }: { children: React.ReactNode }) {
  return <p className="px-1 text-slate-300">{children}</p>;
}

export function Panel({ title, children, id }: { title?: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="scroll-mt-20 overflow-hidden rounded-2xl bg-slate-900">
      {title && <h2 className="px-4 pb-1 pt-3.5 text-lg font-extrabold text-white">{title}</h2>}
      {children}
    </section>
  );
}

const TONE = {
  good: "text-emerald-400",
  warn: "text-yellow-400",
  bad: "text-red-300",
  quiet: "text-slate-400",
};
export type Tone = keyof typeof TONE;
export const toneText = (t: Tone) => TONE[t];

/** One line that opens something: what it is, a detail under it, a value beside it */
export function NavRow({ href, title, detail, value, tone = "quiet" }: { href: string; title: string; detail?: string | null; value?: React.ReactNode; tone?: Tone }) {
  const cls = `flex min-h-14 w-full items-center gap-3 px-4 py-2.5 hover:bg-slate-800/60 active:bg-slate-800 ${focus}`;
  const inside = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block font-bold text-white">{title}</span>
        {detail && <span className="block text-sm text-slate-400">{detail}</span>}
      </span>
      {value !== undefined && value !== null && <span className={`max-w-[45%] shrink-0 text-right text-sm font-semibold tabular-nums ${TONE[tone]}`}>{value}</span>}
      <ChevronRight className="-mr-1 h-4 w-4 shrink-0 text-slate-600" aria-hidden />
    </>
  );
  return href.startsWith("/") ? (
    <Link href={href} className={cls}>
      {inside}
    </Link>
  ) : (
    <a href={href} className={cls} {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      {inside}
    </a>
  );
}

export function Rows({ children }: { children: React.ReactNode }) {
  return <div className="divide-y divide-slate-800">{children}</div>;
}

/** Facts about one thing. Empty ones are left out. */
export function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="divide-y divide-slate-800 px-4">
      {rows
        .filter(([, v]) => v !== null && v !== undefined && v !== "")
        .map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="shrink-0 text-slate-400">{k}</dt>
            <dd className="min-w-0 break-words text-right font-medium text-white">{v}</dd>
          </div>
        ))}
    </dl>
  );
}

export const adminDay = (iso: string | null | undefined, year = false) =>
  iso ? new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}), timeZone: iso.length === 10 ? "UTC" : "America/Chicago" }) : null;

/** "today", "3 days ago", "Mar 4" */
export function ago(iso: string | null | undefined): string {
  if (!iso) return "never";
  const d = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : d < 30 ? `${d} days ago` : (adminDay(iso, d > 300) as string);
}
