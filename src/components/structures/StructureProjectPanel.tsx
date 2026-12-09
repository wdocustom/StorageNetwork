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

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Check, Copy, ExternalLink, FolderOpen, Loader2, Mail, MessageSquare, Plus, X } from "lucide-react";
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
  draft: "bg-stone-100 text-stone-700",
  sent: "bg-blue-50 text-blue-800",
  booking: "bg-amber-50 text-amber-800",
  booked: "bg-emerald-50 text-emerald-800",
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
  "mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-[15px] text-stone-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30";
const label = "block text-sm font-medium text-stone-800";

export default function StructureProjectPanel({
  d,
  state,
  installerId,
  materialsTotal,
  onClose,
}: {
  d: Designer;
  state: ProjectState;
  installerId: string;
  materialsTotal: number;
  onClose: () => void;
}) {
  const { project, setProject, setSaved, fields, setFields, setSavedFields, dirty } = state;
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
  const message = link ? `Here's the ${d.spec.kind === "coop" ? "coop" : "shed"} we talked about, with the price and a button to book: ${link}` : "";

  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-stone-900/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex h-full w-full max-w-[460px] flex-col bg-[#fbfaf7] shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-white px-4 py-2">
          <h2 id={titleId} ref={heading} tabIndex={-1} className="text-lg font-extrabold outline-none">
            {tab === "project" ? "Project" : "All projects"}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-xl text-stone-600 hover:bg-stone-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div role="tablist" aria-label="Projects" className="flex gap-1 border-b border-stone-200 bg-white px-3">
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
              className="min-h-11 border-b-2 border-transparent px-3 text-sm font-semibold text-stone-600 aria-selected:border-blue-700 aria-selected:text-stone-900"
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
                <p className="mt-1.5 flex items-center gap-2 text-sm text-stone-600">
                  {project ? <StatusChip status={project.status} /> : null}
                  {project ? (dirty ? "Unsaved changes" : `Saved ${fmtDate(project.updatedAt)}`) : "Not saved yet"}
                </p>
              </div>

              <fieldset className="space-y-3">
                <legend className="text-[15px] font-bold text-stone-900">Customer</legend>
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
                <legend className="text-[15px] font-bold text-stone-900">Your price</legend>
                <label className={label}>
                  Price for the build, what the customer pays in all
                  <span className="mt-1 flex items-center rounded-xl border border-stone-300 bg-white px-3 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/30">
                    <span className="text-stone-500">$</span>
                    <input inputMode="decimal" value={fields.price} onChange={set("price")} placeholder="0" className="min-h-11 w-full bg-transparent pl-1 text-[15px] outline-none" />
                  </span>
                </label>
                <p className="text-sm text-stone-600">
                  Materials come to {formatMoney(materialsTotal)} before tax.
                  {price && deposit !== null ? (
                    <>
                      {" "}
                      To book, the customer pays a <b className="text-stone-900">{formatMoney(deposit)}</b> deposit (your deposit setting), and {formatMoney(Math.max(0, price - deposit))} at the build.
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

              {link && (
                <div className="rounded-xl border border-stone-200 bg-white p-3">
                  <p className="text-[15px] font-bold text-stone-900">Customer link</p>
                  <p className="mt-0.5 text-sm text-stone-600">
                    Shows the design, its basics, your price and the deposit, with a button to book.{dirty ? " Save first so it shows your latest changes." : ""}
                  </p>
                  <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Customer link" className="mt-2 block min-h-11 w-full rounded-lg bg-stone-100 px-2 text-[13px] text-stone-800" />
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => void copy()} className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-3 text-sm font-semibold text-white hover:bg-blue-800">
                      <Copy className="h-4 w-4" /> Copy link
                    </button>
                    <a href={link} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-stone-300 px-3 text-sm font-semibold text-stone-800 hover:bg-stone-50">
                      <ExternalLink className="h-4 w-4" /> See their page
                    </a>
                    {fields.customerEmail && (
                      <a
                        href={`mailto:${encodeURIComponent(fields.customerEmail)}?subject=${encodeURIComponent(`Your ${d.spec.kind === "coop" ? "coop" : "shed"} design`)}&body=${encodeURIComponent(message)}`}
                        onClick={sent}
                        className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-stone-300 px-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                      >
                        <Mail className="h-4 w-4" /> Email it
                      </a>
                    )}
                    {fields.customerPhone && (
                      <a
                        href={`sms:${fields.customerPhone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(message)}`}
                        onClick={sent}
                        className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-stone-300 px-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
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
          <div className="border-t border-stone-200 bg-white px-4 py-3">
            {error && (
              <p role="alert" className="mb-2 text-sm text-red-700">
                {error}
              </p>
            )}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void save()}
                disabled={busy !== null || (!!project && !dirty)}
                className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-stone-900 px-4 font-semibold text-white hover:bg-stone-800 disabled:bg-stone-300 disabled:text-stone-600"
              >
                {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : !dirty ? <Check className="h-4 w-4" /> : null}
                {project ? (dirty ? "Save changes" : "Saved") : "Save project"}
              </button>
              <span aria-live="polite" className="min-w-[6rem] text-sm font-semibold text-emerald-700">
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
      <button type="button" onClick={startNew} className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-stone-400 px-3 text-sm font-semibold text-stone-800 hover:bg-white">
        <Plus className="h-4 w-4" /> New project
      </button>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {list === null && !error && (
        <p className="mt-6 flex items-center justify-center gap-2 text-sm text-stone-600">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading your projects
        </p>
      )}
      {list?.length === 0 && <p className="mt-6 text-center text-sm text-stone-600">No saved projects yet. Save this design to start one.</p>}
      <ul className="mt-3 space-y-2">
        {(list ?? []).map((p) => (
          <li key={p.id} className={`rounded-xl border bg-white ${p.id === current ? "border-blue-600 ring-1 ring-blue-600" : "border-stone-200"}`}>
            <button type="button" onClick={() => open(p.id)} className="block w-full px-3 pb-1 pt-2.5 text-left">
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0 font-semibold text-stone-900">
                  <FolderOpen aria-hidden className="mr-1.5 inline h-4 w-4 align-[-2px] text-stone-400" />
                  {p.name}
                </span>
                <StatusChip status={p.status} />
              </span>
              <span className="mt-0.5 block text-sm text-stone-600">
                {p.headline}
                {p.customerName ? `, for ${p.customerName}` : ""}
              </span>
              <span className="mt-0.5 block text-sm text-stone-500">
                {p.price ? formatMoney(p.price) : "No price yet"}, saved {fmtDate(p.updatedAt)}
              </span>
            </button>
            <div className="flex justify-end gap-1 px-1 pb-1">
              {p.id === current && <span className="mr-auto self-center pl-2 text-xs font-semibold text-blue-700">Open now</span>}
              <button type="button" disabled={busy === p.id} onClick={() => void duplicate(p.id)} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50">
                Duplicate
              </button>
              <button type="button" disabled={busy === p.id} onClick={() => void remove(p)} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
