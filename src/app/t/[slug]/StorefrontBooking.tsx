"use client";

import type { BlockedRange } from "@/lib/tote-schedule";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Clock, ExternalLink, Loader2, Mail, Minus, Plus, Tag, X } from "lucide-react";
import {
  checkToteDiscount,
  confirmToteBookingPayment,
  getToteAvailability,
  holdToteDates,
  releaseToteCheckout,
  requestToteBooking,
  quoteToteDelivery,
  type ToteBusinessPackage,
} from "@/app/actions/tote-business";
import { addDays } from "@/lib/tote-move-details";
import DropoffCalendar from "./DropoffCalendar";
import { formatCents } from "@/lib/tote-business";
import { DISPLAY } from "@/lib/site-look";
import { ToteGrid } from "@/components/totes/ToteArt";
import AgreementView from "@/components/totes/AgreementView";
import { validSignature, type AgreementDoc } from "@/lib/tote-agreement";
import { priceBooking, type ToteExtra } from "@/lib/tote-extras";
import { distanceFeeSummary, type ToteDistanceFee } from "@/lib/tote-distance-fees";
import { discountCents } from "@/lib/tote-discounts";
import { rememberTouch, type SourceTouch } from "@/lib/booking-source";

const field =
  "w-full rounded-[var(--r-in)] border border-[#C9D3E0] bg-white px-3.5 py-3 text-base text-[#0E1A2B] outline-none placeholder:text-[#8593A6] focus:border-[var(--deep)] focus:ring-2 focus:ring-[#0E1A2B]/15";
const label = "mb-1.5 block text-sm font-bold";
const h2 = "text-[28px] leading-tight font-[number:var(--display-w)] [font-family:var(--display)] sm:text-[32px]";

/** 7 → "1 week", 14 → "2 weeks", otherwise days. */
function span(days: number) {
  return days % 7 === 0 ? `${days / 7} ${days === 7 ? "week" : "weeks"}` : `${days} days`;
}

/** "Thu, Mar 4" for a YYYY-MM-DD date. */
const nice = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const clock = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

interface Held {
  id: string;
  token: string;
  /** Local time (ms) the hold ends */
  deadline: number;
}

/**
 * The time left on the customer's hold, ticking. Calm until the last two
 * minutes, then amber. Ticks on its own so the form doesn't re-render.
 */
function HoldCountdown({ held, onExpire, render }: { held: Held; onExpire: () => void; render: (secs: number, low: boolean) => React.ReactNode }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const secs = Math.max(0, Math.ceil((held.deadline - now) / 1000));
  useEffect(() => {
    if (secs === 0) onExpire();
  }, [secs, onExpire]);
  return <>{render(secs, secs <= 120)}</>;
}

// ═══════════════════════════════════════════════════════════════════════════
// Booking, the short way: package, rental length, extras (if the business
// has any), the drop-off day, name and email, agree, pay. For a business
// that tracks its stock, picking a day holds the totes for a few minutes
// (the timer) while they finish. The rest of the move details (addresses,
// phone, times) come after, from the link we email them.
// ═══════════════════════════════════════════════════════════════════════════

export default function StorefrontBooking({
  slug,
  packages,
  businessName,
  pickLabel,
  paysOnline,
  lid,
  agreement,
  extras = [],
  distanceFees = [],
  hasDiscounts = false,
  minNoticeDays = 0,
  schedule = { closedWeekdays: [], blocks: [] },
  previewOnly = false,
  sample = false,
}: {
  slug: string;
  packages: ToteBusinessPackage[];
  /** Days of notice the business needs before a drop-off */
  minNoticeDays?: number;
  servesZips?: boolean;
  businessName: string;
  /** On the featured package */
  pickLabel: string;
  paysOnline: boolean;
  /** Lid color: the business's brand */
  lid: string;
  /** The rental agreement they sign to book */
  agreement: AgreementDoc;
  /** Add-ons they can pick (extra week, more totes, dolly…) */
  extras?: ToteExtra[];
  /** Delivery charges by distance: checkout asks for the delivery ZIP */
  distanceFees?: ToteDistanceFee[];
  /** Delivery/pickup windows to pick from (none: the business arranges a time) */
  timeWindows?: string[];
  /** Show the discount code box */
  hasDiscounts?: boolean;
  /** Closed weekdays and blocked dates: no drop-off or pickup then */
  schedule?: { closedWeekdays: number[]; blocks: BlockedRange[] };
  /** A draft site opened with its preview link: look, don't book */
  previewOnly?: boolean;
  /** One of our sample sites */
  sample?: boolean;
}) {
  const [pkgId, setPkgId] = useState(packages[0].id);
  const pkg = packages.find((p) => p.id === pkgId) ?? packages[0];
  const [days, setDays] = useState(pkg.pricing_tiers[0]?.duration_days ?? 7);
  const tier = pkg.pricing_tiers.find((t) => t.duration_days === days) ?? pkg.pricing_tiers[0];
  const [picks, setPicks] = useState<Record<string, number>>({});
  const priced = priceBooking({ price_cents: tier.price_cents, tote_count: pkg.tote_count, dolly_count: pkg.dolly_count, duration_days: tier.duration_days }, extras, picks);
  const setQty = (x: ToteExtra, q: number) => setPicks((p) => ({ ...p, [x.id]: Math.max(0, Math.min(x.max_qty, q)) }));
  const [form, setForm] = useState({ name: "", email: "" });
  // Discount code: checked when they tap Apply, re-checked when they book.
  const [codeOpen, setCodeOpen] = useState(false);
  const [code, setCode] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeError, setCodeError] = useState("");
  const [applied, setApplied] = useState<{ code: string; label: string; percent_off: number | null; amount_off_cents: number | null } | null>(null);
  const offCents = applied ? discountCents(applied, priced.totalCents) : 0;
  // Delivery ZIP (businesses that charge by distance): checked as they type
  const askZip = distanceFees.length > 0 && !previewOnly;
  const [zip, setZip] = useState("");
  const [zipQuote, setZipQuote] = useState<{ zip: string; feeCents: number; label: string | null } | null>(null);
  const [zipError, setZipError] = useState("");
  useEffect(() => {
    if (!askZip || zip.length !== 5) {
      setZipQuote(null);
      setZipError("");
      return;
    }
    let live = true;
    quoteToteDelivery(slug, zip)
      .then((r) => {
        if (!live) return;
        if (r.ok) {
          setZipQuote({ zip, feeCents: r.feeCents, label: r.label });
          setZipError("");
        } else {
          setZipQuote(null);
          setZipError(r.error);
        }
      })
      .catch(() => live && setZipError("Couldn't check that ZIP. Try again."));
    return () => {
      live = false;
    };
  }, [askZip, zip, slug]);
  const zipFee = zipQuote?.zip === zip ? zipQuote : null;
  const totalCents = priced.totalCents - offCents + (zipFee?.feeCents ?? 0);
  const apply = async () => {
    if (!code.trim()) return;
    setCodeBusy(true);
    setCodeError("");
    const r = await checkToteDiscount(slug, code).catch(() => ({ ok: false as const, error: "Couldn't check that code. Try again." }));
    setCodeBusy(false);
    if (!r.ok) return setCodeError(r.error);
    setApplied({ code: r.code, label: r.label, percent_off: r.percent_off, amount_off_cents: r.amount_off_cents });
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ email: string; token: string | null; totes: number; paid: boolean; request?: boolean } | null>(null);

  // ── The drop-off day, and the hold on the totes ──
  // Today in UTC (as the server checks), set after load: the page is cached.
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(new Date().toISOString().slice(0, 10)), []);
  const earliest = today ? addDays(today, minNoticeDays) : null;
  const [date, setDate] = useState("");
  const [held, setHeld] = useState<Held | null>(null);
  const heldRef = useRef<Held | null>(null);
  heldRef.current = held;
  const [expired, setExpired] = useState(false);
  const [holding, setHolding] = useState(false);
  const [dateError, setDateError] = useState("");
  // Short on totes or dollies those dates: it books as a request the business confirms
  const [request, setRequest] = useState<{ free: number; dollies?: boolean } | null>(null);
  const [full, setFull] = useState<BlockedRange[]>([]);
  const dateRef = useRef<HTMLElement>(null);
  const pickupDate = date ? addDays(date, priced.days) : "";

  // Booked-up days for this many totes (the customer's own hold doesn't count)
  const refreshFull = useCallback(
    (totes: number) =>
      getToteAvailability(slug, totes, heldRef.current?.id ?? null)
        .then((r) => setFull(r.full))
        .catch(() => {}),
    [slug],
  );
  // Asked for once the calendar is on screen, not for every visitor
  const [calendarSeen, setCalendarSeen] = useState(false);
  useEffect(() => {
    const el = dateRef.current;
    if (!el || calendarSeen) return;
    if (typeof IntersectionObserver === "undefined") return setCalendarSeen(true);
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setCalendarSeen(true), { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [calendarSeen]);
  useEffect(() => {
    if (!calendarSeen || previewOnly) return;
    const t = setTimeout(() => refreshFull(priced.totes), 250);
    return () => clearTimeout(t);
  }, [calendarSeen, previewOnly, priced.totes, refreshFull]);

  // Hold the totes for this day (replacing their last hold). Only the
  // latest call counts, so quick changes can't leave a stale timer.
  const holdSeq = useRef(0);
  const placeHold = useCallback(
    async (day: string) => {
      if (previewOnly) return;
      const seq = ++holdSeq.current;
      setHolding(true);
      setDateError("");
      const prev = heldRef.current;
      const r = await holdToteDates({
        slug,
        packageId: pkg.id,
        durationDays: tier.duration_days,
        extras: picks,
        deliveryDate: day,
        holdId: prev?.id ?? null,
        holdToken: prev?.token ?? null,
      }).catch(() => ({ ok: false as const, error: "We couldn't check that day. Please try again." }));
      if (seq !== holdSeq.current) return;
      setHolding(false);
      if (!r.ok) {
        setHeld(null);
        setRequest(null);
        setDate("");
        setDateError(r.error);
        refreshFull(priced.totes);
        return;
      }
      setRequest(r.request ?? null);
      setExpired(false);
      setHeld(r.hold ? { id: r.hold.id, token: r.hold.token, deadline: Date.now() + r.hold.seconds * 1000 } : null);
    },
    [slug, previewOnly, pkg.id, tier.duration_days, picks, priced.totes, refreshFull],
  );
  const chooseDate = (day: string) => {
    setDate(day);
    placeHold(day);
  };
  // A different package, length or extras changes what's held: hold again.
  const selection = `${pkg.id}|${tier.duration_days}|${JSON.stringify(picks)}`;
  const lastSelection = useRef(selection);
  useEffect(() => {
    if (lastSelection.current === selection) return;
    lastSelection.current = selection;
    if (!date) return;
    const t = setTimeout(() => placeHold(date), 400);
    return () => clearTimeout(t);
  }, [selection, date, placeHold]);
  const onExpire = useCallback(() => setExpired(true), []);
  const doneRef = useRef<HTMLElement>(null);
  // What brought them here (Instagram, the network's site, Google…), for the network dashboard.
  const touch = useRef<SourceTouch | null>(null);
  useEffect(() => {
    touch.current = rememberTouch(slug);
  }, [slug]);
  const [returnNote, setReturnNote] = useState("");
  const [agree, setAgree] = useState(false);
  const [readAgreement, setReadAgreement] = useState(false);
  // The full agreement sits next to the storefront: /agreement on the
  // business's subdomain, /t/<slug>/agreement on the main site.
  const [base, setBase] = useState("");
  // A draft's preview key goes along, or the agreement wouldn't open
  const [previewQuery, setPreviewQuery] = useState("");
  useEffect(() => {
    setBase(window.location.pathname.replace(/\/$/, ""));
    const key = new URLSearchParams(window.location.search).get("preview");
    if (key) setPreviewQuery(`?preview=${encodeURIComponent(key)}`);
  }, []);
  useEffect(() => {
    if (done) doneRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [done]);

  // Back from Stripe: ?paid=<session> (record it) or ?unpaid=1 (they backed out).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const session = q.get("paid");
    const clean = () => window.history.replaceState(null, "", window.location.pathname);
    if (session) {
      setBusy(true);
      confirmToteBookingPayment(slug, session)
        .then((r) => {
          if ((r.status === "paid" || r.status === "pending") && r.email) {
            setDone({ email: r.email, token: r.token ?? null, totes: r.totes ?? 0, paid: r.status === "paid" });
          } else setReturnNote("We couldn't find that payment. If you were charged, contact us and we'll sort it out.");
        })
        .catch(() => setReturnNote("We couldn't check your payment. If you were charged, contact us and we'll sort it out."))
        .finally(() => {
          setBusy(false);
          clean();
        });
    } else if (q.get("unpaid")) {
      // Let go of the totes they were holding while on the payment page
      releaseToteCheckout(slug, q.get("unpaid") ?? "").catch(() => {});
      setReturnNote("Payment wasn't completed, so your booking wasn't placed. You can try again below.");
      clean();
    }
  }, [slug]);

  const pick = (p: ToteBusinessPackage) => {
    setPkgId(p.id);
    if (!p.pricing_tiers.some((t) => t.duration_days === days)) setDays(p.pricing_tiers[0]?.duration_days ?? 7);
  };
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (previewOnly) return;
    if (!date) {
      setDateError("Pick your drop-off day.");
      dateRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      return setError("Pick your drop-off day.");
    }
    if (askZip && zip.length !== 5) return setError("Enter the delivery ZIP code.");
    if (askZip && zipError) return setError(zipError);
    if (!validSignature(form.name)) return setError("Enter your full name.");
    if (!agree) return setError("Agree to the rental agreement to book.");
    setBusy(true);
    setError("");
    const res = await requestToteBooking({
      slug,
      packageId: pkg.id,
      durationDays: tier.duration_days,
      name: form.name,
      email: form.email,
      agree,
      extras: picks,
      deliveryZip: askZip ? zip : null,
      discountCode: applied?.code,
      source: touch.current,
      deliveryDate: date,
      holdId: held?.id ?? null,
      holdToken: held?.token ?? null,
    }).catch(() => ({ ok: false as const, error: "Something went wrong. Please try again." }));
    if (res.ok && res.checkoutUrl) {
      window.location.href = res.checkoutUrl;
      return;
    }
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      refreshFull(priced.totes);
    } else setDone({ email: form.email.trim(), token: res.token ?? null, totes: priced.totes, paid: false, request: res.request === true });
  };

  if (done) {
    return (
      <section ref={doneRef} className="mx-auto max-w-xl scroll-mt-6 overflow-hidden rounded-[var(--r)] bg-white ring-1 ring-[var(--line)]" role="status" aria-live="polite">
        <div className="px-6 pb-8 pt-10 text-center sm:px-10" style={{ background: "var(--brand)", color: "var(--brand-ink)" }}>
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-white/90 text-[#0E1A2B]">
            <Mail className="h-8 w-8" aria-hidden />
          </span>
          <h2 className="mt-5 text-[34px] font-extrabold leading-tight tracking-tight sm:text-[40px]">{done.request ? "Request sent" : "Check your email"}</h2>
          <p className="mx-auto mt-2 max-w-sm text-lg leading-snug opacity-90">
            {done.request
              ? `${businessName} is making sure your totes are ready for those dates. You haven't been charged.`
              : `${done.paid ? "You're booked and paid, and your dates are reserved." : "Your request is in, and your dates are reserved."} One more step.`}
          </p>
        </div>
        {done.request ? (
          <div className="px-6 py-7 sm:px-10">
            <ol className="space-y-4 text-lg">
              {[
                `${businessName} confirms your ${done.totes} totes, usually within a day.`,
                <>
                  We email <strong className="break-all">{done.email}</strong> a secure link to pay and lock in your booking.
                </>,
                "Add where to bring them. You can do it now, from the same email.",
              ].map((t, i) => (
                <li key={i} className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--deep)] text-sm font-extrabold text-white">{i + 1}</span>
                  <span className="leading-snug">{t}</span>
                </li>
              ))}
            </ol>
            {done.token && base && (
              <a
                href={`${base}/booking/${done.token}`}
                className="mt-6 flex min-h-12 items-center justify-center rounded-[var(--r-btn)] bg-[var(--deep)] px-5 text-lg font-extrabold text-white hover:brightness-125"
              >
                Add your move details
              </a>
            )}
          </div>
        ) : (
        <div className="px-6 py-7 sm:px-10">
          <p className="text-lg leading-relaxed">
            We sent a link to <strong className="break-all">{done.email}</strong>. Open it and tap <strong>Add your move details</strong> to tell us where to bring your{" "}
            {done.totes} totes.
          </p>
          <p className="mt-4 rounded-[var(--r)] bg-[#FFF6DB] p-4 font-semibold text-[#5C4300] ring-1 ring-[#F5D77A]">
            {businessName} can&apos;t schedule your drop-off until you do.
          </p>
          <p className="mt-5 text-[#56657B]">
            Don&apos;t see it? Check your spam or promotions folder.
            {done.token && base && (
              <>
                {" "}
                Or{" "}
                <a href={`${base}/booking/${done.token}`} className="font-semibold text-[#0E1A2B] underline underline-offset-4">
                  add your details here
                </a>
                .
              </>
            )}
          </p>
        </div>
        )}
      </section>
    );
  }

  const summary = date ? `${priced.totes} totes, ${nice(date)} to ${nice(pickupDate)}` : `${priced.totes} totes, ${span(priced.days)}`;
  const asking = !!request && !!date;
  const action = previewOnly ? "Preview only" : asking ? "Send booking request" : paysOnline ? `Book and pay ${formatCents(totalCents)}` : "Book now";
  const fine = previewOnly
    ? `This is a preview. Booking opens when ${businessName} goes live.`
    : sample && !paysOnline
    ? "This is a sample site, so there's no payment here. On a live site with card payments on, customers pay when they book."
    : asking
    ? `No payment now. ${businessName} confirms your totes, then emails you a link to ${paysOnline ? "pay" : "finish booking"}.`
    : paysOnline
      ? `Secure card payment.${held ? " Your totes stay held while you pay." : ""} Next, you'll add your address from a link we email you.`
      : `No payment now. Next, you'll add your address from a link we email you.`;
  // The hold, in a few words: calm, then amber near the end; after, a gentle nudge.
  const holdBadge = (compact: boolean) =>
    held && date ? (
      expired ? (
        <button
          type="button"
          onClick={() => placeHold(date)}
          className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--page)] font-semibold text-[#3F5068] ring-1 ring-[var(--line)] ${compact ? "px-2.5 py-0.5 text-xs" : "px-3 py-1.5 text-sm"}`}
        >
          <Clock className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} aria-hidden /> {compact ? "" : "Hold ended · "}
          <span className="underline underline-offset-2">Hold again</span>
        </button>
      ) : (
        <HoldCountdown
          held={held}
          onExpire={onExpire}
          render={(secs, low) => (
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full font-semibold tabular-nums ring-1 ${compact ? "px-2.5 py-0.5 text-xs" : "px-3 py-1.5 text-sm"} ${
                low ? "bg-amber-50 text-amber-900 ring-amber-300" : "bg-[#EEF6F0] text-[#1F5132] ring-[#B9DCC4]"
              }`}
            >
              <Clock className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} aria-hidden />
              {compact ? `Totes held · ${clock(secs)}` : `Totes held for you · ${clock(secs)}`}
            </span>
          )}
        />
      )
    ) : null;
  const button = (extra: string) => (
    <button
      type="submit"
      form="booking"
      disabled={busy || holding || previewOnly}
      className={`flex min-h-14 items-center justify-center gap-2 rounded-[var(--r-btn)] px-6 text-lg font-extrabold ring-1 ring-black/10 transition hover:brightness-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--deep)] disabled:opacity-60 ${extra}`}
      style={{ background: "var(--brand)", color: "var(--brand-ink)" }}
    >
      {busy && <Loader2 className="h-5 w-5 animate-spin" />}
      {action}
    </button>
  );

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_340px] lg:items-start">
      <form id="booking" onSubmit={submit} className="min-w-0 space-y-10">
        {returnNote && (
          <p className="rounded-[var(--r)] bg-amber-50 p-4 font-semibold text-amber-900 ring-1 ring-amber-200" role="status">
            {returnNote}
          </p>
        )}

        <section aria-labelledby="pick-totes">
          <h2 id="pick-totes" className={h2}>
            How many totes?
          </h2>
          <div className="mt-4 overflow-hidden rounded-[var(--r)] bg-white ring-1 ring-[var(--line)]" role="radiogroup" aria-labelledby="pick-totes">
            {packages.map((p) => {
              const on = p.id === pkg.id;
              const from = Math.min(...p.pricing_tiers.map((t) => t.price_cents));
              // One line each; the one they pick opens up with what's in it
              return (
                <button
                  type="button"
                  role="radio"
                  aria-checked={on}
                  key={p.id}
                  onClick={() => pick(p)}
                  className={`block w-full border-t border-[var(--line)] px-4 py-4 text-left first:border-t-0 focus:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[var(--deep)] sm:px-5 ${
                    on ? "bg-[var(--ground)] text-[var(--ground-ink)]" : "hover:bg-[var(--page)]"
                  }`}
                >
                  <span className="flex items-center gap-3 sm:gap-4">
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-current" : "border-[#8593A6]"}`} aria-hidden>
                      {on && <span className="h-3 w-3 rounded-full bg-current" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="text-xl font-extrabold leading-tight">{p.name}</span>
                        {p.featured && (
                          <span className="rounded-[var(--r-btn)] px-2.5 py-0.5 text-sm font-extrabold" style={{ background: "var(--brand)", color: "var(--brand-ink)" }}>
                            {pickLabel}
                          </span>
                        )}
                      </span>
                      <span className={`block ${on ? "" : "text-[#3F5068]"}`}>{p.tote_count} totes</span>
                    </span>
                    <span className="shrink-0 text-right">
                      {p.pricing_tiers.length > 1 && <span className="block text-sm leading-tight">from</span>}
                      <span className="block text-[28px] leading-none tabular-nums sm:text-[32px]" style={DISPLAY}>
                        {formatCents(from)}
                      </span>
                    </span>
                  </span>
                  {on && (
                    <span className="mt-4 grid gap-4 sm:grid-cols-[1fr_230px] sm:items-end sm:pl-10">
                      <span className="block">
                        {p.features?.length > 0 ? (
                          <span className="grid gap-1.5">
                            {p.features.map((f) => (
                              <span key={f} className="flex items-start gap-2 leading-snug">
                                <Check className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={3} aria-hidden /> {f}
                              </span>
                            ))}
                          </span>
                        ) : (
                          p.description && <span className="block leading-snug">{p.description}</span>
                        )}
                      </span>
                      <span className="block rounded-[var(--r-in)] bg-white p-3">
                        <ToteGrid count={p.tote_count} lid={lid} className="w-full" />
                      </span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="when">
          <h2 id="when" className={h2}>
            For how long?
          </h2>
          <div className="mt-4 inline-flex rounded-[var(--r-in)] bg-white p-1 ring-1 ring-[var(--line)]" role="radiogroup" aria-labelledby="when">
            {pkg.pricing_tiers.map((t) => {
              const on = t.duration_days === tier.duration_days;
              return (
                <button
                  type="button"
                  role="radio"
                  aria-checked={on}
                  key={t.duration_days}
                  onClick={() => setDays(t.duration_days)}
                  className={`min-h-12 rounded-lg px-4 text-left leading-tight transition focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--deep)] sm:px-5 ${
                    on ? "bg-[var(--deep)] text-white" : "text-[#0E1A2B] hover:bg-[var(--page)]"
                  }`}
                >
                  <span className="block font-extrabold">{span(t.duration_days)}</span>
                  <span className={`block text-sm ${on ? "text-[#C3CEDD]" : "text-[#56657B]"}`}>{formatCents(t.price_cents)}</span>
                </button>
              );
            })}
          </div>
        </section>

        {extras.length > 0 && (
          <section aria-labelledby="extras">
            <h2 id="extras" className={h2}>
              Anything extra? <span className="font-sans text-lg font-semibold text-[#56657B]">Optional</span>
            </h2>
            <ul className="mt-4 divide-y divide-[var(--line)] rounded-[var(--r)] bg-white ring-1 ring-[var(--line)]">
              {extras.map((x) => {
                const q = Math.min(x.max_qty, picks[x.id] ?? 0);
                const what = [x.adds_days ? `adds ${span(x.adds_days)}` : "", x.adds_totes ? `adds ${x.adds_totes} ${x.adds_totes === 1 ? "tote" : "totes"}` : ""].filter(Boolean).join(", ");
                return (
                  <li key={x.id} className="flex items-center gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-extrabold">{x.name}</p>
                      <p className="text-[15px] text-[#3F5068]">
                        {formatCents(x.price_cents)}
                        {x.max_qty > 1 ? " each" : ""}
                        {what ? `, ${what}` : ""}
                      </p>
                    </div>
                    {x.max_qty === 1 ? (
                      <button
                        type="button"
                        aria-pressed={q === 1}
                        onClick={() => setQty(x, q ? 0 : 1)}
                        className={`flex min-h-11 items-center gap-1.5 rounded-[var(--r-btn)] px-4 font-bold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--deep)] ${
                          q ? "bg-[var(--deep)] text-white" : "bg-[var(--page)] text-[#0E1A2B] hover:bg-[#E6EAF0]"
                        }`}
                      >
                        {q ? <Check className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />} {q ? "Added" : "Add"}
                        <span className="sr-only"> {x.name}</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1" role="group" aria-label={`${x.name} quantity`}>
                        <button
                          type="button"
                          onClick={() => setQty(x, q - 1)}
                          disabled={q === 0}
                          aria-label={`One less ${x.name}`}
                          className="flex h-11 w-11 items-center justify-center rounded-[var(--r-btn)] bg-[var(--page)] hover:bg-[#E6EAF0] disabled:opacity-40"
                        >
                          <Minus className="h-4 w-4" aria-hidden />
                        </button>
                        <span className="w-8 text-center text-lg font-extrabold tabular-nums" aria-live="polite">
                          {q}
                        </span>
                        <button
                          type="button"
                          onClick={() => setQty(x, q + 1)}
                          disabled={q >= x.max_qty}
                          aria-label={`One more ${x.name}`}
                          className="flex h-11 w-11 items-center justify-center rounded-[var(--r-btn)] bg-[var(--page)] hover:bg-[#E6EAF0] disabled:opacity-40"
                        >
                          <Plus className="h-4 w-4" aria-hidden />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <section aria-labelledby="dropoff" ref={dateRef} className="scroll-mt-6">
          <h2 id="dropoff" className={h2}>
            When should we drop them off?
          </h2>
          <p className="mt-1 text-[#56657B]">Pickup is {span(priced.days)} later.</p>
          <div className="mt-4">
            {earliest ? (
              <DropoffCalendar
                value={date}
                onChange={chooseDate}
                earliest={earliest}
                durationDays={priced.days}
                closedWeekdays={schedule.closedWeekdays}
                blocks={schedule.blocks}
                full={full}
              />
            ) : (
              <div className="h-[360px] max-w-sm rounded-[var(--r)] bg-white ring-1 ring-[var(--line)]" aria-hidden />
            )}
          </div>
          {dateError && (
            <p className="mt-3 max-w-xl rounded-[var(--r-in)] bg-red-50 p-3 font-semibold text-red-700 ring-1 ring-red-200" role="alert">
              {dateError}
            </p>
          )}
          {date && !dateError && (
            <div className="mt-3 max-w-xl rounded-[var(--r)] bg-white p-4 ring-1 ring-[var(--line)]" aria-live="polite">
              <p className="font-bold">
                Drop-off {nice(date)}, pickup {nice(pickupDate)}
                {holding && <Loader2 className="ml-2 inline h-4 w-4 animate-spin align-[-2px]" aria-label="Checking" />}
              </p>
              {request && (
                <p className="mt-2 rounded-[var(--r-in)] bg-amber-50 p-3 text-[15px] text-amber-900 ring-1 ring-amber-200">
                  <strong>These dates are busy, but you can still book.</strong> {businessName} has{" "}
                  {request.dollies ? "its dollies out on some of those days" : request.free > 0 ? `${request.free} totes free on some of those days` : "its totes out on some of those days"}, so your booking goes in as a request. They&apos;ll
                  confirm your {request.dollies ? "order" : `${priced.totes} totes`} and email you a link to pay. No charge until then.
                </p>
              )}
              {held && !expired && (
                <HoldCountdown
                  held={held}
                  onExpire={onExpire}
                  render={(secs, low) => (
                    <p className={`mt-1 text-[15px] ${low ? "font-semibold text-amber-800" : "text-[#3F5068]"}`}>
                      <Clock className="mr-1 inline h-4 w-4 align-[-3px]" aria-hidden />
                      We&apos;re holding {priced.totes} totes for these dates while you finish booking:{" "}
                      <span className="font-bold tabular-nums">{clock(secs)}</span> left.
                    </p>
                  )}
                />
              )}
              {held && expired && (
                <p className="mt-1 text-[15px] text-[#3F5068]">
                  Your hold ended. You can still book if the totes are free, or{" "}
                  <button type="button" onClick={() => placeHold(date)} className="font-semibold text-[#0E1A2B] underline underline-offset-4">
                    hold them again
                  </button>
                  .
                </p>
              )}
            </div>
          )}
        </section>

        <section aria-labelledby="who">
          <h2 id="who" className={h2}>
            Who&apos;s booking?
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label>
              <span className={label}>Full name</span>
              <input className={field} required value={form.name} onChange={set("name")} autoComplete="name" />
            </label>
            <label>
              <span className={label}>Email</span>
              <input className={field} type="email" required value={form.email} onChange={set("email")} autoComplete="email" inputMode="email" />
            </label>
          </div>
          {askZip && (
            <div className="mt-4">
              <label className="block max-w-[14rem]">
                <span className={label}>Delivery ZIP code</span>
                <input
                  className={field}
                  required
                  inputMode="numeric"
                  maxLength={5}
                  value={zip}
                  onChange={(e) => setZip(e.target.value.replace(/\D/g, "").slice(0, 5))}
                  autoComplete="postal-code"
                  aria-describedby="zip-note"
                  aria-invalid={!!zipError}
                />
              </label>
              <p id="zip-note" className={`mt-2 text-[15px] ${zipError ? "font-semibold text-[#B42318]" : "text-[#56657B]"}`} role={zipError ? "alert" : undefined}>
                {zipError
                  ? zipError
                  : zipFee
                    ? zipFee.feeCents > 0
                      ? `${zipFee.label}: ${formatCents(zipFee.feeCents)}, added to your total.`
                      : "Free delivery to this ZIP."
                    : distanceFeeSummary(distanceFees, formatCents)}
              </p>
            </div>
          )}
          <p className="mt-3 text-[#56657B]">Your {askZip ? "street address" : "address"} and phone come next, from a link we email you.</p>
        </section>

        {hasDiscounts && !previewOnly && (
          <div>
            {applied ? (
              <p className="flex flex-wrap items-center gap-2 font-semibold" role="status">
                <Tag className="h-4 w-4" aria-hidden />
                <span>
                  {applied.code}: {applied.label}
                  {offCents > 0 && <span className="text-[#3F5068]"> (−{formatCents(offCents)})</span>}
                </span>
                <button type="button" onClick={() => { setApplied(null); setCode(""); }} className="flex items-center gap-1 text-sm text-[#56657B] underline underline-offset-4">
                  <X className="h-3.5 w-3.5" aria-hidden /> Remove
                </button>
              </p>
            ) : codeOpen ? (
              <div className="flex max-w-sm gap-2">
                <label className="min-w-0 flex-1">
                  <span className="sr-only">Discount code</span>
                  <input
                    className={`${field} uppercase`}
                    value={code}
                    onChange={(e) => { setCode(e.target.value); setCodeError(""); }}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } }}
                    placeholder="Discount code"
                    autoComplete="off"
                    autoFocus
                    maxLength={30}
                  />
                </label>
                <button type="button" onClick={apply} disabled={codeBusy || !code.trim()} className="flex items-center gap-2 rounded-[var(--r-btn)] bg-[var(--deep)] px-5 font-bold text-white disabled:opacity-50">
                  {codeBusy && <Loader2 className="h-4 w-4 animate-spin" />} Apply
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setCodeOpen(true)} className="flex items-center gap-1.5 font-semibold underline underline-offset-4">
                <Tag className="h-4 w-4" aria-hidden /> Have a discount code?
              </button>
            )}
            {codeError && (
              <p className="mt-2 text-sm font-semibold text-red-700" role="alert">
                {codeError}
              </p>
            )}
          </div>
        )}

        <section aria-label="Rental agreement">
          <label className="flex cursor-pointer items-start gap-3 rounded-[var(--r)] bg-white p-4 ring-1 ring-[var(--line)] sm:p-5">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--deep)]" required />
            <span>
              <span className="block font-bold">I agree to the {businessName} rental agreement.</span>
              <span className="block text-[15px] text-[#3F5068]">My name above is my signature. You&apos;ll get a signed copy by email.</span>
            </span>
          </label>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 px-1 text-sm font-semibold">
            <button type="button" onClick={() => setReadAgreement((v) => !v)} aria-expanded={readAgreement} aria-controls="agreement-text" className="flex items-center gap-1 underline underline-offset-4">
              {readAgreement ? "Hide the agreement" : "Read the agreement"}
              <ChevronDown className={`h-4 w-4 transition ${readAgreement ? "rotate-180" : ""}`} aria-hidden />
            </button>
            <a href={`${base}/agreement${previewQuery}`} target="_blank" rel="noopener" className="flex items-center gap-1 text-[#56657B] underline underline-offset-4">
              Open in a new tab <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
          </div>
          {readAgreement && (
            <div
              id="agreement-text"
              className="mt-3 max-h-80 overflow-y-auto rounded-[var(--r)] bg-white p-5 ring-1 ring-[var(--line)] focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--deep)]"
              tabIndex={0}
              role="region"
              aria-label={agreement.title}
            >
              <AgreementView doc={agreement} compact />
            </div>
          )}

          <p className="mt-4 text-[#56657B] lg:hidden">{fine}</p>
          {error && (
            <p className="mt-4 rounded-[var(--r-in)] bg-red-50 p-3 font-semibold text-red-700 ring-1 ring-red-200 lg:hidden" role="alert">
              {error}
            </p>
          )}
        </section>
      </form>

      {/* Desktop: the order, always in view */}
      <aside className="sticky top-6 hidden rounded-[var(--r)] bg-white p-6 ring-1 ring-[var(--line)] lg:block" aria-label="Your booking">
        <ToteGrid count={priced.totes} lid={lid} className="w-full" />
        <p className="mt-5 text-lg font-extrabold">{pkg.name}</p>
        <p className="text-[#3F5068]">
          {priced.totes} totes for {span(priced.days)}
        </p>
        {date && (
          <p className="mt-1 text-[15px] font-semibold">
            {nice(date)} to {nice(pickupDate)}
          </p>
        )}
        {(priced.lines.length > 0 || offCents > 0 || (zipFee?.feeCents ?? 0) > 0) && (
          <dl className="mt-4 space-y-1 border-t border-[var(--line)] pt-4 text-[15px]">
            <div className="flex justify-between gap-3">
              <dt className="text-[#3F5068]">
                {pkg.name}, {span(tier.duration_days)}
              </dt>
              <dd className="tabular-nums">{formatCents(tier.price_cents)}</dd>
            </div>
            {priced.lines.map((l) => (
              <div key={l.id} className="flex justify-between gap-3">
                <dt className="text-[#3F5068]">
                  {l.name}
                  {l.qty > 1 ? ` × ${l.qty}` : ""}
                </dt>
                <dd className="tabular-nums">{formatCents(l.unit_cents * l.qty)}</dd>
              </div>
            ))}
            {offCents > 0 && (
              <div className="flex justify-between gap-3 font-semibold">
                <dt>{applied!.code}</dt>
                <dd className="tabular-nums">−{formatCents(offCents)}</dd>
              </div>
            )}
            {zipFee && zipFee.feeCents > 0 && (
              <div className="flex justify-between gap-3">
                <dt className="text-[#3F5068]">{zipFee.label}</dt>
                <dd className="tabular-nums">{formatCents(zipFee.feeCents)}</dd>
              </div>
            )}
          </dl>
        )}
        <p className="mt-4 border-t border-[var(--line)] pt-4 text-[46px] leading-none tabular-nums font-[number:var(--display-w)] [font-family:var(--display)]">{formatCents(totalCents)}</p>
        {held && date && <div className="mt-4">{holdBadge(false)}</div>}
        {button("mt-4 w-full")}
        <p className="mt-3 text-sm leading-relaxed text-[#56657B]">{fine}</p>
        {error && (
          <p className="mt-3 rounded-[var(--r-in)] bg-red-50 p-3 text-sm font-semibold text-red-700 ring-1 ring-red-200" role="alert">
            {error}
          </p>
        )}
      </aside>

      {/* Phones: price and button pinned to the bottom */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--line)] bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <div className="min-w-0 flex-1">
            {held && date ? <div className="mb-0.5 flex">{holdBadge(true)}</div> : <p className="truncate text-sm text-[#56657B]">{summary}</p>}
            <p className="text-2xl font-extrabold leading-tight tabular-nums">{formatCents(totalCents)}</p>
          </div>
          {button("shrink-0 px-5 text-base")}
        </div>
      </div>
    </div>
  );
}
