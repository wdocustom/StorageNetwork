"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the checks: counts, then every check with what it came to
//
// What needs fixing and what's worth a read are open; the passing checks
// fold away under "See all". Rules we haven't sourced yet stand apart: they
// keep a design from becoming a plan, but there's nothing to change for them.
// ═══════════════════════════════════════════════════════════════════════════

import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, Clock, XCircle } from "lucide-react";
import type { Designer } from "@/components/structures/useStructureDesigner";
import { designChecks, type Check, type CheckGroup, type CheckStatus, type CheckTab } from "@/lib/structures/checks";

const GROUPS: CheckGroup[] = ["Structure", "Coop", "Run", "Site"];

const LOOK: Record<CheckStatus, { icon: typeof CheckCircle2; text: string; label: string }> = {
  fix: { icon: XCircle, text: "text-red-700", label: "to fix" },
  read: { icon: AlertTriangle, text: "text-amber-700", label: "worth a read" },
  ok: { icon: CheckCircle2, text: "text-emerald-700", label: "OK" },
};

export function useChecks(d: Designer) {
  return useMemo(() => designChecks(d.spec, d.framing, d.validation), [d.spec, d.framing, d.validation]);
}

export default function StructureChecks({ d, onChange }: { d: Designer; onChange: (tab: CheckTab) => void }) {
  const result = useChecks(d);
  const [all, setAll] = useState(false);
  const [sources, setSources] = useState(false);
  const { counts, checks, sourcing } = result;
  const open = checks.filter((c) => c.status !== "ok");
  const shown = all ? checks : open;

  return (
    <section id="checks" aria-labelledby="checks-heading" className="mt-3 scroll-mt-20" aria-live="polite">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="checks-heading" className="text-sm font-bold text-stone-800">
          Checks
        </h2>
        {(["ok", "read", "fix"] as const).map((s) => {
          const Icon = LOOK[s].icon;
          return (
            <span key={s} className={`flex items-center gap-1 text-sm font-semibold ${counts[s] ? LOOK[s].text : "text-stone-400"}`}>
              <Icon className="h-4 w-4" aria-hidden /> {counts[s]} {LOOK[s].label}
            </span>
          );
        })}
      </div>

      {counts.fix === 0 && counts.read === 0 && <p className="mt-1 text-sm text-emerald-800">Everything this design can change checks out.</p>}

      {shown.length > 0 && (
        <div className="mt-2 space-y-3">
          {GROUPS.map((g) => {
            const list = shown.filter((c) => c.group === g);
            if (!list.length) return null;
            return (
              <div key={g}>
                {all && <h3 className="mb-1 text-[13px] font-semibold text-stone-500">{g}</h3>}
                <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white">
                  {list.map((c) => (
                    <CheckRow key={c.id} c={c} onChange={onChange} />
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className="mt-2 flex min-h-11 items-center gap-1 text-sm font-semibold text-blue-700">
        <ChevronDown className={`h-4 w-4 transition-transform motion-reduce:transition-none ${all ? "rotate-180" : ""}`} aria-hidden />
        {all ? "Hide the passing checks" : `See all ${checks.length} checks`}
      </button>

      {sourcing.length > 0 && (
        <div className="mt-2 rounded-xl bg-stone-100 px-3 py-2">
          <button type="button" aria-expanded={sources} onClick={() => setSources((v) => !v)} className="flex min-h-11 w-full items-center gap-2 text-left text-sm text-stone-700">
            <Clock className="h-4 w-4 flex-none" aria-hidden />
            <span className="flex-1">
              <b>{sourcing.length} {sourcing.length === 1 ? "rule is" : "rules are"} waiting on published numbers.</b> Until we source {sourcing.length === 1 ? "it" : "them"}, this can&apos;t become a plan; there&apos;s
              nothing for you to change.
            </span>
            <ChevronDown className={`h-4 w-4 flex-none transition-transform motion-reduce:transition-none ${sources ? "rotate-180" : ""}`} aria-hidden />
          </button>
          {sources && (
            <ul className="mt-1 list-disc space-y-1 pb-1 pl-8 text-[13px] text-stone-600">
              {sourcing.map((i, k) => (
                <li key={k}>{i.message.replace(/^Not yet sourced:\s*/, "")}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function CheckRow({ c, onChange }: { c: Check; onChange: (tab: CheckTab) => void }) {
  const Icon = LOOK[c.status].icon;
  return (
    <li className="flex items-start gap-2.5 px-3 py-2.5">
      <Icon className={`mt-0.5 h-4 w-4 flex-none ${LOOK[c.status].text}`} aria-label={LOOK[c.status].label} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-stone-900">{c.title}</p>
        {c.status === "ok" ? (
          <p className="text-[13px] text-stone-600">{c.detail}</p>
        ) : (
          c.messages.map((m, i) => (
            <p key={i} className={`break-words text-[13px] ${c.status === "fix" ? "text-red-800" : "text-amber-900"}`}>
              {m}
            </p>
          ))
        )}
      </div>
      <button type="button" onClick={() => onChange(c.tab)} className="min-h-9 flex-none rounded-lg px-2 text-[13px] font-semibold text-blue-700 hover:bg-blue-50" aria-label={`Change: ${c.title}`}>
        Change
      </button>
    </li>
  );
}
