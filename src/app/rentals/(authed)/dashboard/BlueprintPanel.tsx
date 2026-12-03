"use client";

// Blueprint tab: the Business Blueprint. Locked, it's the offer ($59, free
// for now). Unlocked, it's the playbook: 13 levels, a step at a time. Every
// step done stacks a tote on the pyramid; finishing a level earns a rank.

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Sparkles, Trophy } from "lucide-react";
import { claimBlueprint, getMyBlueprint, setBlueprintStep, type BlueprintState } from "@/app/actions/tote-blueprint";
import {
  BLUEPRINT,
  BLUEPRINT_FREE,
  BLUEPRINT_PRICE_CENTS,
  BLUEPRINT_STEPS,
  STEP_XP,
  doneSteps,
  paybackRentals,
  pyramidRows,
  rankFor,
  type BlueprintLevel,
  type BlueprintStep,
  type DashTab,
} from "@/lib/tote-blueprint";
import { formatCents } from "@/lib/tote-business";

const TOTAL = BLUEPRINT_STEPS.length;

// ── The pyramid ──────────────────────────────────────────────────────────

const CELL_W = 44;
const CELL_H = 36;

function ToteGlyph({ x, y, filled, lid, drop }: { x: number; y: number; filled: boolean; lid: string; drop: boolean }) {
  if (!filled) {
    return (
      <g transform={`translate(${x} ${y})`} aria-hidden>
        <path d="M6 10 H38 L35 33 H9 Z" fill="none" stroke="#334155" strokeWidth="1.5" strokeDasharray="3 3" />
      </g>
    );
  }
  return (
    <g transform={`translate(${x} ${y})`} className={drop ? "bp-drop" : undefined} aria-hidden>
      <path d="M6 10 H38 L35 33 H9 Z" fill="#3B4A60" />
      <path d="M10 14 H34 M10.5 19 H33.5" stroke="#2A374A" strokeWidth="1.5" />
      <rect x="3" y="4" width="38" height="7" rx="2" fill={lid} />
      <rect x="18" y="22" width="8" height="3" rx="1.5" fill="#1E293B" />
    </g>
  );
}

function Pyramid({ filled, lid, newest }: { filled: number; lid: string; newest: number | null }) {
  const rows = pyramidRows(TOTAL); // bottom first
  const width = rows[0] * CELL_W;
  const height = rows.length * CELL_H + 6;
  let index = 0;
  const totes: React.ReactNode[] = [];
  rows.forEach((n, r) => {
    const y = height - 6 - (r + 1) * CELL_H;
    const x0 = (width - n * CELL_W) / 2;
    for (let i = 0; i < n; i++, index++) {
      totes.push(<ToteGlyph key={index} x={x0 + i * CELL_W} y={y} filled={index < filled} lid={lid} drop={index === newest} />);
    }
  });
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={`${filled} of ${TOTAL} totes stacked`}>
      <rect x="0" y={height - 4} width={width} height="4" rx="2" fill="#1E293B" />
      {totes}
    </svg>
  );
}

// ── Locked: the offer ────────────────────────────────────────────────────

function Offer({ onUnlocked, lid }: { onUnlocked: (claimedAt: string) => void; lid: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const unlock = async () => {
    setBusy(true);
    setError("");
    const r = await claimBlueprint().catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onUnlocked(r.claimedAt);
  };
  return (
    <section className="overflow-hidden rounded-2xl border border-yellow-400/40 bg-[#0E1A2B]" aria-labelledby="bp-offer">
      <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_340px] lg:items-center">
        <div>
          <h2 id="bp-offer" className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            The Business Blueprint
          </h2>
          <p className="mt-3 max-w-xl text-lg leading-relaxed text-slate-300">
            {BLUEPRINT.length} levels, from your first tote to your second truck. Check off each step and watch your business stack up.
          </p>
          <div className="mt-6 flex flex-wrap items-end gap-x-4 gap-y-1">
            <s className="text-3xl font-bold text-slate-500" aria-label={`was ${formatCents(BLUEPRINT_PRICE_CENTS)}`}>
              {formatCents(BLUEPRINT_PRICE_CENTS)}
            </s>
            <span className="text-5xl font-black leading-none text-yellow-400">{BLUEPRINT_FREE ? "FREE" : formatCents(BLUEPRINT_PRICE_CENTS)}</span>
          </div>
          {BLUEPRINT_FREE && (
            <p className="mt-2 max-w-xl text-slate-300">For a limited time. We believe in your business, so we&apos;ll do what we can to help you succeed.</p>
          )}
          <button
            type="button"
            onClick={unlock}
            disabled={busy}
            className="mt-6 flex min-h-14 items-center gap-2 rounded-xl bg-yellow-400 px-7 text-lg font-extrabold text-slate-950 hover:bg-yellow-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-400/40 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />} Unlock my Blueprint
          </button>
          {error && (
            <p className="mt-2 text-sm text-red-400" role="alert">
              {error}
            </p>
          )}
        </div>
        <div>
          <Pyramid filled={21} lid={lid} newest={null} />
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
    </section>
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
  onToggle,
  onOpen,
  onGo,
}: {
  step: BlueprintStep;
  done: boolean;
  open: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onGo: (tab: DashTab) => void;
}) {
  return (
    <li className={`rounded-xl ${open ? "bg-slate-950/60" : ""}`}>
      <div className="flex items-center gap-3 p-2.5">
        {step.auto ? (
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
          {step.auto && !done && <span className="hidden shrink-0 rounded-full bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-400 sm:inline">checks itself</span>}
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
          {step.go && !done && (
            <button type="button" onClick={() => onGo(step.go!.tab)} className="mt-3 rounded-lg bg-slate-800 px-3 py-2 text-sm font-bold text-yellow-400 hover:bg-slate-700">
              {step.go.label}
            </button>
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
}: {
  level: BlueprintLevel;
  n: number;
  done: Set<string>;
  current: boolean;
  openStep: string | null;
  setOpenStep: (id: string | null) => void;
  toggle: (s: BlueprintStep) => void;
  onGo: (tab: DashTab) => void;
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
          <span className="block text-sm text-slate-400">{complete ? `Rank earned: ${level.rank}` : level.goal}</span>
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

export default function BlueprintPanel({ lid, onGo, initial }: { lid: string; onGo: (tab: DashTab) => void; initial?: BlueprintState }) {
  const [state, setState] = useState<BlueprintState | null | undefined>(initial);
  const [openStep, setOpenStep] = useState<string | null>(null);
  const [newest, setNewest] = useState<number | null>(null);
  const [toast, setToast] = useState<{ text: string; big: boolean } | null>(null);
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (initial) return;
    getMyBlueprint()
      .then(setState)
      .catch(() => setState(null));
  }, [initial]);

  const done = useMemo(() => (state ? doneSteps(state.checked, state.facts) : new Set<string>()), [state]);
  const { rank, levelsDone, current } = rankFor(done);
  const xp = done.size * STEP_XP;

  if (state === undefined) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-500" />;
  if (state === null) return <p className="text-sm text-slate-400">Couldn&apos;t load your Blueprint. Refresh to try again.</p>;
  if (!state.claimedAt) return <Offer lid={lid} onUnlocked={(claimedAt) => setState({ ...state, claimedAt })} />;

  const celebrate = (text: string, big: boolean) => {
    setToast({ text, big });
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
      if (after.levelsDone > before.levelsDone) celebrate(`Level up! You're now: ${after.rank}`, true);
      else celebrate(`+${STEP_XP} XP`, false);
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
              className={`absolute inset-x-0 top-0 mx-auto w-fit animate-fadeInUp rounded-full px-4 py-1.5 font-extrabold shadow-lg ${toast.big ? "bg-yellow-400 text-lg text-slate-950" : "bg-slate-800 text-yellow-400"}`}
              role="status"
            >
              {toast.text}
            </p>
          )}
        </div>
      </section>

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
          />
        ))}
      </ol>
      <p className="text-xs text-slate-500">
        General guidance, not legal, tax or insurance advice. Check the details for your state with a professional.
      </p>
    </div>
  );
}
