"use client";

// A customer's rental, by its private link: what happens next in the title,
// then when and where, the packing list, what they can change, and what it
// costs. Each part shows up when it's useful and not before.

import { useEffect, useRef, useState } from "react";
import { Check, FileText, Loader2, Mail, Phone } from "lucide-react";
import { requestTotePickup, type CustomerBooking } from "@/app/actions/tote-reviews";
import { canRequestPickup, canReview } from "@/lib/tote-reviews";
import { daysUntil, hasTotes, rentalHeadline, sayDay } from "@/lib/tote-changes";
import { ToteGrid } from "@/components/totes/ToteArt";
import { formatCents, storefrontUrl } from "@/lib/tote-business";
import { mapsUrl, moveEvents, type MoveEvent } from "@/lib/tote-booking-links";
import { StarRow } from "@/components/totes/Stars";
import CustomerShell, { telHref } from "../../CustomerShell";
import ReviewForm, { TagPills } from "../../ReviewForm";
import MoveDetailsForm from "./MoveDetailsForm";
import CalendarMenu from "./CalendarMenu";
import ChangeCard from "./ChangeCard";
import LockInCard from "./LockInCard";
import PackingList from "./PackingList";

const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const short = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const card = "rounded-[var(--r)] bg-white p-5 ring-1 ring-[var(--line)] sm:p-6";

export default function CustomerBookingView({ data, token }: { data: CustomerBooking; token: string }) {
  const { business: biz, booking: b } = data;
  // The server guesses the customer's day; their own clock knows it
  const [today, setToday] = useState(data.today);
  useEffect(() => setToday(new Date().toLocaleDateString("en-CA")), []);
  const [pickupAt, setPickupAt] = useState(b.pickup_requested_at);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const readyCard = useRef<HTMLElement>(null);

  const first = b.customer_name.split(" ")[0];
  const now = { ...b, pickup_requested_at: pickupAt };
  const out = hasTotes(b, today);
  const noDetails = b.status === "requested" && !b.delivery_address;
  const done = b.status === "returned" || b.status === "cancelled";
  const toDo = b.pay_due || b.needs_signature;
  const lockIn = <LockInCard data={data} token={token} />;

  // ── The title: the one thing they came to find out ──
  const title = b.awaiting_approval ? `We got your request, ${first}.` : noDetails ? `${toDo ? "Almost there" : "One more step"}, ${first}.` : b.status === "requested" ? (toDo ? `You're in, ${first}.` : `Thanks, ${first}.`) : rentalHeadline(now, today, first);
  const pickupWhen = b.pickup_date ? `${day(b.pickup_date)}${b.pickup_window ? `, ${b.pickup_window}` : ""}` : "";
  const line = b.awaiting_approval
    ? `${biz.name} is making sure your totes are ready. You haven't been charged. ${noDetails ? "Meanwhile, tell them where to bring your totes." : "We'll email you a link to pay once they confirm."}`
    : noDetails
      ? b.delivery_date && b.pickup_date
        ? `Your ${b.tote_count} totes are held for ${short(b.delivery_date)} to ${short(b.pickup_date)}. Tell ${biz.name} where to bring them.`
        : `Tell ${biz.name} when and where to bring your ${b.tote_count} totes.`
      : b.status === "cancelled"
        ? "Questions? Get in touch below."
        : b.status === "returned"
          ? `Thanks for moving with ${biz.name}.`
          : b.status === "requested"
            ? toDo
              ? "Finish below to lock in your totes."
              : `${biz.name} will confirm your dates by email soon.`
            : pickupAt
              ? `${biz.name} knows. They'll pick up on or before ${b.pickup_date ? day(b.pickup_date) : "your pickup day"}.`
              : out
                ? daysUntil(b.pickup_date!, today) < 0
                  ? `Ready? Tell ${biz.name} below. Need more time? You can ask for it here.`
                  : `Pickup is ${pickupWhen}.`
                : `${b.tote_count} totes${b.delivery_window ? `, ${b.delivery_window}` : ""}. ${daysUntil(b.delivery_date!, today) > 1 ? "Nothing to do until then." : "Clear a spot by the door."}`;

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
    pageUrl: `${storefrontUrl(biz.slug, biz.custom_domain)}/booking/${token}`,
    token,
  };
  const events = done ? [] : moveEvents(cal);
  const event = (k: MoveEvent["kind"]) => events.find((e) => e.kind === k);

  // How far along the days with their totes, for the bar in the title
  const span = out && !pickupAt && b.status !== "returned" && b.delivery_date && b.pickup_date ? daysUntil(b.pickup_date, b.delivery_date) : 0;
  const gone = span ? Math.min(span, Math.max(0, daysUntil(today, b.delivery_date!))) : 0;

  const under = (
    <>
      <p className="text-lg leading-snug">{line}</p>
      {span > 0 && (
        <div className="mt-4" role="img" aria-label={`Day ${gone} of ${span} with your totes`}>
          <div className="h-3 overflow-hidden rounded-full bg-white ring-2 ring-white">
            <div className="h-full rounded-full bg-[var(--brand)]" style={{ width: `${Math.max(4, (gone / span) * 100)}%` }} />
          </div>
          <div className="mt-1.5 flex justify-between text-sm font-bold">
            <span>{short(b.delivery_date!)}</span>
            <span>{short(b.pickup_date!)}</span>
          </div>
        </div>
      )}
    </>
  );
  const hero = { title, under };

  // Booked, but no move details yet: that's the whole page.
  if (noDetails) {
    return (
      <CustomerShell business={biz} hero={hero}>
        <div className="space-y-5">
          {lockIn}
          <MoveDetailsForm data={data} token={token} />
          <Contact biz={biz} />
        </div>
      </CustomerShell>
    );
  }

  const askPickup = async () => {
    setBusy(true);
    setError("");
    const res = await requestTotePickup(biz.slug, token).catch(() => ({ ok: false as const, error: "That didn't send. Try again." }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setPickupAt(res.pickupRequestedAt);
    requestAnimationFrame(() => readyCard.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };

  const ready = canRequestPickup(b, today) && !pickupAt && (
    <section className="rounded-[var(--r)] p-5 sm:p-6" style={{ background: "var(--brand)", color: "var(--brand-ink)" }} aria-labelledby="ready-title">
      <h2 id="ready-title" className="text-2xl font-extrabold">
        All packed and moved?
      </h2>
      <p className="mt-1 text-lg">Tell {biz.name} the empty totes are ready, and they can come sooner.</p>
      <button
        type="button"
        onClick={askPickup}
        disabled={busy}
        className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-[var(--r-btn)] bg-[var(--deep)] px-5 py-2 text-lg font-extrabold text-white hover:brightness-125 disabled:opacity-60"
      >
        {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} My totes are ready for pickup
      </button>
      {error && (
        <p className="mt-2 font-semibold" role="alert">
          {error}
        </p>
      )}
    </section>
  );
  const packing = (data.packing.open || data.packing.list) && b.status !== "cancelled" && (
    <PackingList slug={biz.slug} token={token} lid={biz.color} list={data.packing.list} arrived={out} rented={b.tote_count} arrives={b.delivery_date ? sayDay(b.delivery_date, today) : null} />
  );
  // Near the end, "ready" matters more than the list
  const readyFirst = !!b.pickup_date && daysUntil(b.pickup_date, today) <= 3;

  const review = data.review ? (
    <section className={card}>
      <h2 className="text-xl font-extrabold">Your review</h2>
      <div className="mt-1">
        <StarRow rating={data.review.rating} size={20} />
      </div>
      <TagPills tags={data.review.tags ?? []} className="mt-2" />
      {data.review.body && <p className="mt-2 text-[#3F5068]">{data.review.body}</p>}
      <a href={`../review/${token}`} className="mt-1 inline-flex min-h-11 items-center font-bold underline underline-offset-4">
        Edit your review
      </a>
    </section>
  ) : (
    canReview({ booking: now }) && (
      <section ref={readyCard} className={`${card} scroll-mt-4`}>
        <h2 className="mb-2 text-2xl font-extrabold">How did {biz.name} do?</h2>
        <ReviewForm slug={biz.slug} token={token} businessName={biz.name} googleUrl={biz.google_url} customerName={b.customer_name} bare />
      </section>
    )
  );

  const stops = [
    { label: "Drop-off", date: b.delivery_date, window: b.delivery_window, where: cal.delivery_address, event: event("dropoff"), over: out || b.status === "returned" },
    { label: "Pickup", date: b.pickup_date, window: b.pickup_window, where: b.pickup_address ?? (out ? cal.delivery_address : null), event: event("pickup"), over: b.status === "returned" },
  ];
  const direct = b.payment_status === "unpaid" && !b.pay_due && b.price_cents > 0;

  return (
    <CustomerShell business={biz} hero={hero}>
      <div className="space-y-5">
        {lockIn}
        {pickupAt && b.status !== "returned" && review}

        {editing && (
          <div>
            <MoveDetailsForm data={data} token={token} onDone={() => setEditing(false)} />
            <button type="button" onClick={() => setEditing(false)} className="mt-1 min-h-11 font-bold underline underline-offset-4">
              Cancel
            </button>
          </div>
        )}

        {b.status !== "cancelled" && !editing && (
          <section className={`${card} !py-0`} aria-label="Drop-off and pickup">
            <ul className="divide-y divide-[#E6EAF0]">
              {stops.map((s) => (
                <li key={s.label} className={`flex items-start gap-3 py-4 ${s.over ? "text-[#56657B]" : ""}`}>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 font-bold text-[#56657B]">
                      {s.label}
                      {s.over && (
                        <>
                          <Check className="h-4 w-4" aria-hidden /> <span className="font-normal">done</span>
                        </>
                      )}
                    </span>
                    <span className="block text-xl font-extrabold leading-snug">
                      {s.date ? (daysUntil(s.date, today) >= 0 && daysUntil(s.date, today) <= 1 ? `${sayDay(s.date, today).replace(/^t/, "T")}, ${day(s.date)}` : day(s.date)) : "To be added"}
                    </span>
                    {s.window && <span className="block whitespace-nowrap text-lg">{s.window}</span>}
                    {s.where && !s.over && (
                      <a href={mapsUrl(s.where)} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center text-[#3F5068] underline decoration-[#B4BFCD] underline-offset-4 hover:text-[#0E1A2B]">
                        {s.where}
                      </a>
                    )}
                  </span>
                  {s.event && !s.over && <CalendarMenu cal={cal} event={s.event} slug={biz.slug} />}
                </li>
              ))}
            </ul>
            {b.status === "requested" && (
              <button type="button" onClick={() => setEditing(true)} className="mb-3 block min-h-11 font-bold underline underline-offset-4">
                Change your move details
              </button>
            )}
          </section>
        )}

        {b.status === "returned" && review}
        {readyFirst && ready}
        {packing}
        {!readyFirst && ready}
        {!editing && !pickupAt && <ChangeCard data={data} token={token} today={today} />}

        <section className={card} aria-labelledby="rental-title">
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <h2 id="rental-title" className="text-xl font-extrabold">
                {b.package_name}
              </h2>
              <p className="text-[#3F5068]">
                {b.tote_count} totes for {b.duration_days % 7 ? `${b.duration_days} days` : b.duration_days === 7 ? "a week" : `${b.duration_days / 7} weeks`}
              </p>
            </div>
            <ToteGrid count={b.tote_count} lid={biz.color} className="w-24 shrink-0" />
          </div>
          <dl className="mt-4 border-t border-[#E6EAF0] pt-3">
            {b.extras.map((x, i) => (
              <div key={i} className="flex justify-between gap-4 py-1 text-[#3F5068]">
                <dt>
                  {x.name}
                  {x.qty > 1 ? `, ${x.qty}` : ""}
                </dt>
                <dd className="tabular-nums">{formatCents(x.unit_cents * x.qty)}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-4 py-1 text-lg font-extrabold">
              <dt>{b.payment_status === "paid" ? "Paid" : b.payment_status === "refunded" ? "Refunded" : "Total"}</dt>
              <dd className="tabular-nums">{formatCents(b.price_cents)}</dd>
            </div>
          </dl>
          {direct && !done && <p className="text-[#3F5068]">You pay {biz.name} directly.</p>}
          {b.agreement_signed_at && (
            <a href={`${token}/agreement`} className="mt-1 inline-flex min-h-11 items-center gap-2 font-bold underline underline-offset-4">
              <FileText className="h-4 w-4" aria-hidden /> Your signed rental agreement
            </a>
          )}
        </section>

        <Contact biz={biz} />
      </div>
    </CustomerShell>
  );
}

function Contact({ biz }: { biz: CustomerBooking["business"] }) {
  if (!biz.contact_phone && !biz.contact_email) return null;
  const btn = "flex min-h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[var(--r-btn)] bg-white px-4 font-bold ring-1 ring-[var(--line)] hover:bg-[#F1F4F8]";
  return (
    <section aria-label={`Contact ${biz.name}`} className="pt-1">
      <p className="mb-3 text-center text-[#3F5068]">Questions? {biz.name} can help.</p>
      <div className="flex gap-3">
        {biz.contact_phone && (
          <a href={telHref(biz.contact_phone)} className={btn}>
            <Phone className="h-4 w-4" aria-hidden /> {biz.contact_phone}
          </a>
        )}
        {biz.contact_email && (
          <a href={`mailto:${biz.contact_email}`} className={btn}>
            <Mail className="h-4 w-4" aria-hidden /> Email
          </a>
        )}
      </div>
    </section>
  );
}
