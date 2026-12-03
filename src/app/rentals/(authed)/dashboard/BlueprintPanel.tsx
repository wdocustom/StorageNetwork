"use client";

// The Business Blueprint: the dashboard's Blueprint tab, and /blueprint/play
// for people who bought it on its own. Locked, it's the offer ($59; free for
// tote rental businesses for a limited time). Unlocked, it's the playbook:
// 13 levels, a step at a time, each with links to local resources. Every
// step done stacks a tote on the pyramid; finishing a level earns a rank.

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, ExternalLink, Loader2, MapPin, Sparkles, Trophy } from "lucide-react";
import { claimBlueprint, getMyBlueprint, setBlueprintPlace, setBlueprintStep, startBlueprintCheckout, type BlueprintState } from "@/app/actions/tote-blueprint";
import {
  BLUEPRINT,
  BLUEPRINT_FREE_UNTIL_LABEL,
  BLUEPRINT_PRICE_CENTS,
  BLUEPRINT_STEPS,
  STEP_CHEERS,
  STEP_XP,
  doneSteps,
  paybackRentals,
  rankFor,
  stepLinks,
  type BlueprintLevel,
  type BlueprintPlace,
  type BlueprintStep,
  type DashTab,
} from "@/lib/tote-blueprint";
import { US_STATES } from "@/lib/tote-agreement";
import { formatCents } from "@/lib/tote-business";
import Pyramid from "@/components/tote-blueprint/Pyramid";
import EmbeddedCheckoutPanel from "@/components/payments/EmbeddedCheckoutPanel";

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
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />} {free ? "Unlock my Blueprint" : `Get the Blueprint for ${formatCents(BLUEPRINT_PRICE_CENTS)}`}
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
  const box = "rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400";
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
  const box = "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-yellow-400";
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
  onGo?: (tab: DashTab) => void;
}) {
  const { links, needPlace } = stepLinks(step, place);
  return (
    <li className={`rounded-xl ${open ? "bg-slate-950/60" : ""}`}>
      <div className="flex items-center gap-3 p-2.5">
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
        <button type="button" onClick={onOpen} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <span className={`min-w-0 flex-1 font-bold ${done ? "text-slate-400 line-through decoration-slate-600" : ""}`}>{step.title}</span>
          {auto && !done && <span className="hidden shrink-0 rounded-full bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-400 sm:inline">checks itself</span>}
          <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition ${open ? "rotate-180" : ""}`} />
        </button>
      </div>
      {open && (
        <div className="px-3 pb-4 pl-14 text-sm">
          <p className="text-slate-300">{step.why}</p>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-400">
            {step.how.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
          {step.tool === "payback" && <Payback />}
          {(links.length > 0 || needPlace > 0) && (
            <div className="mt-3">
              <p className="text-xs font-bold text-slate-500">Resources</p>
              <ul className="mt-1.5 flex flex-wrap gap-2">
                {links.map((l) => (
                  <li key={l.url}>
                    <a
                      href={l.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-sm font-semibold text-slate-200 hover:border-yellow-400 hover:text-white"
                    >
                      {l.local && <MapPin className="h-3.5 w-3.5 text-yellow-400" aria-hidden />}
                      {l.label}
                      <ExternalLink className="h-3.5 w-3.5 text-slate-500" aria-hidden />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  </li>
                ))}
              </ul>
              {needPlace > 0 && (
                <p className="mt-1.5 text-xs text-slate-500">
                  Add your city and state above to see {needPlace} local link{needPlace === 1 ? "" : "s"}.
                </p>
              )}
            </div>
          )}
          {step.go && !done && onGo && (
            <button type="button" onClick={() => onGo(step.go!.tab)} className="mt-3 rounded-lg bg-slate-800 px-3 py-2 text-sm font-bold text-yellow-400 hover:bg-slate-700">
              {step.go.label}
            </button>
          )}
          {step.go && !onGo && (
            <Link href="/rentals" className="mt-3 inline-block text-sm font-bold text-yellow-400 hover:underline">
              Storage Network does this for you
            </Link>
          )}
        </div>
      )}
    </li>
  );
}

function LevelCard({
  level,
  n,
  done,
  current,
  openStep,
  setOpenStep,
  toggle,
  onGo,
  hasBusiness,
  place,
}: {
  level: BlueprintLevel;
  n: number;
  done: Set<string>;
  current: boolean;
  openStep: string | null;
  setOpenStep: (id: string | null) => void;
  toggle: (s: BlueprintStep) => void;
  onGo?: (tab: DashTab) => void;
  hasBusiness: boolean;
  place: BlueprintPlace;
}) {
  const count = level.steps.filter((s) => done.has(s.id)).length;
  const complete = count === level.steps.length;
  const [expanded, setExpanded] = useState(current);
  useEffect(() => {
    if (current) setExpanded(true);
  }, [current]);
  return (
    <li className={`rounded-2xl border p-3 sm:p-4 ${current ? "border-yellow-400 bg-yellow-400/[0.04]" : "border-slate-800 bg-slate-900/60"}`}>
      <button type="button" onClick={() => setExpanded((x) => !x)} aria-expanded={expanded} className="flex w-full items-center gap-3 text-left">
        <span
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg font-black ${
            complete ? "bg-yellow-400 text-slate-950" : current ? "bg-slate-800 text-yellow-400" : "bg-slate-800 text-slate-400"
          }`}
        >
          {complete ? <Trophy className="h-5 w-5" /> : n}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-extrabold leading-tight">{level.title}</span>
          <span className="block text-sm text-slate-400">{complete ? `Rank earned: ${level.rank}` : `${level.goal} Finish it to become ${level.rank}.`}</span>
        </span>
        <span className="shrink-0 text-sm font-bold tabular-nums text-slate-400">
          {count}/{level.steps.length}
        </span>
      </button>
      {expanded && (
        <ul className="mt-3 space-y-1">
          {level.steps.map((s) => (
            <StepRow
              key={s.id}
              step={s}
              done={done.has(s.id)}
              open={openStep === s.id}
              auto={hasBusiness && !!s.auto}
              place={place}
              onOpen={() => setOpenStep(openStep === s.id ? null : s.id)}
              onToggle={() => toggle(s)}
              onGo={onGo}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export default function BlueprintPanel({ lid, onGo, initial }: { lid: string; onGo?: (tab: DashTab) => void; initial?: BlueprintState }) {
  const [state, setState] = useState<BlueprintState | null | undefined>(initial);
  const [openStep, setOpenStep] = useState<string | null>(null);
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
  const { rank, rankLine, levelsDone, current } = rankFor(done);
  const xp = done.size * STEP_XP;

  if (state === undefined) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-500" />;
  if (state === null) return <p className="text-sm text-slate-400">Couldn&apos;t load your Blueprint. Refresh to try again.</p>;
  if (!state.owned) return <Offer state={state} lid={lid} onUnlocked={reload} />;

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
      else celebrate(`+${STEP_XP} XP. ${STEP_CHEERS[nextDone.size % STEP_CHEERS.length]}`, false);
    } else setNewest(null);
    const r = await setBlueprintStep(s.id, on).catch(() => ({ ok: false as const, error: "Couldn't save. Try again." }));
    if (!r.ok) {
      setState((cur) => (cur ? { ...cur, checked: was } : cur));
      setError(r.error);
    }
  };

  return (
    <div className="space-y-5">
      <style>{`
        @keyframes bpDrop { from { transform: translateY(-60px); opacity: 0 } 70% { opacity: 1 } to { transform: translateY(0); opacity: 1 } }
        .bp-drop { animation: bpDrop .55s cubic-bezier(.3,1.4,.6,1) both; transform-box: fill-box; }
        @media (prefers-reduced-motion: reduce) { .bp-drop { animation: none } }
      `}</style>

      {/* The scoreboard */}
      <section className="grid gap-6 rounded-2xl border border-slate-800 bg-[#0E1A2B] p-5 sm:p-6 lg:grid-cols-[1fr_380px] lg:items-end" aria-label="Your progress">
        <div>
          <p className="text-sm font-bold text-slate-400">Your rank</p>
          <p className="text-4xl font-black leading-tight tracking-tight text-yellow-400 sm:text-5xl">{rank}</p>
          <p className="mt-1 text-lg italic text-slate-300">{rankLine}</p>
          <p className="mt-2 text-lg font-bold tabular-nums">
            {xp.toLocaleString()} XP <span className="text-slate-400">· {done.size} of {TOTAL} steps</span>
          </p>
          <div className="mt-4 flex gap-1" aria-label={`${levelsDone} of ${BLUEPRINT.length} levels complete`}>
            {BLUEPRINT.map((l) => {
              const c = l.steps.filter((s) => done.has(s.id)).length / l.steps.length;
              return (
                <span key={l.id} className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-800" title={l.title}>
                  <span className="block h-full rounded-full bg-yellow-400 transition-[width] duration-500" style={{ width: `${c * 100}%` }} />
                </span>
              );
            })}
          </div>
          <p className="mt-3 text-slate-300">
            {current ? (
              <>
                Up next: <strong className="text-white">Level {BLUEPRINT.indexOf(current) + 1}, {current.title}</strong>
              </>
            ) : (
              "Every level done. You built the whole pyramid."
            )}
          </p>
        </div>
        <div className="relative">
          <Pyramid filled={done.size} lid={lid} newest={newest} />
          {toast && (
            <p
              key={toast.text}
              className={`absolute inset-x-0 top-0 mx-auto w-fit max-w-full animate-fadeInUp px-4 py-1.5 text-center font-extrabold shadow-lg ${toast.big ? "rounded-2xl bg-yellow-400 text-lg text-slate-950" : "rounded-full bg-slate-800 text-yellow-400"}`}
              role="status"
            >
              {toast.text}
              {toast.sub && <span className="block text-sm font-bold">{toast.sub}</span>}
            </p>
          )}
        </div>
      </section>

      {(!state.place.city || !state.place.state) && <PlaceCard place={state.place} onSaved={(place) => setState({ ...state, place })} />}

      {error && (
        <p className="text-sm text-red-400" role="alert">
          {error}
        </p>
      )}

      <ol className="space-y-3">
        {BLUEPRINT.map((l, i) => (
          <LevelCard
            key={l.id}
            level={l}
            n={i + 1}
            done={done}
            current={current?.id === l.id}
            openStep={openStep}
            setOpenStep={setOpenStep}
            toggle={toggle}
            onGo={onGo}
            hasBusiness={state.hasBusiness}
            place={state.place}
          />
        ))}
      </ol>
      <p className="text-xs text-slate-500">
        General guidance, not legal, tax or insurance advice. Check the details for your state with a professional.
      </p>
    </div>
  );
}
