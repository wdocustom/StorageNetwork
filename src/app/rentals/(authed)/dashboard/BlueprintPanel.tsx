"use client";

// The Business Blueprint: the dashboard's Blueprint tab, and /blueprint/play
// for people who bought it on its own. Locked, it's the offer ($59; free for
// tote rental businesses for a limited time). Unlocked, it's the playbook:
// 13 levels, a step at a time, each with links to local resources. It opens
// on the one step to do next; each level has its own page (#l-<id>). Every
// step done stacks a tote on the pyramid; finishing a level earns a rank.

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, ChevronRight, ExternalLink, Loader2, MapPin, LockOpen } from "lucide-react";
import { claimBlueprint, getMyBlueprint, setBlueprintPlace, setBlueprintStep, startBlueprintCheckout, type BlueprintState } from "@/app/actions/tote-blueprint";
import {
  BLUEPRINT,
  BLUEPRINT_FREE_UNTIL_LABEL,
  BLUEPRINT_PRICE_CENTS,
  BLUEPRINT_STEPS,
  STEP_CHEERS,
  doneSteps,
  paybackRentals,
  rankFor,
  stepLinks,
  stepsLeft,
  type BlueprintLevel,
  type BlueprintPlace,
  type BlueprintStep,
} from "@/lib/tote-blueprint";
import { US_STATES } from "@/lib/tote-agreement";
import { formatCents } from "@/lib/tote-business";
import Pyramid from "@/components/tote-blueprint/Pyramid";
import EmbeddedCheckoutPanel from "@/components/payments/EmbeddedCheckoutPanel";
import { AreaBar, Spinner, groupTitle, list, row, usePlace } from "./area-ui";

type Go = NonNullable<BlueprintStep["go"]>;

const TOTAL = BLUEPRINT_STEPS.length;

// ── Locked: the offer ────────────────────────────────────────────────────

function Offer({ state, onUnlocked, lid }: { state: BlueprintState; onUnlocked: () => void; lid: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const free = state.freeNow;
  const unlock = async () => {
    setBusy(true);
    setError("");
    if (free) {
      const r = await claimBlueprint().catch(() => ({ ok: false as const, error: "Something went wrong." }));
      setBusy(false);
      if (!r.ok) return setError(r.error);
      return onUnlocked();
    }
    const r = await startBlueprintCheckout().catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if ("owned" in r) return onUnlocked();
    setSecret(r.clientSecret);
  };
  return (
    <section className="overflow-hidden rounded-2xl border border-yellow-400/40 bg-[#0E1A2B]" aria-labelledby="bp-offer">
      <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_340px] lg:items-center">
        <div>
          <h2 id="bp-offer" className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            The Business Blueprint
          </h2>
          <p className="mt-3 max-w-xl text-lg leading-relaxed text-slate-300">
            {BLUEPRINT.length} levels, from Empty Tote to Warehouse Buffett. Check off each step, open the local resources for it, and watch your business stack up.
          </p>
          <div className="mt-6 flex flex-wrap items-end gap-x-4 gap-y-1">
            {free && (
              <s className="text-3xl font-bold text-slate-500" aria-label={`was ${formatCents(BLUEPRINT_PRICE_CENTS)}`}>
                {formatCents(BLUEPRINT_PRICE_CENTS)}
              </s>
            )}
            <span className="text-5xl font-black leading-none text-yellow-400">{free ? "FREE" : formatCents(BLUEPRINT_PRICE_CENTS)}</span>
          </div>
          {free ? (
            <p className="mt-2 max-w-xl text-slate-300">
              For tote rental businesses, through {BLUEPRINT_FREE_UNTIL_LABEL}. We believe in your business, so we&apos;ll do what we can to help you succeed.
            </p>
          ) : (
            <p className="mt-2 max-w-xl text-slate-300">One payment. Yours to keep.</p>
          )}
          <button
            type="button"
            onClick={unlock}
            disabled={busy}
            className="mt-6 flex min-h-14 items-center gap-2 rounded-xl bg-yellow-400 px-7 text-lg font-extrabold text-slate-950 hover:bg-yellow-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-400/40 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <LockOpen className="h-5 w-5" />} {free ? "Unlock my Blueprint" : `Get the Blueprint for ${formatCents(BLUEPRINT_PRICE_CENTS)}`}
          </button>
          {error && (
            <p className="mt-2 text-sm text-red-400" role="alert">
              {error}
            </p>
          )}
        </div>
        <div>
          <Pyramid filled={21} lid={lid} />
          <p className="mt-2 text-center text-sm text-slate-400">One tote for every step you finish.</p>
        </div>
      </div>
      <ol className="grid gap-x-6 gap-y-2 border-t border-slate-800 p-6 text-sm text-slate-300 sm:grid-cols-2 sm:p-8 lg:grid-cols-3">
        {BLUEPRINT.map((l, i) => (
          <li key={l.id} className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs font-extrabold text-slate-400">{i + 1}</span>
            {l.title}
          </li>
        ))}
      </ol>
      {secret && <EmbeddedCheckoutPanel clientSecret={secret} onClose={() => setSecret(null)} />}
    </section>
  );
}

// ── Where they're starting ──────────────────────────────────────────────

function PlaceCard({ place, onSaved }: { place: BlueprintPlace; onSaved: (p: BlueprintPlace) => void }) {
  const [f, setF] = useState({ city: place.city ?? "", state: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await setBlueprintPlace(f).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onSaved(r.place);
  };
  const box = "rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-base text-white outline-none focus:border-yellow-400";
  return (
    <form onSubmit={save} className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:flex-row sm:items-end">
      <div className="flex items-start gap-3 sm:flex-1">
        <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-yellow-400" aria-hidden />
        <div>
          <p className="font-extrabold">Where are you starting?</p>
          <p className="text-sm text-slate-400">We&apos;ll point each step at your state&apos;s offices and the businesses near you.</p>
        </div>
      </div>
      <input className={`${box} sm:w-40`} placeholder="City" aria-label="City" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} required maxLength={60} />
      <select className={box} aria-label="State" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} required>
        <option value="">State</option>
        {Object.entries(US_STATES).map(([code, name]) => (
          <option key={code} value={code}>
            {code === "DC" ? "District of Columbia" : name}
          </option>
        ))}
      </select>
      <button type="submit" disabled={busy} className="flex items-center justify-center gap-2 rounded-lg bg-yellow-400 px-4 py-2.5 text-sm font-extrabold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
      </button>
      {error && (
        <p className="text-sm text-red-400 sm:basis-full" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

// ── Unlocked: the playbook ───────────────────────────────────────────────

function Payback() {
  const [f, setF] = useState({ cost: "15", price: "129", totes: "30" });
  const cents = (v: string) => Math.round(Number(v || 0) * 100);
  const n = paybackRentals(cents(f.cost), cents(f.price), Number(f.totes || 0));
  const per = Number(f.totes) > 0 ? cents(f.price) / Number(f.totes) : 0;
  const box = "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-base text-white outline-none focus:border-yellow-400";
  return (
    <div className="mt-3 rounded-xl bg-slate-950/60 p-3">
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["cost", "One tote costs ($)"],
            ["price", "A package ($)"],
            ["totes", "Totes in it"],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="text-xs font-bold text-slate-400">
            {label}
            <input className={`${box} mt-1`} inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/[^\d.]/g, "") })} />
          </label>
        ))}
      </div>
      <p className="mt-3 text-sm text-slate-300" aria-live="polite">
        {n ? (
          <>
            Each tote earns <strong className="text-white">{formatCents(Math.round(per))}</strong> a rental. It pays for itself after{" "}
            <strong className="text-yellow-400">
              {n} rental{n === 1 ? "" : "s"}
            </strong>
            .
          </>
        ) : (
          "Fill in all three to see your payback."
        )}
      </p>
    </div>
  );
}

/** Why, how, where to get help, and the button into the dashboard */
function StepBody({ step, place, onGo, done }: { step: BlueprintStep; place: BlueprintPlace; onGo?: (go: Go) => void; done: boolean }) {
  const { links, needPlace } = stepLinks(step, place);
  return (
    <>
      <p className="text-slate-200">{step.why}</p>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-slate-300 marker:text-slate-600">
        {step.how.map((h) => (
          <li key={h}>{h}</li>
        ))}
      </ul>
      {step.tool === "payback" && <Payback />}
      {links.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Helpful links">
          {links.map((l) => (
            <li key={l.url}>
              <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-slate-800 px-3 text-sm font-semibold hover:bg-slate-700">
                {l.local && <MapPin className="h-3.5 w-3.5 shrink-0 text-yellow-400" aria-hidden />}
                {l.label}
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {needPlace > 0 && (
        <p className="mt-2 text-sm text-slate-400">
          Add your city and state to see {needPlace} local {needPlace === 1 ? "link" : "links"}.
        </p>
      )}
      {step.go && !done && onGo && (
        <button type="button" onClick={() => onGo(step.go!)} className={`mt-4 min-h-12 w-full rounded-xl px-4 text-sm font-bold sm:w-auto ${step.auto ? "bg-yellow-400 text-slate-950 hover:bg-yellow-300" : "bg-slate-800 text-white hover:bg-slate-700"}`}>
          {step.go.label}
        </button>
      )}
      {step.go && !onGo && (
        <Link href="/rentals" className="mt-3 inline-flex min-h-11 items-center text-sm font-bold text-yellow-400 hover:underline">
          Storage Network does this for you
        </Link>
      )}
    </>
  );
}

function StepRow({
  step,
  done,
  open,
  auto,
  place,
  onToggle,
  onOpen,
  onGo,
}: {
  step: BlueprintStep;
  done: boolean;
  open: boolean;
  /** Checked by the dashboard (only with a business) */
  auto: boolean;
  place: BlueprintPlace;
  onToggle: () => void;
  onOpen: () => void;
  onGo?: (go: Go) => void;
}) {
  return (
    <li>
      <div className="flex min-h-14 items-center gap-3 px-3.5 py-2">
        {auto ? (
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${done ? "bg-yellow-400 text-slate-950" : "border-2 border-dashed border-slate-600"}`}
            title={done ? "Done: checked automatically" : "Checks itself off when you do it"}
          >
            {done && <Check className="h-5 w-5" strokeWidth={3} />}
            <span className="sr-only">{done ? "Done" : "Not done yet"}</span>
          </span>
        ) : (
          <button
            type="button"
            role="checkbox"
            aria-checked={done}
            aria-label={`${step.title}: ${done ? "done" : "not done"}`}
            onClick={onToggle}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-400/40 ${
              done ? "bg-yellow-400 text-slate-950" : "border-2 border-slate-500 hover:border-yellow-400"
            }`}
          >
            {done && <Check className="h-5 w-5" strokeWidth={3} />}
          </button>
        )}
        <button type="button" onClick={onOpen} aria-expanded={open} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left">
          <span className={`min-w-0 flex-1 font-bold ${done ? "text-slate-400 line-through decoration-slate-600" : ""}`}>{step.title}</span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition ${open ? "rotate-180" : ""}`} />
        </button>
      </div>
      {open && (
        <div className="px-3.5 pb-4 text-[15px]">
          <StepBody step={step} place={place} onGo={onGo} done={done} />
          {auto && !done && <p className="mt-3 text-sm text-slate-400">This checks itself off when it&apos;s done.</p>}
        </div>
      )}
    </li>
  );
}

/** Which level is open, where the dashboard isn't keeping track (/blueprint/play) */
function useOwnPage() {
  const [page, setPage] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setPage(window.location.hash.slice(1) || null);
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  return {
    page,
    onPage: (id: string) => {
      window.history.pushState({ inside: true }, "", `#${id}`);
      setPage(id);
    },
    onBack: () => {
      if (window.history.state?.inside) return window.history.back();
      window.history.replaceState({}, "", window.location.pathname + window.location.search);
      setPage(null);
    },
  };
}

export default function BlueprintPanel({
  lid,
  onGo,
  initial,
  onHome,
  ...outer
}: {
  lid: string;
  onGo?: (go: Go) => void;
  initial?: BlueprintState;
  /** In the dashboard: it keeps the page and the way home */
  onHome?: () => void;
  page?: string | null;
  onPage?: (id: string) => void;
  onBack?: () => void;
}) {
  const own = useOwnPage();
  const page = outer.onPage ? (outer.page ?? null) : own.page;
  const onPage = outer.onPage ?? own.onPage;
  const onBack = outer.onBack ?? own.onBack;
  const [state, setState] = useState<BlueprintState | null | undefined>(initial);
  // Undefined: nothing picked yet, so the first step left is open
  const [openStep, setOpenStep] = useState<string | null | undefined>(undefined);
  // "Show me another": how far past the next step they've looked
  const [skip, setSkip] = useState(0);
  const [newest, setNewest] = useState<number | null>(null);
  const [toast, setToast] = useState<{ text: string; sub?: string; big: boolean } | null>(null);
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (initial) return;
    // Back from checkout: ?session_id=… is recorded before we answer.
    const q = new URLSearchParams(window.location.search);
    const sessionId = q.get("session_id");
    if (sessionId) {
      q.delete("session_id");
      window.history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}`);
    }
    getMyBlueprint(sessionId)
      .then(setState)
      .catch(() => setState(null));
  }, [initial]);
  const reload = () =>
    getMyBlueprint()
      .then(setState)
      .catch(() => setState(null));

  const done = useMemo(() => (state ? doneSteps(state.checked, state.facts) : new Set<string>()), [state]);
  const { rank, rankLine, current } = rankFor(done);

  const level = state?.owned && page?.startsWith("l-") ? (BLUEPRINT.find((l) => `l-${l.id}` === page) ?? null) : null;
  const { heading, leaving } = usePlace(level?.id ?? null);

  const h1 = (text: string) => (
    <h1 ref={heading} tabIndex={-1} className="text-2xl font-black outline-none">
      {text}
    </h1>
  );
  const top = (
    <>
      {onHome && <AreaBar back="Home" onBack={onHome} />}
      <div className="mb-4">{h1("Blueprint")}</div>
    </>
  );
  if (!state)
    return (
      <div className="mx-auto max-w-2xl">
        {top}
        {state === undefined ? (
          <Spinner />
        ) : (
          <div className="rounded-2xl bg-slate-900 p-4 text-sm">
            <p>We couldn&apos;t load your Blueprint.</p>
            <button
              type="button"
              onClick={() => {
                setState(undefined);
                reload();
              }}
              className="mt-1 min-h-11 font-semibold text-yellow-400"
            >
              Try again
            </button>
          </div>
        )}
      </div>
    );
  if (!state.owned)
    return (
      <>
        {onHome && <AreaBar back="Home" onBack={onHome} />}
        <Offer state={state} lid={lid} onUnlocked={reload} />
      </>
    );

  const celebrate = (text: string, big: boolean, sub?: string) => {
    setToast({ text, sub, big });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), big ? 4000 : 1800);
  };

  const toggle = async (s: BlueprintStep) => {
    const was = state.checked;
    const on = !was.includes(s.id);
    const checked = on ? [...was, s.id] : was.filter((x) => x !== s.id);
    const before = rankFor(done);
    const nextDone = doneSteps(checked, state.facts);
    setState({ ...state, checked });
    setError("");
    if (on) {
      setNewest(nextDone.size - 1);
      const after = rankFor(nextDone);
      if (after.levelsDone > before.levelsDone) celebrate(`Level up! You're ${after.rank}`, true, after.rankLine);
      else celebrate(`${STEP_CHEERS[nextDone.size % STEP_CHEERS.length]}`, false);
    } else setNewest(null);
    const r = await setBlueprintStep(s.id, on).catch(() => ({ ok: false as const, error: "Couldn't save. Try again." }));
    if (!r.ok) {
      setState((cur) => (cur ? { ...cur, checked: was } : cur));
      setError(r.error);
    }
  };

  const auto = (x: BlueprintStep) => state.hasBusiness && !!x.auto;
  const open = (id: string) => {
    leaving();
    setOpenStep(undefined);
    onPage(id);
  };
  const left = stepsLeft(done);
  const next = left.length ? left[skip % left.length] : null;
  const nextLevel = next && BLUEPRINT.find((l) => l.steps.includes(next));
  const askPlace = (!state.place.city || !state.place.state) && <PlaceCard place={state.place} onSaved={(place) => setState({ ...state, place })} />;
  const count = (l: BlueprintLevel) => l.steps.filter((x) => done.has(x.id)).length;

  return (
    <div className="mx-auto max-w-2xl">
      <style>{`
        @keyframes bpDrop { from { transform: translateY(-60px); opacity: 0 } 70% { opacity: 1 } to { transform: translateY(0); opacity: 1 } }
        .bp-drop { animation: bpDrop .55s cubic-bezier(.3,1.4,.6,1) both; transform-box: fill-box; }
        @media (prefers-reduced-motion: reduce) { .bp-drop { animation: none } }
      `}</style>
      {level ? (
        <>
          <AreaBar back="Blueprint" onBack={onBack} />
          <div className="mb-4">
            {h1(level.title)}
            <p className="mt-1 text-slate-300">{level.goal}</p>
            <p className="mt-1 text-sm text-slate-400">
              {count(level) === level.steps.length ? `Done. You earned ${level.rank}.` : `${count(level)} of ${level.steps.length} done. Finish it to become ${level.rank}.`}
            </p>
          </div>
          <div className="space-y-4">
            {level.steps.some((x) => stepLinks(x, state.place).needPlace > 0) && askPlace}
            <ul className={list}>
              {level.steps.map((x) => {
                const isOpen = openStep === undefined ? x.id === level.steps.find((y) => !done.has(y.id))?.id : openStep === x.id;
                return <StepRow key={x.id} step={x} done={done.has(x.id)} open={isOpen} auto={auto(x)} place={state.place} onOpen={() => setOpenStep(isOpen ? null : x.id)} onToggle={() => toggle(x)} onGo={onGo} />;
              })}
            </ul>
          </div>
        </>
      ) : (
        <>
          {top}
          <div className="space-y-6">
            <section className="flex items-center gap-4" aria-label="Your progress">
              <div className="min-w-0 flex-1">
                <p className="text-2xl font-black leading-tight text-yellow-400 sm:text-4xl">{rank}</p>
                <p className="mt-1 text-sm text-slate-300 sm:text-base">{rankLine}</p>
                <p className="mt-2 font-bold tabular-nums">
                  {done.size} of {TOTAL} steps
                </p>
              </div>
              <div className="w-[42%] max-w-[260px] shrink-0">
                <Pyramid filled={done.size} lid={lid} newest={newest} />
              </div>
            </section>

            {next && nextLevel ? (
              <section aria-labelledby="next" className="rounded-2xl bg-[#0E1A2B] p-4 text-[15px] sm:p-5">
                <p className="text-sm font-semibold text-slate-400">{skip % left.length ? "Another one to do" : "Do this next"}</p>
                <h2 id="next" className="mb-2 mt-0.5 text-xl font-extrabold leading-tight">
                  {next.title}
                </h2>
                <StepBody step={next} place={state.place} onGo={onGo} done={false} />
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1">
                  {!auto(next) && (
                    <button
                      type="button"
                      onClick={() => toggle(next)}
                      className="flex min-h-12 items-center gap-2 rounded-xl bg-yellow-400 px-6 text-sm font-bold text-slate-950 hover:bg-yellow-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400"
                    >
                      <Check className="h-4 w-4" strokeWidth={3} aria-hidden /> Mark it done
                    </button>
                  )}
                  {auto(next) && <p className="w-full text-sm text-slate-400">This checks itself off when it&apos;s done.</p>}
                  {left.length > 1 && (
                    <button type="button" onClick={() => setSkip((n) => n + 1)} className="min-h-11 text-sm font-semibold text-slate-300 hover:text-white">
                      Show me another
                    </button>
                  )}
                </div>
              </section>
            ) : (
              <p className="rounded-2xl bg-slate-900 p-4 font-bold">Every step is done. You built the whole pyramid.</p>
            )}
            {error && (
              <p className="text-sm font-semibold text-red-400" role="alert">
                {error}
              </p>
            )}
            {askPlace}

            <section aria-labelledby="levels">
              <h2 id="levels" className={groupTitle}>
                All {BLUEPRINT.length} levels
              </h2>
              <ol className={list}>
                {BLUEPRINT.map((l, i) => {
                  const n = count(l);
                  const complete = n === l.steps.length;
                  return (
                    <li key={l.id}>
                      <button type="button" onClick={() => open(`l-${l.id}`)} className={`${row} min-h-14`}>
                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${complete ? "bg-yellow-400 text-slate-950" : current?.id === l.id ? "text-yellow-400 ring-2 ring-yellow-400" : "bg-slate-800 text-slate-300"}`}>
                          {complete ? <Check className="h-4 w-4" strokeWidth={3} aria-label="Done" /> : i + 1}
                        </span>
                        <span className="min-w-0 flex-1 font-semibold leading-snug">{l.title}</span>
                        <span className="shrink-0 text-sm tabular-nums text-slate-400">{complete ? "Done" : `${n} of ${l.steps.length}`}</span>
                        <ChevronRight className="-ml-1.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden />
                      </button>
                    </li>
                  );
                })}
              </ol>
            </section>
            <p className="text-xs text-slate-400">General guidance, not legal, tax or insurance advice. Check the details for your state with a professional.</p>
          </div>
        </>
      )}
      {toast && (
        <p
          key={toast.text}
          className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 mx-auto w-fit max-w-md animate-fadeInUp rounded-xl bg-yellow-400 px-5 py-3 text-center font-extrabold text-slate-950 shadow-xl"
          role="status"
        >
          {toast.text}
          {toast.sub && <span className="block text-sm font-bold">{toast.sub}</span>}
        </p>
      )}
    </div>
  );
}
