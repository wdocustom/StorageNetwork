"use client";

import { useState } from "react";
import { ChevronDown, Loader2, Plus, Trash2 } from "lucide-react";
import { saveMyPackages, type ToteBusinessPackage } from "@/app/actions/tote-business";
import { STARTER_PACKAGES, formatCents, type PricingTier } from "@/lib/tote-business";

// Packages and prices. Each saved package is one line with what matters
// (name, totes, prices); tap it to edit, Save folds it back up.

const input =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-yellow-400";
const label = "mb-1 block text-xs font-bold text-slate-400";

type Draft = {
  id?: string;
  name: string;
  description: string;
  tote_count: number;
  dolly_count: number;
  active: boolean;
  tiers: { days: string; price: string }[];
  /** What's included, one per line */
  features: string;
  featured: boolean;
};

const toDraft = (p: ToteBusinessPackage): Draft => ({
  id: p.id,
  name: p.name,
  description: p.description ?? "",
  tote_count: p.tote_count,
  dolly_count: p.dolly_count ?? 0,
  active: p.active,
  features: (p.features ?? []).join("\n"),
  featured: p.featured === true,
  tiers: p.pricing_tiers.map((t) => ({ days: String(t.duration_days), price: (t.price_cents / 100).toFixed(t.price_cents % 100 ? 2 : 0) })),
});

const toInput = (p: Draft) => ({
  id: p.id,
  name: p.name,
  description: p.description,
  tote_count: Number(p.tote_count),
  dolly_count: Number(p.dolly_count),
  active: p.active,
  features: p.features.split("\n"),
  featured: p.featured,
  pricing_tiers: p.tiers.map((t): PricingTier => ({ duration_days: Number(t.days), price_cents: Math.round(Number(t.price) * 100) })),
});

const span = (d: number) => (d % 7 === 0 ? `${d / 7} wk` : `${d} days`);

export default function PricingPanel({ packages, setPackages }: { packages: ToteBusinessPackage[]; setPackages: (p: ToteBusinessPackage[]) => void }) {
  // Open rows hold an edit draft; a new package is a draft with no id.
  const [open, setOpen] = useState<Record<string, Draft>>({});
  const [fresh, setFresh] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ key: string; text: string } | null>(null);

  const saved = packages.map(toDraft);

  /** Save the whole list with one package swapped in (or added, or removed). */
  const commit = async (key: string, list: Draft[]) => {
    setBusy(key);
    setError(null);
    const res = await saveMyPackages(list.map(toInput)).catch(() => ({ ok: false as const, error: "Something went wrong." }));
    setBusy(null);
    if (!res.ok) {
      setError({ key, text: res.error });
      return false;
    }
    setPackages(res.packages);
    return true;
  };

  const save = async (d: Draft) => {
    const key = d.id ?? "new";
    // One "Most popular": marking this one clears the rest
    const others = saved.filter((p) => p.id !== d.id).map((p) => (d.featured ? { ...p, featured: false } : p));
    const list = d.id ? saved.map((p) => (p.id === d.id ? d : others.find((o) => o.id === p.id)!)) : [...others, d];
    if (await commit(key, list)) {
      if (d.id) setOpen(({ [d.id!]: _done, ...rest }) => rest);
      else setFresh(null);
    }
  };

  const remove = async (d: Draft) => {
    if (!d.id) return setFresh(null);
    if (!window.confirm(`Delete the ${d.name || "this"} package?`)) return;
    if (await commit(d.id, saved.filter((p) => p.id !== d.id))) setOpen(({ [d.id!]: _gone, ...rest }) => rest);
  };

  const loadStarters = () =>
    commit(
      "starters",
      STARTER_PACKAGES.map((p, i) => ({
        name: p.name,
        description: p.description,
        tote_count: p.tote_count,
        dolly_count: 0,
        active: true,
        features: "",
        featured: i === 1,
        tiers: p.pricing_tiers.map((t) => ({ days: String(t.duration_days), price: String(t.price_cents / 100) })),
      })),
    );

  return (
    <div className="space-y-3">
      {packages.length === 0 && !fresh && (
        <div className="rounded-2xl border border-dashed border-slate-700 p-5 text-center">
          <p className="font-bold">No packages yet</p>
          <p className="mt-1 text-sm text-slate-400">Start with the three most tote rental businesses use. You can change any of it.</p>
          <button
            type="button"
            onClick={loadStarters}
            disabled={busy === "starters"}
            className="mt-3 inline-flex items-center gap-2 rounded-lg bg-yellow-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
          >
            {busy === "starters" && <Loader2 className="h-4 w-4 animate-spin" />} Use starter packages
          </button>
          {error && error.key === "starters" && <p className="mt-2 text-sm text-red-400" role="alert">{error.text}</p>}
        </div>
      )}

      <ul className="space-y-2">
        {saved.map((p) => {
          const draft = open[p.id!];
          return (
            <li key={p.id} className={`overflow-hidden rounded-2xl border bg-slate-900/60 ${draft ? "border-yellow-400/50" : "border-slate-800"}`}>
              <button
                type="button"
                onClick={() => setOpen((o) => (o[p.id!] ? (({ [p.id!]: _x, ...rest }) => rest)(o) : { ...o, [p.id!]: p }))}
                aria-expanded={!!draft}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-800/40"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={`font-extrabold ${p.active ? "" : "text-slate-400"}`}>{p.name}</span>
                    {p.featured && <span className="rounded-full bg-yellow-400 px-2 py-0.5 text-[11px] font-black text-slate-950">Most popular</span>}
                    {!p.active && <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-400">Hidden</span>}
                  </span>
                  <span className="mt-0.5 block text-sm text-slate-400">
                    {p.tote_count} totes
                    {p.dolly_count > 0 && ` + ${p.dolly_count} ${p.dolly_count === 1 ? "dolly" : "dollies"}`}
                    {p.tiers.map((t) => (
                      <span key={t.days}>
                        {"  ·  "}
                        <span className="text-slate-200">{formatCents(Math.round(Number(t.price) * 100))}</span> {span(Number(t.days))}
                      </span>
                    ))}
                  </span>
                </span>
                <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200 ${draft ? "rotate-180 text-yellow-400" : ""}`} aria-hidden />
                <span className="sr-only">{draft ? "Close" : "Edit"}</span>
              </button>
              {draft && (
                <Editor
                  draft={draft}
                  onChange={(d) => setOpen((o) => ({ ...o, [p.id!]: d }))}
                  onSave={() => save(draft)}
                  onCancel={() => setOpen(({ [p.id!]: _x, ...rest }) => rest)}
                  onDelete={() => remove(draft)}
                  busy={busy === p.id}
                  error={error && error.key === p.id ? error.text : ""}
                />
              )}
            </li>
          );
        })}
        {fresh && (
          <li className="overflow-hidden rounded-2xl border border-yellow-400/50 bg-slate-900/60">
            <p className="px-4 pt-3.5 font-extrabold">New package</p>
            <Editor
              draft={fresh}
              onChange={setFresh}
              onSave={() => save(fresh)}
              onCancel={() => setFresh(null)}
              onDelete={() => setFresh(null)}
              busy={busy === "new"}
              error={error && error.key === "new" ? error.text : ""}
            />
          </li>
        )}
      </ul>

      {!fresh && packages.length > 0 && packages.length < 12 && (
        <button
          type="button"
          onClick={() => setFresh({ name: "", description: "", tote_count: 20, dolly_count: 0, active: true, features: "", featured: false, tiers: [{ days: "7", price: "" }, { days: "14", price: "" }] })}
          className="flex items-center gap-1.5 rounded-lg px-1 py-2 text-sm font-bold text-slate-300 hover:text-white"
        >
          <Plus className="h-4 w-4" /> Add a package
        </button>
      )}
    </div>
  );
}

function Editor({
  draft: p,
  onChange,
  onSave,
  onCancel,
  onDelete,
  busy,
  error,
}: {
  draft: Draft;
  onChange: (d: Draft) => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete: () => void;
  busy: boolean;
  error: string;
}) {
  const edit = (patch: Partial<Draft>) => onChange({ ...p, ...patch });
  const editTier = (k: number, patch: Partial<{ days: string; price: string }>) => edit({ tiers: p.tiers.map((t, j) => (j === k ? { ...t, ...patch } : t)) });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
      className="space-y-4 border-t border-slate-800 px-4 pb-4 pt-4"
    >
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-[1fr_7rem_7rem]">
        <label className="col-span-2 sm:col-span-1">
          <span className={label}>Name</span>
          <input className={input} value={p.name} onChange={(e) => edit({ name: e.target.value })} placeholder="Home" required />
        </label>
        <label>
          <span className={label}>Totes</span>
          <input className={input} inputMode="numeric" value={p.tote_count} onChange={(e) => edit({ tote_count: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
        </label>
        <label>
          <span className={label}>Dollies included</span>
          <input className={input} inputMode="numeric" value={p.dolly_count} onChange={(e) => edit({ dolly_count: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
        </label>
      </div>
      <div>
        <span className={label}>Prices</span>
        <div className="space-y-2">
          {p.tiers.map((t, k) => (
            <div key={k} className="flex items-center gap-2">
              <input className={`${input} !w-16`} inputMode="numeric" value={t.days} onChange={(e) => editTier(k, { days: e.target.value.replace(/\D/g, "") })} aria-label="Days" />
              <span className="whitespace-nowrap text-sm text-slate-400">days for $</span>
              <input className={`${input} !w-24`} inputMode="decimal" value={t.price} onChange={(e) => editTier(k, { price: e.target.value.replace(/[^\d.]/g, "") })} aria-label="Price" />
              {p.tiers.length > 1 && (
                <button type="button" aria-label="Remove this rental length" onClick={() => edit({ tiers: p.tiers.filter((_, j) => j !== k) })} className="p-1 text-slate-500 hover:text-red-400">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
          {p.tiers.length < 6 && (
            <button type="button" onClick={() => edit({ tiers: [...p.tiers, { days: "", price: "" }] })} className="flex items-center gap-1 text-sm font-semibold text-slate-300 hover:text-white">
              <Plus className="h-4 w-4" /> Add a rental length
            </button>
          )}
        </div>
      </div>
      <label className="block">
        <span className={label}>Short description</span>
        <input className={input} value={p.description} onChange={(e) => edit({ description: e.target.value })} placeholder="2–3 bedroom home" />
      </label>
      <label className="block">
        <span className={label}>What&apos;s included, one per line</span>
        <textarea className={`${input} min-h-[5rem]`} value={p.features} onChange={(e) => edit({ features: e.target.value })} placeholder={"2 dollies\nMoving blankets\nDelivery & pickup"} rows={3} />
      </label>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <label className="flex items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={p.active} onChange={(e) => edit({ active: e.target.checked })} className="accent-yellow-400" />
          Show on booking site
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={p.featured} onChange={(e) => edit({ featured: e.target.checked })} className="accent-yellow-400" />
          Most popular
        </label>
      </div>
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      <div className="flex items-center gap-2 border-t border-slate-800 pt-3">
        <button type="button" onClick={onDelete} className="mr-auto flex items-center gap-1 text-sm text-slate-500 hover:text-red-400">
          <Trash2 className="h-4 w-4" /> Delete
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-300 hover:bg-slate-800">
          Cancel
        </button>
        <button type="submit" disabled={busy} className="flex items-center gap-2 rounded-lg bg-yellow-400 px-5 py-2 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
        </button>
      </div>
    </form>
  );
}
