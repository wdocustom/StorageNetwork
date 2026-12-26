// ═══════════════════════════════════════════════════════════════════════════
// Admin → Tote rental businesses: who needs a hand going live, then who's
// running. Each one opens its own page.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

import { requireAdminPage } from "@/lib/server/admin-gate";
import { getAdminToteBusinesses, type AdminToteBusiness } from "@/app/actions/admin-tote-businesses";
import { isDemoSlug } from "@/lib/tote-business";
import { billWords } from "@/lib/plan-bill";
import { SERVER_FUNNEL_EVENTS } from "@/lib/rentals-funnel";
import { funnelSteps } from "@/lib/server/rentals-funnel";
import { AdminPage, NavRow, Panel, Rows, ago, type Tone } from "@/components/admin/ui";
import OpenFromHash from "./OpenFromHash";

const SERVER_STEPS = new Set<string>(SERVER_FUNNEL_EVENTS);
const TONE: Record<ReturnType<typeof billWords>["tone"], Tone> = { good: "good", promo: "warn", bad: "bad", quiet: "quiet" };

const place = (b: AdminToteBusiness) => [b.city, b.state].filter(Boolean).join(" ");

function Business({ b }: { b: AdminToteBusiness }) {
  const w = billWords(b.bill);
  const left = b.setup.filter((s) => !s.done && s.label !== "Live").map((s) => s.label.replace(/^[A-Z](?!tripe)/, (c) => c.toLowerCase()).replace("Stripe connected", "Stripe"));
  const detail =
    b.status === "live"
      ? [place(b), b.bookings.last30 ? `${b.bookings.last30} ${b.bookings.last30 === 1 ? "booking" : "bookings"} in 30 days` : "no bookings in 30 days", left.length ? `still needs ${left.join(", ")}` : null]
      : [place(b), left.length ? `needs ${left.join(", ")}` : "ready to go live", `last active ${ago(b.lastActivityAt)}`];
  return <NavRow href={`/dashboard/admin/tote-businesses/${b.id}`} title={b.name} detail={detail.filter(Boolean).join(", ")} value={w.badge} tone={TONE[w.tone]} />;
}

export default async function ToteBusinessesAdminPage() {
  await requireAdminPage("/dashboard/admin/tote-businesses");
  const [res, funnel] = await Promise.all([getAdminToteBusinesses(), funnelSteps(30).catch(() => [])]);
  const list = res.ok ? res.businesses.filter((b) => !isDemoSlug(b.slug)) : [];
  const late = list.filter((b) => b.bill.kind === "past_due");
  const setup = list.filter((b) => b.status !== "live" && b.bill.kind !== "past_due");
  const live = list.filter((b) => b.status === "live" && b.bill.kind !== "past_due");
  const groups: [string, AdminToteBusiness[]][] = [
    ["Missed a payment", late],
    ["Setting up", setup],
    ["Live", live],
  ];

  return (
    <AdminPage title="Tote rental businesses" subtitle={list.length ? `${live.length} live, ${setup.length} setting up` : undefined}>
      <OpenFromHash />
      {!res.ok ? (
        <p className="rounded-2xl bg-red-500/15 p-4 text-red-300">The businesses didn&apos;t load. Refresh to try again.</p>
      ) : list.length === 0 ? (
        <Panel title="None yet">
          <p className="px-4 pb-3 text-slate-400">They show up here the moment they sign up.</p>
          <Rows>
            <NavRow href="/dashboard/admin/lead-packs" title="See outreach" />
          </Rows>
        </Panel>
      ) : (
        groups
          .filter(([, rows]) => rows.length)
          .map(([title, rows]) => (
            <Panel key={title} title={title}>
              <Rows>
                {rows.map((b) => (
                  <Business key={b.id} b={b} />
                ))}
              </Rows>
            </Panel>
          ))
      )}

      {funnel.length > 0 && (
        <Panel title="Signups, last 30 days">
          <table className="mb-2 w-full text-left">
            <thead className="text-sm text-slate-400">
              <tr>
                <th className="px-4 py-1 font-medium">Step</th>
                <th className="px-2 py-1 text-right font-medium">People</th>
                <th className="py-1 pl-2 pr-4 text-right font-medium">From lead packs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {funnel.map((f) => (
                <tr key={f.event}>
                  <td className="px-4 py-2">{f.label}</td>
                  <td className="px-2 py-2 text-right font-bold tabular-nums">{f.total}</td>
                  <td className="py-2 pl-2 pr-4 text-right tabular-nums text-slate-400">{f.event === "business_created" || !SERVER_STEPS.has(f.event) ? f.fromLeads : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
      <Panel>
        <Rows>
          <NavRow href="/dashboard/platform-analytics?tab=totes" title="Activity feed" detail="Signups, bookings and messages as they happen" />
        </Rows>
      </Panel>
    </AdminPage>
  );
}
