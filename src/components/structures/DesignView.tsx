"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — an unlocked design (/designs/<token>): what the $29 buys
//
//   name · 3D (turn it) · 3D build guide · Share · Building plans · Summary · Designer
//   every choice, section by section · the materials list, priced
//
// Anyone with the link sees this page; that's the share.
// ═══════════════════════════════════════════════════════════════════════════

import { useMemo, useRef, useState } from "react";
import { Box, Check, Copy, Download, FileText, Loader2, Pencil, Share2 } from "lucide-react";
import StructurePreview3D from "@/components/structures/StructurePreview3D";
import BuilderFinder from "@/components/structures/BuilderFinder";
import { GROUPS, formatMoney } from "@/components/structures/StructureMaterials";
import { encodeSpec } from "@/lib/structures/designer/storage";
import { frameStructure } from "@/lib/structures/framing";
import { baselineBook, priceTakeoff } from "@/lib/structures/pricing/pricing";
import type { TakeoffResult } from "@/lib/structures/pricing/takeoff";
import { projectHeadline } from "@/lib/structures/projects";
import type { StructureSpec } from "@/lib/structures/spec";
import { designSummary } from "@/lib/structures/summary";
import { downloadPlans, viewImage } from "@/components/structures/plans-download";
import { libraryHref } from "@/lib/plan-library";

const prettyDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** `materials`: the takeoff, worked out on the server (its counting rules stay there) */
export default function DesignView({ token, name, spec, materials: t, justPaid }: { token: string; name: string; spec: StructureSpec; materials: TakeoffResult; justPaid: boolean }) {
  const view = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<"pdf" | "plans" | null>(null);
  const { sections, priced, groups, notes, source, clashes } = useMemo(() => {
    const framing = frameStructure(spec);
    const book = baselineBook();
    const priced = priceTakeoff(t.lines, book);
    const groups = GROUPS.map((g) => {
      const lines = priced.lines.filter((l) => l.group === g.id);
      return { label: g.label, lines, subtotal: lines.reduce((s, l) => s + (l.total ?? 0), 0) };
    }).filter((g) => g.lines.length > 0);
    const unpriced = [...new Set(priced.unpriced.map((l) => l.label))];
    const notes = [...(unpriced.length ? [`Not in the total: ${unpriced.join(", ")}.`] : []), ...t.assumptions];
    return { clashes: framing.run?.conflicts.length ?? 0, sections: designSummary(spec, framing), priced, groups, notes, source: `Home Depot, ZIP ${book.baseline.zip}, checked ${prettyDate(book.baseline.date)}` };
  }, [spec, t]);
  const headline = projectHeadline(spec);
  const link = typeof window === "undefined" ? `/designs/${token}` : `${window.location.origin}/designs/${token}`;

  const share = async () => {
    try {
      if (navigator.share && /Mobi|Android|iPhone|iPad/.test(navigator.userAgent)) {
        await navigator.share({ title: name, text: `${name}: ${headline}`, url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      setNote("Link copied");
    } catch {
      setNote(null);
    }
  };

  const fileName = name.replace(/[^\w -]+/g, "").trim() || "design";

  const pdf = async () => {
    // Never a PDF of a run built over a door (the page settles the design first; this is the backstop)
    if (clashes) {
      setNote("This design's run clashes with a door on its wall. Open it in the designer to put it right.");
      return;
    }
    setBusy("pdf");
    try {
      const { image, imageRatio } = viewImage(view.current);
      const { generateDesignPdf } = await import("@/lib/structures/design-pdf");
      const doc = generateDesignPdf({
        name,
        headline,
        image,
        imageRatio,
        sections,
        groups: groups.map((g) => ({ label: g.label, subtotal: g.subtotal, lines: g.lines.map((l) => ({ qty: l.qty, label: l.label, detail: l.detail, total: l.total })) })),
        total: priced.total,
        priceSource: source,
        notes,
        link,
      });
      doc.save(`${fileName}.pdf`);
    } finally {
      setBusy(null);
    }
  };

  // The building plans: drawings, every step, the cut list. Built here from
  // the same frame the 3D shows, so they can't disagree.
  const plans = async () => {
    if (clashes) {
      setNote("This design's run clashes with a door on its wall. Open it in the designer to put it right.");
      return;
    }
    setBusy("plans");
    try {
      await downloadPlans({ name, source: { design: token }, link, guideLink: `${link}/build`, ...viewImage(view.current) });
    } finally {
      setBusy(null);
    }
  };

  const btn = "flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold";
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <main className="mx-auto max-w-[1100px] px-4 py-6 sm:px-[5vw]">
        {justPaid && (
          <p className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-500/10 px-4 py-3 text-sm font-semibold text-emerald-100">
            <Check className="h-4 w-4 flex-none" />
            <span>
              Paid. This page is yours: share the link or download the plans anytime. It&apos;s also in{" "}
              {/* Only on the checkout return: anyone with the share link sees this page */}
              <a href={libraryHref(token)} className="underline decoration-emerald-300/60 underline-offset-2 hover:text-white">
                My Builds
              </a>
              , with everything else you&apos;ve bought.
            </span>
          </p>
        )}
        <p className="text-sm font-semibold text-yellow-300">Storage Network</p>
        <h1 className="mt-1 text-[clamp(26px,3.2vw,38px)] font-extrabold leading-tight">{name}</h1>
        <p className="mt-1 text-slate-200">
          {headline}. Materials {formatMoney(priced.total)} before tax. Drag to turn it.
        </p>

        <div ref={view}>
          <StructurePreview3D spec={spec} capture className="mt-4 h-[clamp(300px,52vh,540px)]" />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <a href={`/designs/${token}/build`} className={`${btn} bg-yellow-400 text-slate-950 hover:bg-yellow-300`}>
            <Box className="h-4 w-4" /> Open the 3D build guide
          </a>
          <button type="button" onClick={() => void share()} className={`${btn} border border-slate-700 bg-slate-900 hover:bg-slate-800`}>
            {note ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />} {note ?? "Share the link"}
          </button>
          <button type="button" onClick={() => void plans()} disabled={busy !== null} className={`${btn} border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-60`}>
            {busy === "plans" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} {busy === "plans" ? "Drawing your plans" : "Download the building plans"}
          </button>
          <button type="button" onClick={() => void pdf()} disabled={busy !== null} className={`${btn} border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-60`}>
            {busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download the summary
          </button>
          <a href={`/plans/structures#d=${encodeSpec(spec)}`} className={`${btn} text-yellow-300 hover:bg-yellow-400/10`}>
            <Pencil className="h-4 w-4" /> Open in the designer
          </a>
          <span className="sr-only" aria-live="polite">
            {note}
          </span>
        </div>
        <label className="mt-2 flex items-center gap-2 text-sm text-slate-300">
          <Copy aria-hidden className="h-4 w-4 flex-none" />
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Link to this design" className="min-h-10 w-full max-w-xl rounded-lg bg-slate-800 px-2 text-[13px] text-slate-100" />
        </label>

        <section id="build" aria-labelledby="build-heading" className="mt-8 scroll-mt-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
          <h2 id="build-heading" className="text-lg font-extrabold">
            Get it built
          </h2>
          <p className="mb-4 mt-1 max-w-2xl text-sm text-slate-300">
            Building it yourself? Open the 3D build guide, or download the building plans with the cut list. Want a builder? Find one on Storage Network near you, or send it to someone you know who builds.
          </p>
          <div className="max-w-xl">
            <BuilderFinder designToken={token} kind={spec.kind === "coop" ? "coop" : "shed"} />
          </div>
        </section>

        <section aria-labelledby="design-heading" className="mt-8">
          <h2 id="design-heading" className="text-lg font-extrabold">
            Every choice
          </h2>
          <div className="mt-3 grid items-start gap-3 sm:grid-cols-2">
            {sections.map((s) => (
              <section key={s.id} aria-labelledby={`d-${s.id}`} className="rounded-xl border border-slate-800 bg-slate-900">
                <h3 id={`d-${s.id}`} className="border-b border-slate-800 px-3 py-2.5 text-[15px] font-bold">
                  {s.title}
                </h3>
                <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-1.5 px-3 py-2.5 text-sm">
                  {s.rows.map((r, i) => (
                    <div key={i} className="contents">
                      <dt className="text-slate-400">{r.label}</dt>
                      <dd>{r.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </section>

        <section aria-labelledby="materials-heading" className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="materials-heading" className="text-lg font-extrabold">
              Materials
            </h2>
            <p className="text-2xl font-extrabold tabular-nums">{formatMoney(priced.total)}</p>
          </div>
          <p className="text-xs text-slate-400">{source}. Before tax and delivery.</p>
          <div className="mt-3 grid gap-x-8 md:grid-cols-2">
            {groups.map((g) => (
              <div key={g.label} className="mt-3">
                <h3 className="flex justify-between border-b border-slate-800 pb-1 text-sm font-bold text-slate-200">
                  {g.label} <span className="tabular-nums">{g.subtotal > 0 ? formatMoney(g.subtotal) : ""}</span>
                </h3>
                <ul className="divide-y divide-slate-800">
                  {g.lines.map((l) => (
                    <li key={`${l.group}:${l.key}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-1.5 text-sm">
                      <span className="min-w-0">
                        <b>{l.qty.toLocaleString("en-US")}</b> {l.label}
                        <span className="block text-xs text-slate-400">{l.detail}</span>
                      </span>
                      <span className="text-right tabular-nums">{l.total !== undefined ? formatMoney(l.total) : "—"}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-4 space-y-1 text-xs text-slate-400">
            {notes.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </div>
        </section>

      </main>
    </div>
  );
}
