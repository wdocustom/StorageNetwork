export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { Check, ExternalLink, Mail, Phone } from "lucide-react";
import { requireAdminPage } from "@/lib/server/admin-gate";
import { getAdminToteBusinesses, type StripeState } from "@/app/actions/admin-tote-businesses";
import { storefrontUrl } from "@/lib/tote-business";
import { money } from "@/lib/admin-needs";
import PlanBillView from "@/components/rentals/PlanBillView";
import { AdminPage, Facts, NavRow, Panel, Rows, adminDay, ago, smallBtn, smallPrimary } from "@/components/admin/ui";
import FillBlanks from "../FillBlanks";
import HalfOff from "../HalfOff";
import OwnerLinkButton from "../OwnerLinkButton";

const STRIPE: Record<StripeState, string> = { ready: "Connected", incomplete: "Started, not finished", not_started: "Not connected", unknown: "Couldn't check just now" };
const callTime = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"} Central`;
};

export default async function ToteBusinessAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdminPage(`/dashboard/admin/tote-businesses/${id}`);
  const res = await getAdminToteBusinesses(id);
  if (!res.ok) throw new Error(res.error);
  const b = res.businesses[0];
  if (!b) notFound();
  const email = b.contactEmail ?? b.owner.email;
  const phone = b.contactPhone ?? b.owner.phone;
  const left = b.setup.filter((s) => !s.done).length;

  return (
    <AdminPage title={b.name} subtitle={[b.city, b.state].filter(Boolean).join(", ") || undefined} back="/dashboard/admin/tote-businesses">
      <Panel>
        <div className="p-4">
          <p className="text-lg font-extrabold">{b.status === "live" ? "Live and taking bookings" : left === 1 ? "Ready to go live" : "Not live yet"}</p>
          <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
            {b.setup.map((s) => (
              <li key={s.label} className={`flex items-center gap-2 ${s.done ? "text-slate-200" : "text-slate-400"}`}>
                {s.done ? <Check className="h-4 w-4 shrink-0 text-emerald-400" aria-label="Done" /> : <span className="h-4 w-4 shrink-0 rounded-full border-2 border-slate-600" role="img" aria-label="Not done" />}
                {s.label}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href={storefrontUrl(b.slug)} target="_blank" rel="noopener noreferrer" className={`${smallPrimary} flex-1`}>
              <ExternalLink className="h-4 w-4" aria-hidden /> Site
            </a>
            {email && (
              <a href={`mailto:${email}`} className={`${smallBtn} flex-1`}>
                <Mail className="h-4 w-4 text-yellow-400" aria-hidden /> Email
              </a>
            )}
            {phone && (
              <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className={`${smallBtn} flex-1`}>
                <Phone className="h-4 w-4 text-yellow-400" aria-hidden /> Call
              </a>
            )}
          </div>
        </div>
      </Panel>

      <Panel title="Plan and billing">
        <div className="px-4 pb-4">
          <PlanBillView bill={b.bill} />
          {b.halfOff && <HalfOff businessId={b.id} when={b.halfOff} saved={!!b.bill.offer?.includes("is saved")} nextAt={b.bill.upcoming[0]?.at ?? null} />}
        </div>
      </Panel>

      <Panel title="Help them set up">
        <div className="space-y-3 px-4 pb-4">
          {!b.owner.id && <OwnerLinkButton businessId={b.id} />}
          {b.filledIn && b.filledIn.length > 0 && <p className="text-slate-300">We filled in: {b.filledIn.join(", ")}</p>}
          <FillBlanks businessId={b.id} blanks={b.blanks} website={b.websiteUrl} />
        </div>
      </Panel>

      <Panel title="Activity">
        <Facts
          rows={[
            ["Bookings", b.bookings.total ? `${b.bookings.total}, ${b.bookings.last30} in the last 30 days` : "None yet"],
            ["Drop-offs coming up", b.bookings.upcoming || null],
            ["Paid online", b.bookings.paidCents ? money(b.bookings.paidCents) : null],
            ["Last booking", b.bookings.lastAt ? ago(b.bookings.lastAt) : null],
            ["Reviews", b.reviews.count ? `${b.reviews.count}, averaging ${b.reviews.avg}` : null],
            ["Messages", b.messages || null],
            ["Sales contacts", b.contacts || null],
            ["Packages", b.packages || null],
            ["Totes tracked", b.totes || null],
            ["Last active", ago(b.lastActivityAt)],
          ]}
        />
      </Panel>

      <Panel title="Owner and settings">
        <Facts
          rows={[
            ["Owner", b.owner.id ? b.owner.name : "No owner yet"],
            ["Account email", b.owner.email],
            ["Business email", b.contactEmail],
            ["Phone", phone],
            ["Legal name", b.legalName],
            ["Website", b.websiteUrl ? <a className="text-yellow-400 hover:underline" href={b.websiteUrl} target="_blank" rel="noopener noreferrer">{b.websiteUrl.replace(/^https?:\/\//, "")}</a> : null],
            ["Service area", b.homeZip ? b.serviceRadiusMiles ? `${b.serviceRadiusMiles} miles from ${b.homeZip}` : `From ${b.homeZip}, no distance set` : null],
            ["Stripe", STRIPE[b.stripe]],
            ["Card payments at booking", b.cardPaymentsOn ? "On" : "Off"],
            ["Realtor gift jobs", b.realtorGifts ? "Yes" : "No"],
            ["Signed up", adminDay(b.createdAt, true)],
            ["Launch call", b.launchCall ? `${adminDay(b.launchCall.date)}, ${callTime(b.launchCall.time)}` : null],
          ]}
        />
        {b.owner.id && (
          <Rows>
            <NavRow href={`/dashboard/admin/people/${b.owner.id}`} title="Owner's account" detail="Access, emails and locking" />
          </Rows>
        )}
      </Panel>
    </AdminPage>
  );
}
