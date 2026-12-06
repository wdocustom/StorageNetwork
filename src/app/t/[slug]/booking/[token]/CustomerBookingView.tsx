"use client";

import { useRef, useState } from "react";
import { CalendarPlus, Check, FileText, Loader2, Mail, MapPin, Phone } from "lucide-react";
import { requestTotePickup, type CustomerBooking } from "@/app/actions/tote-reviews";
import { canRequestPickup, canReview } from "@/lib/tote-reviews";
import { ToteGrid } from "@/components/totes/ToteArt";
import { NETWORK_BRAND, storefrontUrl } from "@/lib/tote-business";
import { bookingIcsPath, googleCalendarUrl, mapsUrl, moveEvents } from "@/lib/tote-booking-links";
import { StarRow } from "@/components/totes/Stars";
import ReviewForm, { TagPills } from "../../ReviewForm";
import MoveDetailsForm from "./MoveDetailsForm";
import { telHref } from "../../CustomerShell";

const day = (d: string | null) =>
  !d
    ? "To be added"
    : new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const short = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

const HEADLINE: Record<string, (first: string, biz: string) => [string, string]> = {
  requested: (f) => [`Thanks, ${f}. We got your request.`, "We'll confirm your dates by email soon."],
  confirmed: (f) => [`You're booked, ${f}.`, "Your totes are on the schedule."],
  delivered: (f) => [`Happy packing, ${f}.`, "Your totes are with you."],
  returned: (f, b) => [`All done, ${f}.`, `Thanks for moving with ${b}.`],
  cancelled: () => ["This rental was cancelled.", "Questions? Get in touch below."],
};

export default function CustomerBookingView({ data, token }: { data: CustomerBooking; token: string }) {
  const { business: biz, booking: b } = data;
  const [pickupAt, setPickupAt] = useState(b.pickup_requested_at);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const first = b.customer_name.split(" ")[0];
  const [title, sub] = (HEADLINE[b.status] ?? HEADLINE.confirmed)(first, biz.name);
  const lid = biz.plan === "network" ? NETWORK_BRAND.color : biz.brand_color;
  const live = { booking: { status: b.status, pickup_requested_at: pickupAt } };
  const readyCard = useRef<HTMLElement>(null);
  // Right after "ready for pickup", the review asks from inside the same card
  const reviewInReady = canRequestPickup(b.status) && !!pickupAt && !data.review;
  const [editing, setEditing] = useState(false);
  const cal = {
    businessName: biz.name,
    packageName: b.package_name,
    toteCount: b.tote_count,
    delivery_date: b.delivery_date,
    pickup_date: b.pickup_date,
    delivery_window: b.delivery_window,
    pickup_window: b.pickup_window,
    delivery_address: b.delivery_address ? [b.delivery_address, b.delivery_zip].filter(Boolean).join(", ") : null,
    pickup_address: b.pickup_address,
    pageUrl: `${storefrontUrl(biz.slug)}/booking/${token}`,
    token,
  };
  const events = b.status === "returned" ? [] : moveEvents(cal);

  // Booked, but no move details yet: that's the whole page.
  if (b.status === "requested" && !b.delivery_date) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-[34px] font-extrabold leading-tight tracking-tight sm:text-[42px]">One more step, {first}.</h1>
          <p className="mt-2 text-lg text-[#3F5068]">
            Tell {biz.name} when and where to bring your {b.tote_count} totes. They can&apos;t schedule your drop-off until you do.
          </p>
        </div>
        <MoveDetailsForm data={data} token={token} />
      </div>
    );
  }

  const askPickup = async () => {
    setBusy(true);
    setError("");
    const res = await requestTotePickup(biz.slug, token).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!res.ok) setError(res.error);
    else {
      setPickupAt(res.pickupRequestedAt);
      requestAnimationFrame(() => readyCard.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    }
  };

  // Where the rental is: drop-off, packing, pickup
  const stage = b.status === "returned" ? 3 : b.status === "delivered" || pickupAt ? (pickupAt ? 2 : 1) : 0;
  const steps: [string, string][] = [
    ["Drop-off", `${day(b.delivery_date)}${b.delivery_window ? `, ${b.delivery_window}` : ""}`],
    ["Packing", pickupAt ? `Ready since ${short(pickupAt)}` : `${b.duration_days} days with your totes`],
    ["Pickup", `${day(b.pickup_date)}${b.pickup_window ? `, ${b.pickup_window}` : ""}${b.pickup_address ? ` at ${b.pickup_address}` : ""}`],
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[34px] font-extrabold leading-tight tracking-tight sm:text-[42px]">{title}</h1>
        <p className="mt-2 text-lg text-[#3F5068]">{sub}</p>
      </div>

      {editing && (
        <div>
          <MoveDetailsForm data={data} token={token} onDone={() => setEditing(false)} />
          <button type="button" onClick={() => setEditing(false)} className="mt-3 text-sm font-semibold underline underline-offset-4">
            Cancel
          </button>
        </div>
      )}

      {b.status !== "cancelled" && !editing && (
        <section className="rounded-2xl bg-white p-5 ring-1 ring-[#DCE2EA] sm:p-6" aria-label="Your rental">
          <ol className="relative">
            {steps.map(([label, when], i) => {
              const done = i < stage;
              const now = i === stage && b.status !== "requested";
              return (
                <li key={label} className="relative flex gap-4 pb-6 last:pb-0">
                  {i < steps.length - 1 && (
                    <span className={`absolute left-[13px] top-8 h-[calc(100%-2rem)] w-0.5 ${done ? "bg-[var(--brand)]" : "bg-[#DCE2EA]"}`} aria-hidden />
                  )}
                  <span
                    className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${done || now ? "" : "bg-[#E6EAF0] text-[#56657B]"}`}
                    style={done || now ? { background: "var(--brand)", color: "var(--brand-ink)" } : undefined}
                    aria-hidden
                  >
                    {done ? <Check className="h-4 w-4" /> : i + 1}
                  </span>
                  <div className="pt-0.5">
                    <p className="font-extrabold">
                      {label}
                      {now && <span className="sr-only"> (now)</span>}
                    </p>
                    <p className="text-[#3F5068]">{when}</p>
                  </div>
                </li>
              );
            })}
          </ol>

          {events.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
              <a
                href={bookingIcsPath(biz.slug, token)}
                className="flex min-h-11 items-center gap-2 rounded-xl px-4 font-bold ring-1 ring-black/10 hover:brightness-95"
                style={{ background: "var(--brand)", color: "var(--brand-ink)" }}
              >
                <CalendarPlus className="h-4 w-4" aria-hidden /> Add to calendar
              </a>
              <span className="text-sm text-[#56657B]">
                Google Calendar:{" "}
                {events.map((e, i) => (
                  <span key={e.kind}>
                    {i > 0 && " · "}
                    <a href={googleCalendarUrl(cal, e)} target="_blank" rel="noopener" className="font-semibold text-[#0E1A2B] underline underline-offset-4">
                      {e.kind === "dropoff" ? "drop-off" : "pickup"}
                    </a>
                  </span>
                ))}
              </span>
            </div>
          )}

          <div className="mt-6 flex items-center gap-4 border-t border-[#E6EAF0] pt-5">
            <ToteGrid count={b.tote_count} lid={lid} className="w-28 shrink-0" />
            <div className="min-w-0">
              <p className="font-extrabold">
                {b.package_name}: {b.tote_count} totes
              </p>
              {b.delivery_address && (
                <a
                  href={mapsUrl(b.delivery_address, b.delivery_zip)}
                  target="_blank"
                  rel="noopener"
                  className="flex items-start gap-1.5 text-[#3F5068] underline decoration-[#B4BFCD] underline-offset-4 hover:text-[#0E1A2B]"
                >
                  <MapPin className="mt-1 h-4 w-4 shrink-0" aria-hidden /> {b.delivery_address}
                  {b.delivery_zip ? `, ${b.delivery_zip}` : ""}
                </a>
              )}
              {b.pickup_address && (
                <a
                  href={mapsUrl(b.pickup_address)}
                  target="_blank"
                  rel="noopener"
                  className="flex items-start gap-1.5 text-[#3F5068] underline decoration-[#B4BFCD] underline-offset-4 hover:text-[#0E1A2B]"
                >
                  <MapPin className="mt-1 h-4 w-4 shrink-0" aria-hidden /> Pickup: {b.pickup_address}
                </a>
              )}
              {b.status === "requested" && (
                <button type="button" onClick={() => setEditing(true)} className="mt-1 block font-semibold underline underline-offset-4">
                  Change your move details
                </button>
              )}
              {b.agreement_signed_at && (
                <a href={`${token}/agreement`} className="mt-1 inline-flex items-center gap-1.5 font-semibold underline underline-offset-4">
                  <FileText className="h-4 w-4" aria-hidden /> Your signed rental agreement
                </a>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Ready for pickup */}
      {canRequestPickup(b.status) &&
        (pickupAt ? (
          <section ref={readyCard} className="scroll-mt-4 rounded-2xl bg-white p-5 ring-1 ring-[#DCE2EA] sm:p-6">
            <div className="flex items-start gap-3" role="status">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: "var(--brand)", color: "var(--brand-ink)" }}>
                <Check className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <p className="text-lg font-extrabold">We know you&apos;re ready.</p>
                <p className="text-[#3F5068]">{biz.name} will be in touch to pick up your totes, on or before {day(b.pickup_date)}.</p>
              </div>
            </div>
            {reviewInReady && (
              <div className="mt-5 border-t border-[#E6EAF0] pt-5">
                <h2 className="mb-2 text-xl font-extrabold">While you wait: how did {biz.name} do?</h2>
                <ReviewForm slug={biz.slug} token={token} businessName={biz.name} customerName={b.customer_name} bare />
              </div>
            )}
          </section>
        ) : (
          <section className="rounded-2xl p-5 sm:p-6" style={{ background: "var(--brand)", color: "var(--brand-ink)" }}>
            <h2 className="text-2xl font-extrabold">Packed and ready?</h2>
            <p className="mt-1 text-lg opacity-90">Let {biz.name} know, and they&apos;ll come get your totes. Your pickup is set for {day(b.pickup_date)}.</p>
            <button
              type="button"
              onClick={askPickup}
              disabled={busy}
              className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0E1A2B] px-5 text-lg font-extrabold text-white hover:bg-[#1B2A40] disabled:opacity-60 sm:w-auto"
            >
              {busy && <Loader2 className="h-5 w-5 animate-spin" />} My totes are ready for pickup
            </button>
            {error && (
              <p className="mt-2 font-semibold" role="alert">
                {error}
              </p>
            )}
          </section>
        ))}

      {/* Review */}
      {canReview(live) &&
        !reviewInReady &&
        (data.review ? (
          <section className="rounded-2xl bg-white p-5 ring-1 ring-[#DCE2EA]">
            <p className="font-extrabold">Your review</p>
            <div className="mt-1">
              <StarRow rating={data.review.rating} size={20} />
            </div>
            <TagPills tags={data.review.tags ?? []} className="mt-2" />
            {data.review.body && <p className="mt-2 text-[#3F5068]">{data.review.body}</p>}
            <a href={`../review/${token}`} className="mt-3 inline-block text-sm font-semibold underline underline-offset-4">
              Edit your review
            </a>
          </section>
        ) : (
          <section>
            <h2 className="mb-3 text-2xl font-extrabold">How did {biz.name} do?</h2>
            <ReviewForm slug={biz.slug} token={token} businessName={biz.name} customerName={b.customer_name} />
          </section>
        ))}

      {(biz.contact_phone || biz.contact_email) && (
        <section className="rounded-2xl bg-white p-5 ring-1 ring-[#DCE2EA]">
          <p className="font-extrabold">Questions about your rental?</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {biz.contact_phone && (
              <a href={telHref(biz.contact_phone)} className="flex min-h-11 items-center gap-2 rounded-xl bg-[#F2F4F7] px-4 font-bold hover:bg-[#E6EAF0]">
                <Phone className="h-4 w-4" aria-hidden /> {biz.contact_phone}
              </a>
            )}
            {biz.contact_email && (
              <a href={`mailto:${biz.contact_email}`} className="flex min-h-11 items-center gap-2 rounded-xl bg-[#F2F4F7] px-4 font-bold hover:bg-[#E6EAF0]">
                <Mail className="h-4 w-4" aria-hidden /> Email
              </a>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
