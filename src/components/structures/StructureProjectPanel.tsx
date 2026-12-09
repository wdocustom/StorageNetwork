"use client";

// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the installer's project panel
//
// Opened from the "Project" button in the designer's top bar (installers
// with designer access only). One place for everything about the job:
//
//   This project   name · save · the customer · price and deposit ·
//                  a note for the customer · private notes · the
//                  customer's link (copy, email, text, preview)
//   All projects   open · duplicate · remove · start a new one
//
// The design itself is saved with the project; the link shows the customer
// the basics, the price and the deposit, and lets them book.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Box, Check, Copy, ExternalLink, FileText, FolderOpen, Loader2, Mail, MessageSquare, Plus, X } from "lucide-react";
import { downloadPlans } from "@/components/structures/plans-download";
import type { Designer } from "@/components/structures/useStructureDesigner";
import { formatMoney } from "@/components/structures/StructureMaterials";
import { getDepositAmount } from "@/app/actions/fee-engine";
import {
  archiveStructureProject,
  duplicateStructureProject,
  listStructureProjects,
  markStructureProjectSent,
  saveStructureProject,
  type Project,
  type ProjectListItem,
} from "@/app/actions/structure-projects";
import { PROJECT_STATUS_LABEL, projectHeadline, type ProjectStatus } from "@/lib/structures/projects";
import { buildProgress, progressSteps } from "@/lib/structures/build-progress";

interface Fields {
  name: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  siteAddress: string;
  siteZip: string;
  price: string;
  customerNote: string;
  notes: string;
}

const fieldsOf = (p: Project | null, fallbackName: string): Fields => ({
  name: p?.name ?? fallbackName,
  customerName: p?.customerName ?? "",
  customerEmail: p?.customerEmail ?? "",
  customerPhone: p?.customerPhone ?? "",
  siteAddress: p?.siteAddress ?? "",
  siteZip: p?.siteZip ?? "",
  price: p?.price != null ? String(p.price) : "",
  customerNote: p?.customerNote ?? "",
  notes: p?.notes ?? "",
});

const priceOf = (s: string): number | null => {
  const n = Number.parseFloat(s.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
};

const STATUS_STYLE: Record<ProjectStatus, string> = {
  draft: "bg-slate-800 text-slate-200",
  sent: "bg-yellow-400/10 text-yellow-200",
  booking: "bg-amber-400/10 text-amber-200",
  booked: "bg-emerald-500/10 text-emerald-200",
};

function StatusChip({ status }: { status: ProjectStatus }) {
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}>{PROJECT_STATUS_LABEL[status]}</span>;
}

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** The project state the designer's top bar needs, and the panel's props */
export function useProject(d: Designer, initial: Project | null) {
  const [project, setProject] = useState<Project | null>(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(initial?.spec ?? null));
  const [fields, setFields] = useState<Fields>(() => fieldsOf(initial, ""));
  const [savedFields, setSavedFields] = useState(fields);
  const dirty = !project || JSON.stringify(d.spec) !== saved || JSON.stringify(fields) !== JSON.stringify(savedFields);
  return { project, setProject, saved, setSaved, fields, setFields, savedFields, setSavedFields, dirty };
}

export type ProjectState = ReturnType<typeof useProject>;

const input =
  "mt-1 block min-h-11 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-[15px] text-white outline-none focus:border-yellow-400 focus:ring-2 focus:ring-yellow-400/30";
const label = "block text-sm font-medium text-slate-100";

export default function StructureProjectPanel({
  d,
  state,
  installerId,
  materialsTotal,
  onClose,
  picture,
}: {
  d: Designer;
  state: ProjectState;
  installerId: string;
  materialsTotal: number;
  onClose: () => void;
  /** Draws the 3D view and hands back its canvas, for the plans' cover */
  picture?: () => HTMLCanvasElement | null;
}) {
  const { project, setProject, setSaved, fields, setFields, setSavedFields, dirty } = state;
  // The saved design's steps against the marks from the guide
  const built = useMemo(() => {
    if (!project || Object.keys(project.buildDone).length === 0) return null;
    const p = buildProgress(progressSteps(project.spec), project.buildDone);
    return p.done > 0 ? { done: p.done, total: p.total } : null;
  }, [project]);
  const [tab, setTab] = useState<"project" | "all">("project");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  useEffect(() => {
    if (!note) return;
    const id = window.setTimeout(() => setNote(null), 2500);
    return () => window.clearTimeout(id);
  }, [note]);

  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setFields((f) => ({ ...f, [k]: e.target.value }));

  // The deposit the customer will pay, from the installer's own deposit setting
  const price = priceOf(fields.price);
  const [deposit, setDeposit] = useState<number | null>(null);
  useEffect(() => {
    if (!price) return setDeposit(null);
    let live = true;
    const id = window.setTimeout(() => {
      getDepositAmount(price, installerId)
        .then((n) => live && setDeposit(n))
        .catch(() => live && setDeposit(null));
    }, 400);
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [price, installerId]);

  const save = useCallback(async () => {
    setBusy("save");
    setError(null);
    const name = fields.name.trim() || `${fields.customerName.trim() || "New"}: ${projectHeadline(d.spec)}`;
    const res = await saveStructureProject({
      id: project?.id ?? null,
      spec: d.spec,
      fields: { ...fields, name, price: priceOf(fields.price) },
    });
    setBusy(null);
    if (!res.ok) return setError(res.error);
    const p = res.project;
    const f = fieldsOf(p, name);
    setProject(p);
    setSaved(JSON.stringify(p.spec));
    setFields(f);
    setSavedFields(f);
    setNote("Saved");
    // The address opens this project again (keeping the design hash)
    const url = new URL(window.location.href);
    url.searchParams.set("project", p.id);
    window.history.replaceState(window.history.state, "", url);
  }, [d.spec, fields, project, setProject, setSaved, setFields, setSavedFields]);

  const link = project ? `${window.location.origin}/projects/${project.shareToken}` : null;
  const sent = useCallback(() => {
    if (!project) return;
    void markStructureProjectSent(project.id);
    if (project.status === "draft") setProject({ ...project, status: "sent" });
  }, [project, setProject]);
  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setNote("Link copied");
      sent();
    } catch {
      setError("Couldn't copy. Select the link and copy it.");
    }
  };
  // The build: the 3D guide and the plans, from the saved project
  const [plansBusy, setPlansBusy] = useState(false);
  const plans = async () => {
    if (!project || plansBusy) return;
    setPlansBusy(true);
    setError(null);
    try {
      let image: string | null = null;
      let imageRatio: number | undefined;
      try {
        const c = picture?.();
        if (c && c.width > 0) {
          image = c.toDataURL("image/jpeg", 0.88);
          imageRatio = c.height / c.width;
        }
      } catch {
        // No picture on the cover, then
      }
      await downloadPlans({
        name: project.name,
        spec: project.spec,
        source: { project: project.id },
        link: `${window.location.origin}/projects/${project.shareToken}`,
        guideLink: `${window.location.origin}/plans/structures/build/${project.id}`,
        image,
        imageRatio,
      });
    } catch {
      setError("Couldn't make the plans. Try again.");
    } finally {
      setPlansBusy(false);
    }
  };
  const message = link ? `Here's the ${d.spec.kind === "coop" ? "coop" : "shed"} we talked about, with the price and a button to book: ${link}` : "";

  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-black/50" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex h-full w-full max-w-[460px] flex-col bg-slate-950 shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-4 py-2">
          <h2 id={titleId} ref={heading} tabIndex={-1} className="text-lg font-extrabold outline-none">
            {tab === "project" ? "Project" : "All projects"}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-xl text-slate-300 hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div role="tablist" aria-label="Projects" className="flex gap-1 border-b border-slate-800 bg-slate-900 px-3">
          {(
            [
              ["project", project ? "This project" : "Save this design"],
              ["all", "All projects"],
            ] as const
          ).map(([id, text]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className="min-h-11 border-b-2 border-transparent px-3 text-sm font-semibold text-slate-300 aria-selected:border-yellow-400 aria-selected:text-white"
            >
              {text}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {tab === "all" ? (
            <AllProjects current={project?.id ?? null} dirty={dirty} onClose={onClose} />
          ) : (
            <div className="space-y-6">
              <div>
                <label className={label}>
                  Project name
                  <input value={fields.name} onChange={set("name")} placeholder={`e.g. Smith: ${projectHeadline(d.spec)}`} maxLength={120} className={input} />
                </label>
                <p className="mt-1.5 flex items-center gap-2 text-sm text-slate-300">
                  {project ? <StatusChip status={project.status} /> : null}
                  {project ? (dirty ? "Unsaved changes" : `Saved ${fmtDate(project.updatedAt)}`) : "Not saved yet"}
                </p>
              </div>

              <fieldset className="space-y-3">
                <legend className="text-[15px] font-bold text-white">Customer</legend>
                <label className={label}>
                  Name
                  <input value={fields.customerName} onChange={set("customerName")} autoComplete="off" maxLength={120} className={input} />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={label}>
                    Email
                    <input type="email" inputMode="email" value={fields.customerEmail} onChange={set("customerEmail")} autoComplete="off" maxLength={200} className={input} />
                  </label>
                  <label className={label}>
                    Phone
                    <input type="tel" inputMode="tel" value={fields.customerPhone} onChange={set("customerPhone")} autoComplete="off" maxLength={40} className={input} />
                  </label>
                </div>
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7rem]">
                  <label className={label}>
                    Site address
                    <input value={fields.siteAddress} onChange={set("siteAddress")} autoComplete="off" maxLength={300} className={input} />
                  </label>
                  <label className={label}>
                    ZIP
                    <input inputMode="numeric" value={fields.siteZip} onChange={(e) => setFields((f) => ({ ...f, siteZip: e.target.value.replace(/\D/g, "").slice(0, 5) }))} autoComplete="off" className={input} />
                  </label>
                </div>
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-[15px] font-bold text-white">Your price</legend>
                <label className={label}>
                  Price for the build, what the customer pays in all
                  <span className="mt-1 flex items-center rounded-xl border border-slate-700 bg-slate-900 px-3 focus-within:border-yellow-400 focus-within:ring-2 focus-within:ring-yellow-400/30">
                    <span className="text-slate-400">$</span>
                    <input inputMode="decimal" value={fields.price} onChange={set("price")} placeholder="0" className="min-h-11 w-full bg-transparent pl-1 text-[15px] outline-none" />
                  </span>
                </label>
                <p className="text-sm text-slate-300">
                  Materials come to {formatMoney(materialsTotal)} before tax.
                  {price && deposit !== null ? (
                    <>
                      {" "}
                      To book, the customer pays a <b className="text-white">{formatMoney(deposit)}</b> deposit (your deposit setting), and {formatMoney(Math.max(0, price - deposit))} at the build.
                    </>
                  ) : price ? (
                    " To book, the customer pays your usual deposit, and the rest at the build."
                  ) : (
                    " Set a price so the customer can book and pay the deposit."
                  )}
                </p>
              </fieldset>

              <label className={label}>
                Note for the customer
                <textarea value={fields.customerNote} onChange={set("customerNote")} rows={3} maxLength={2000} placeholder="Shown on their page: what's included, timing, site prep." className={`${input} py-2`} />
              </label>
              <label className={label}>
                Private notes
                <textarea value={fields.notes} onChange={set("notes")} rows={2} maxLength={4000} placeholder="Only you see these." className={`${input} py-2`} />
              </label>

              {project && (
                <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
                  <p className="text-[15px] font-bold text-white">For the build</p>
                  <p className="mt-0.5 text-sm text-slate-300">
                    The building plans (drawings, every step, the cut list) and the step-by-step 3D guide for you and your crew, from the saved project.
                    {dirty ? " Save first so they show your latest changes." : ""}
                  </p>
                  {built && (
                    <p className="mt-2 text-sm font-semibold text-emerald-300">
                      {built.done === built.total ? "Every step is done." : `${built.done} of ${built.total} steps done.`}{" "}
                      <span className="font-normal text-slate-300">Your customer sees this on their page.</span>
                    </p>
                  )}
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <a href={`/plans/structures/build/${project.id}`} className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-yellow-400 px-3 text-sm font-semibold text-slate-950 hover:bg-yellow-300">
                      <Box className="h-4 w-4" /> 3D build guide
                    </a>
                    <button type="button" onClick={() => void plans()} disabled={plansBusy} className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-700 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800 disabled:opacity-60">
                      {plansBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} Building plans
                    </button>
                  </div>
                </div>
              )}

              {link && (
                <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
                  <p className="text-[15px] font-bold text-white">Customer link</p>
                  <p className="mt-0.5 text-sm text-slate-300">
                    Shows the design, its basics, your price and the deposit, with a button to book, and how far the build is once you mark steps done in the 3D guide.{dirty ? " Save first so it shows your latest changes." : ""}
                  </p>
                  <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Customer link" className="mt-2 block min-h-11 w-full rounded-lg bg-slate-800 px-2 text-[13px] text-slate-100" />
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => void copy()} className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-yellow-400 px-3 text-sm font-semibold text-slate-950 hover:bg-yellow-300">
                      <Copy className="h-4 w-4" /> Copy link
                    </button>
                    <a href={link} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-700 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800">
                      <ExternalLink className="h-4 w-4" /> See their page
                    </a>
                    {fields.customerEmail && (
                      <a
                        href={`mailto:${encodeURIComponent(fields.customerEmail)}?subject=${encodeURIComponent(`Your ${d.spec.kind === "coop" ? "coop" : "shed"} design`)}&body=${encodeURIComponent(message)}`}
                        onClick={sent}
                        className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-700 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800"
                      >
                        <Mail className="h-4 w-4" /> Email it
                      </a>
                    )}
                    {fields.customerPhone && (
                      <a
                        href={`sms:${fields.customerPhone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(message)}`}
                        onClick={sent}
                        className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-700 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800"
                      >
                        <MessageSquare className="h-4 w-4" /> Text it
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {tab === "project" && (
          <div className="border-t border-slate-800 bg-slate-900 px-4 py-3">
            {error && (
              <p role="alert" className="mb-2 text-sm text-red-300">
                {error}
              </p>
            )}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void save()}
                disabled={busy !== null || (!!project && !dirty)}
                className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-yellow-400 px-4 font-bold text-slate-950 hover:bg-yellow-300 disabled:bg-slate-800 disabled:text-slate-400"
              >
                {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : !dirty ? <Check className="h-4 w-4" /> : null}
                {project ? (dirty ? "Save changes" : "Saved") : "Save project"}
              </button>
              <span aria-live="polite" className="min-w-[6rem] text-sm font-semibold text-emerald-400">
                {note}
              </span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function AllProjects({ current, dirty, onClose }: { current: string | null; dirty: boolean; onClose: () => void }) {
  const [list, setList] = useState<ProjectListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    const res = await listStructureProjects();
    if (res.ok) setList(res.projects);
    else setError(res.error);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const leave = (msg = "Leave this project? Your unsaved changes will be lost.") => !dirty || window.confirm(msg);
  const open = (id: string) => {
    if (id === current) return onClose();
    if (leave()) window.location.assign(`/plans/structures?project=${id}`);
  };
  const startNew = () => {
    if (leave()) window.location.assign("/plans/structures?new=1");
  };
  const duplicate = async (id: string) => {
    setBusy(id);
    const res = await duplicateStructureProject(id);
    setBusy(null);
    if (!res.ok) return setError(res.error);
    if (leave()) window.location.assign(`/plans/structures?project=${res.project.id}`);
    else void load();
  };
  const remove = async (p: ProjectListItem) => {
    if (!window.confirm(`Remove "${p.name}"? Its customer link will stop working.`)) return;
    setBusy(p.id);
    const res = await archiveStructureProject(p.id);
    setBusy(null);
    if (!res.ok) return setError(res.error);
    if (p.id === current) window.location.assign("/plans/structures?new=1");
    else void load();
  };

  return (
    <div>
      <button type="button" onClick={startNew} className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-600 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800">
        <Plus className="h-4 w-4" /> New project
      </button>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-300">
          {error}
        </p>
      )}
      {list === null && !error && (
        <p className="mt-6 flex items-center justify-center gap-2 text-sm text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading your projects
        </p>
      )}
      {list?.length === 0 && <p className="mt-6 text-center text-sm text-slate-300">No saved projects yet. Save this design to start one.</p>}
      <ul className="mt-3 space-y-2">
        {(list ?? []).map((p) => (
          <li key={p.id} className={`rounded-xl border bg-slate-900 ${p.id === current ? "border-yellow-400 ring-1 ring-yellow-400" : "border-slate-800"}`}>
            <button type="button" onClick={() => open(p.id)} className="block w-full px-3 pb-1 pt-2.5 text-left">
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0 font-semibold text-white">
                  <FolderOpen aria-hidden className="mr-1.5 inline h-4 w-4 align-[-2px] text-slate-500" />
                  {p.name}
                </span>
                <StatusChip status={p.status} />
              </span>
              <span className="mt-0.5 block text-sm text-slate-300">
                {p.headline}
                {p.customerName ? `, for ${p.customerName}` : ""}
              </span>
              <span className="mt-0.5 block text-sm text-slate-400">
                {p.price ? formatMoney(p.price) : "No price yet"}, saved {fmtDate(p.updatedAt)}
              </span>
              {p.progress && (
                <span className="mt-0.5 block text-sm font-semibold text-emerald-300">
                  {p.progress.done === p.progress.total ? "Built" : `${p.progress.done} of ${p.progress.total} steps built`}
                </span>
              )}
            </button>
            <div className="flex justify-end gap-1 px-1 pb-1">
              {p.id === current && <span className="mr-auto self-center pl-2 text-xs font-semibold text-yellow-300">Open now</span>}
              <button type="button" disabled={busy === p.id} onClick={() => void duplicate(p.id)} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-yellow-300 hover:bg-yellow-400/10 disabled:opacity-50">
                Duplicate
              </button>
              <button type="button" disabled={busy === p.id} onClick={() => void remove(p)} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-red-300 hover:bg-red-500/10 disabled:opacity-50">
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
