"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ImagePlus, Loader2, MailCheck } from "lucide-react";
import { readPackShots, readPackSite, requestLeadPack } from "@/app/actions/pack-request";
import type { SnapshotFacts } from "@/lib/lead-research";
import { readEntry, type PackOutcome } from "@/lib/pack-entry";
import { trackFunnel } from "@/lib/rentals-funnel-client";
import { shrinkShot } from "@/lib/shrink-shot";

// The free lead pack form: a website, a screenshot or a name, then a check of
// what we read, then their email. The link is only ever sent to that email.

type Facts = Pick<SnapshotFacts, "name" | "area" | "website" | "instagram"> & { shown: SnapshotFacts | null };
type Step = "ask" | "check" | "done";

const LOOKING = ["real estate teams", "home organizers and stagers", "apartment communities", "movers and remodelers"];
const field = "block h-14 w-full min-w-0 rounded-xl border-2 border-[#C9D3E0] bg-white px-4 text-lg font-semibold text-[#0E1A2B] placeholder:font-normal placeholder:text-[#6B7A8F] focus:border-[#0E1A2B] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/60";
const main = "flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#0E1A2B] px-5 text-center text-xl font-extrabold text-white hover:bg-[#1B2D48] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E] disabled:opacity-70";
const quiet = "inline-flex min-h-11 items-center gap-2 rounded-lg text-base font-bold text-[#0E1A2B] underline underline-offset-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]";

export default function PackMaker() {
  const [step, setStep] = useState<Step>("ask");
  const [entry, setEntry] = useState("");
  const [facts, setFacts] = useState<Facts>({ name: "", area: "", website: null, instagram: null, shown: null });
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<"site" | "shot" | "pack" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Exclude<PackOutcome, { state: "error" }> | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  // A new step: keyboard and screen readers start at its heading
  useEffect(() => {
    if (moved.current) heading.current?.focus({ preventScroll: true });
    moved.current = true;
  }, [step]);

  const check = (f: Partial<Facts>, say: string | null = null) => {
    setFacts({ name: "", area: "", website: null, instagram: null, shown: null, ...f });
    setNote(say);
    setError(null);
    setStep("check");
  };

  const readSite = async () => {
    setError(null);
    const e = readEntry(entry);
    if (!e) return setError("Add your website or business name, or use a screenshot.");
    trackFunnel("rentals_cta_click", `pack-${e.kind}`);
    if (e.kind === "ours") return setError("That's a Storage Network site already. Sign in to see your leads.");
    if (e.kind === "name") return check({ name: e.name });
    if (e.kind === "instagram") return check({ instagram: e.handle }, "We can't open Instagram pages, so fill these in.");
    if (e.kind === "social") return setError("We can't open that page. Use a screenshot of it, or type your business name.");
    setBusy("site");
    const r = await readPackSite(e.url).catch(() => ({ ok: false as const, error: "That didn't go through. Try again." }));
    setBusy(null);
    if (!r.ok) return setError(r.error);
    check({ ...r.facts, website: r.facts.website ?? e.url }, r.facts.name && r.facts.area ? null : "We couldn't read everything on your site, so fill in the rest.");
  };

  const readShots = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    setBusy("shot");
    trackFunnel("rentals_cta_click", "pack-shot");
    try {
      const shots = await Promise.all([...files].slice(0, 3).map(shrinkShot));
      const r = await readPackShots(shots.map(({ mime, data }) => ({ mime, data })));
      if (r.ok) check({ ...r.facts, shown: r.facts }, r.facts.area ? null : "We couldn't see where you are, so add your city.");
      else setError(r.error);
    } catch {
      setError("We couldn't open that image. Try a PNG or JPG.");
    }
    setBusy(null);
  };

  const send = async () => {
    setError(null);
    setBusy("pack");
    trackFunnel("rentals_cta_click", "pack-email");
    const r = await requestLeadPack({ ...facts, email }).catch(() => ({ state: "error" as const, error: "The connection dropped. If your pack was started, it's still on its way to your email." }));
    setBusy(null);
    if (r.state === "error") return setError(r.error);
    trackFunnel("rentals_cta_click", `pack-${r.state}`);
    setOutcome(r);
    setStep("done");
  };

  const oops = error && (
    <p role="alert" className="mt-3 rounded-xl bg-[#FDECEA] px-4 py-3 text-base font-semibold leading-snug text-[#8A1C12]">
      {error}
    </p>
  );
  const title = "text-[26px] font-extrabold leading-tight tracking-tight focus:outline-none";

  return (
    <div id="pack" className="scroll-mt-4 rounded-3xl bg-white p-5 text-[#0E1A2B] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)] sm:p-7">
      {step === "ask" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) readSite();
          }}
        >
          <h2 ref={heading} tabIndex={-1} className={title}>
            Get your free lead pack
          </h2>
          <label htmlFor="pack-entry" className="mb-1.5 mt-4 block text-base font-bold">
            Your website or business name
          </label>
          <input id="pack-entry" className={field} value={entry} onChange={(e) => setEntry(e.target.value)} placeholder="yourtotes.com" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go" />
          <button className={`${main} mt-3`} disabled={!!busy}>
            {busy === "site" ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden /> Reading your website
              </>
            ) : (
              <>
                Find my leads <ArrowRight className="h-5 w-5" aria-hidden />
              </>
            )}
          </button>
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="hidden"
            aria-label="Screenshot of your business"
            onChange={(e) => {
              readShots(e.target.files);
              e.target.value = "";
            }}
          />
          <button type="button" disabled={!!busy} onClick={() => file.current?.click()} className="mt-3 flex min-h-14 w-full items-center justify-center gap-2 rounded-xl px-4 text-lg font-bold ring-2 ring-inset ring-[#C9D3E0] hover:ring-[#0E1A2B] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]">
            {busy === "shot" ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden /> Reading your screenshot
              </>
            ) : (
              <>
                <ImagePlus className="h-5 w-5" aria-hidden /> Use a screenshot instead
              </>
            )}
          </button>
          {oops}
          <p className="mt-3 text-base leading-snug text-[#56657B]">Your Instagram, Facebook or Google page works for the screenshot. One free pack per business, with no card and nothing to sign up for.</p>
        </form>
      )}

      {step === "check" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) send();
          }}
        >
          <h2 ref={heading} tabIndex={-1} className={title}>
            {busy === "pack" ? "Building your lead pack" : facts.name && facts.area ? "Is this you?" : "Tell us who it's for"}
          </h2>
          {busy === "pack" ? (
            <Working area={facts.area} email={email} />
          ) : (
            <>
              {note && <p className="mt-2 text-base leading-snug text-[#3F5068]">{note}</p>}
              <label htmlFor="pack-name" className="mb-1.5 mt-4 block text-base font-bold">
                Business name
              </label>
              <input id="pack-name" className={field} value={facts.name} onChange={(e) => setFacts({ ...facts, name: e.target.value })} maxLength={80} required autoComplete="organization" />
              <label htmlFor="pack-area" className="mb-1.5 mt-3 block text-base font-bold">
                City and state, or ZIP code
              </label>
              <input id="pack-area" className={field} value={facts.area} onChange={(e) => setFacts({ ...facts, area: e.target.value })} placeholder="Mesa, AZ" maxLength={80} required />
              <label htmlFor="pack-email" className="mb-1.5 mt-3 block text-base font-bold">
                Where should we send it?
              </label>
              <input id="pack-email" type="email" inputMode="email" autoComplete="email" className={field} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@yourtotes.com" maxLength={200} required />
              <button className={`${main} mt-4`}>Email me my lead pack</button>
              {oops}
              <p className="mt-3 text-base leading-snug text-[#56657B]">We&apos;ll email your link, and may follow up about it. You can opt out any time.</p>
              <button type="button" onClick={() => { setError(null); setStep("ask"); }} className={quiet}>
                Start over
              </button>
            </>
          )}
        </form>
      )}

      {step === "done" && outcome && (
        <div role="status">
          {(outcome.state === "sent" || outcome.state === "again" || outcome.state === "later") && (
            <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFC42E]">
              <MailCheck className="h-7 w-7" aria-hidden />
            </span>
          )}
          <h2 ref={heading} tabIndex={-1} className={`${title} [overflow-wrap:anywhere]`}>
            {outcome.state === "sent" && `Check your email. ${outcome.leads} leads are waiting.`}
            {outcome.state === "again" && `You already have a lead pack for ${outcome.business}.`}
            {outcome.state === "used" && (outcome.who === "business" ? "This business has had its free lead pack." : "You've had your free lead packs.")}
            {outcome.state === "later" && "Your lead pack is on its way."}
            {outcome.state === "member" && "You're already on Storage Network."}
            {outcome.state === "taken" && `We already work with a tote rental business in ${outcome.area}.`}
            {outcome.state === "talking" && "We already have a pack for this business."}
          </h2>
          <p className="mt-3 text-lg leading-snug text-[#3F5068] [overflow-wrap:anywhere]">
            {outcome.state === "sent" && (
              <>
                We sent the link to <strong className="text-[#0E1A2B]">{email}</strong>.{outcome.withContact ? ` ${outcome.withContact} of them have a phone number or email you can use today.` : ""} Not there in a few minutes? Look in spam.
              </>
            )}
            {outcome.state === "again" && (
              <>
                We sent the same link to <strong className="text-[#0E1A2B]">{email}</strong>. It&apos;s one free pack per business, so the leads haven&apos;t changed.
              </>
            )}
            {outcome.state === "used" && "It's one each, so we don't make new ones. With MAX with Marketing, we look for new people near you every day and talk with them for you."}
            {outcome.state === "later" && (
              <>
                It&apos;s taking longer than usual. We&apos;ll send the link to <strong className="text-[#0E1A2B]">{email}</strong> as soon as it&apos;s built. You can close this page.
              </>
            )}
            {outcome.state === "member" && "This business is on our platform, and your leads are in your dashboard."}
            {outcome.state === "taken" && "So we don't hand out free lead lists there. You can still run your own booking site with us."}
            {outcome.state === "talking" && "We've let our team know you asked, and we'll reply by email."}
          </p>
          {outcome.state === "member" ? (
            <Link href="/login?redirect=/rentals/dashboard" className={`${main} mt-5`}>
              Sign in
            </Link>
          ) : (
            <a href="#max" className={`${main} mt-5`}>
              {outcome.state === "used" ? "See MAX with Marketing" : outcome.state === "taken" ? "See what we do" : "See how we do it for you"}
            </a>
          )}
          {(outcome.state === "sent" || outcome.state === "later") && (
            <button type="button" onClick={() => setStep("check")} className={`${quiet} mt-2`}>
              Send it to a different email
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** While it builds (under a minute): what we're looking for, one at a time */
function Working({ area, email }: { area: string; email: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % LOOKING.length), 4000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="mt-5">
      <div role="status" className="flex items-center gap-4 rounded-2xl bg-[#F2F4F7] p-4">
        <Loader2 className="h-8 w-8 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
        <p className="text-lg font-bold leading-snug">
          Looking for {LOOKING[i]} around {area.split(",")[0] || "you"}
        </p>
      </div>
      <p className="mt-4 text-lg leading-snug text-[#3F5068] [overflow-wrap:anywhere]">
        This usually takes under a minute, because we check every website. If you leave, we&apos;ll still send it to <strong className="text-[#0E1A2B]">{email}</strong>.
      </p>
    </div>
  );
}
