"use client";

// Pricing: packages first, one row each. Below them, what goes on top of a
// package: extras, discount codes, delivery times. Each opens on its own
// page. Addresses: ?tab=pricing#p-<id>, #p-new, #extras, #x-<id>, #x-new,
// #codes, #code-<id>, #code-new, #times

import { useCallback, useEffect, useState } from "react";
import { ChevronRight, Clock, Loader2, Plus, Tag, Trash2, Truck, CirclePlus, X } from "lucide-react";
import {
  deleteMyDiscount,
  listMyDiscounts,
  saveMyDiscount,
  saveMyExtras,
  saveMyPackages,
  saveMyTimeWindows,
  setMyDiscountActive,
  type ToteBusinessPackage,
} from "@/app/actions/tote-business";
import { STARTER_PACKAGES, formatCents, type PricingTier } from "@/lib/tote-business";
import { EXTRA_LIMITS, EXTRA_SUGGESTIONS, type ToteExtra } from "@/lib/tote-extras";
import { WINDOW_LIMITS, WINDOW_SUGGESTIONS, cleanCode, discountLabel, type ToteDiscount } from "@/lib/tote-discounts";
import { AreaBar, MenuRow, Spinner, Toast, barAction, groupTitle, list, localToday, row, shortDay, usePlace } from "./area-ui";
import { SaveBar, card, input, label, type SaveNote } from "./settings-ui";

const MAX_PACKAGES = 12;
const money = (cents: number) => (cents / 100).toFixed(cents % 100 ? 2 : 0);
const digits = (s: string) => s.replace(/\D/g, "");
const decimal = (s: string) => s.replace(/[^\d.]/g, "");
const span = (d: number) => (d % 7 ? `${d} ${d === 1 ? "day" : "days"}` : d === 7 ? "1 week" : `${d / 7} weeks`);
const OOPS = "Something went wrong. Try again.";

// Typed and not saved: kept if they step away from the page (until a reload)
const drafts = new Map<string, unknown>();
function useDraft<T>(id: string, start: T) {
  const [value, setValue] = useState<T>(() => (drafts.get(id) as T | undefined) ?? start);
  const dirty = JSON.stringify(value) !== JSON.stringify(start);
  const set = (v: T) => {
    setValue(v);
    if (JSON.stringify(v) === JSON.stringify(start)) drafts.delete(id);
    else drafts.set(id, v);
  };
  return [value, set, dirty] as const;
}
const unsavedNote = <span className="font-semibold text-yellow-400">Changes not saved</span>;

// ── Packages ─────────────────────────────────────────────────────────────

type PackageDraft = {
  name: string;
  description: string;
  totes: string;
  dollies: string;
  active: boolean;
  featured: boolean;
  /** What's included, one per line */
  features: string;
  tiers: { days: string; price: string }[];
};
const packageDraft = (p: ToteBusinessPackage): PackageDraft => ({
  name: p.name,
  description: p.description ?? "",
  totes: String(p.tote_count),
  dollies: String(p.dolly_count ?? 0),
  active: p.active,
  featured: p.featured === true,
  features: (p.features ?? []).join("\n"),
  tiers: p.pricing_tiers.map((t) => ({ days: String(t.duration_days), price: money(t.price_cents) })),
});
const NEW_PACKAGE: PackageDraft = { name: "", description: "", totes: "20", dollies: "0", active: true, featured: false, features: "", tiers: [{ days: "7", price: "" }, { days: "14", price: "" }] };
type PackageInput = Parameters<typeof saveMyPackages>[0][number];
const asInput = (p: ToteBusinessPackage): PackageInput => ({ ...p, description: p.description ?? "" });
const fromDraft = (d: PackageDraft, id?: string): PackageInput => ({
  id,
  name: d.name,
  description: d.description,
  tote_count: Number(d.totes),
  dolly_count: Number(d.dollies),
  active: d.active,
  featured: d.featured,
  features: d.features.split("\n"),
  // A blank price isn't a free one
  pricing_tiers: d.tiers.map((t): PricingTier => ({ duration_days: Number(t.days), price_cents: Math.round(Number(t.price || "x") * 100) })),
});

// ── Extras ───────────────────────────────────────────────────────────────

type Kind = "item" | "days" | "totes" | "dollies";
const KIND_START: Record<Kind, string> = { item: "", days: "7", totes: "10", dollies: "1" };
type ExtraDraft = { name: string; price: string; max: string; kind: Kind; amount: string; own: string };
const extraDraft = (x: Omit<ToteExtra, "id">): ExtraDraft => ({
  name: x.name,
  price: money(x.price_cents),
  max: String(x.max_qty),
  kind: x.adds_days ? "days" : x.adds_totes ? "totes" : x.adds_dollies ? "dollies" : "item",
  amount: String(x.adds_days || x.adds_totes || x.adds_dollies || ""),
  own: x.stock === undefined ? "" : String(x.stock),
});
const NEW_EXTRA: ExtraDraft = { name: "", price: "", max: "1", kind: "item", amount: "", own: "" };
const extraLine = (x: ToteExtra) =>
  [
    x.adds_days ? `Adds ${span(x.adds_days)}` : x.adds_totes ? `Adds ${x.adds_totes} totes` : x.adds_dollies ? `Adds ${x.adds_dollies} ${x.adds_dollies === 1 ? "dolly" : "dollies"}` : "",
    x.max_qty > 1 ? `up to ${x.max_qty} per booking` : "one per booking",
    x.stock !== undefined ? `you own ${x.stock.toLocaleString("en-US")}` : "",
  ]
    .filter(Boolean)
    .join(", ")
    .replace(/^./, (c) => c.toUpperCase());

// ── Codes ────────────────────────────────────────────────────────────────

const codeState = (d: ToteDiscount, today: string) => (!d.active ? "Off" : d.expires_on && d.expires_on < today ? "Ended" : d.max_uses !== null && (d.uses ?? 0) >= d.max_uses ? "Used up" : "On");
const codeLine = (d: ToteDiscount, today: string) =>
  `Used ${d.uses ?? 0}${d.max_uses !== null ? ` of ${d.max_uses}` : ""} ${(d.uses ?? 0) === 1 && d.max_uses === null ? "time" : "times"}${d.expires_on ? `, ${d.expires_on < today ? "ended" : "ends"} ${shortDay(d.expires_on)}` : ""}`;

export default function PricingPanel({
  packages,
  setPackages,
  extras,
  onExtras,
  windows,
  onWindows,
  deliveryLine,
  onDelivery,
  page,
  onPage,
  onBack,
  onHome,
}: {
  packages: ToteBusinessPackage[];
  setPackages: (p: ToteBusinessPackage[]) => void;
  extras: ToteExtra[];
  onExtras: (x: ToteExtra[]) => void;
  windows: string[];
  onWindows: (w: string[]) => void;
  /** What delivery costs now; it's set in Settings */
  deliveryLine: string;
  onDelivery: () => void;
  page: string | null;
  onPage: (id: string) => void;
  onBack: () => void;
  onHome: () => void;
}) {
  const [codes, setCodes] = useState<ToteDiscount[] | null>(null);
  const [codesFailed, setCodesFailed] = useState(false);
  const [today, setToday] = useState(localToday);
  const [toast, setToast] = useState("");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const loadCodes = useCallback(() => {
    setCodesFailed(false);
    listMyDiscounts()
      .then(setCodes)
      .catch(() => setCodesFailed(true));
  }, []);
  useEffect(() => {
    setToday(localToday());
    loadCodes();
  }, [loadCodes]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const pkg = page?.startsWith("p-") ? packages.find((p) => `p-${p.id}` === page) : undefined;
  const extra = page?.startsWith("x-") ? extras.find((x) => `x-${x.id}` === page) : undefined;
  const code = page?.startsWith("code-") ? codes?.find((c) => `code-${c.id}` === page) : undefined;
  const waiting = !!page?.startsWith("code-") && page !== "code-new" && codes === null && !codesFailed;
  const at = pkg || extra || code || waiting || ["p-new", "x-new", "code-new", "extras", "codes", "times"].includes(page ?? "") ? page : null;
  const { heading, leaving } = usePlace(at);
  const open = (id: string) => {
    leaving();
    setToast("");
    onPage(id);
  };
  const done = (text: string) => {
    setToast(text);
    onBack();
  };

  const h1 = (text: string) => (
    <h1 ref={heading} tabIndex={-1} className="mb-4 text-2xl font-black outline-none">
      {text}
    </h1>
  );
  const add = (id: string, text: string) => (
    <button type="button" onClick={() => open(id)} className={barAction}>
      <Plus className="h-4 w-4" strokeWidth={3} aria-hidden /> {text}
    </button>
  );

  const starters = async () => {
    setStarting(true);
    setError("");
    const res = await saveMyPackages(STARTER_PACKAGES.map((p, i) => ({ ...p, dolly_count: 0, active: true, features: [], featured: i === 1 }))).catch(() => ({ ok: false as const, error: OOPS }));
    setStarting(false);
    if (!res.ok) return setError(res.error);
    setPackages(res.packages);
    setToast("Added three packages. Tap one to set your prices.");
  };

  const codesOn = codes?.filter((c) => codeState(c, today) === "On").length ?? 0;
  const unusedExtras = EXTRA_SUGGESTIONS.filter((s) => !extras.some((x) => x.name.trim().toLowerCase() === s.name.toLowerCase()));

  return (
    <div className="mx-auto max-w-2xl">
      {at === null ? (
        <>
          <AreaBar back="Home" onBack={onHome}>
            {packages.length > 0 && packages.length < MAX_PACKAGES && add("p-new", "Add package")}
          </AreaBar>
          {h1("Pricing")}
          <div className="space-y-6">
            {packages.length === 0 ? (
              <div className="rounded-2xl bg-slate-900 p-4 text-sm text-slate-300">
                <p className="text-base font-bold text-white">What will you rent?</p>
                <p className="mt-1">Start with three common packages, for a studio, a home and a big move. You can change any of it.</p>
                <button type="button" onClick={starters} disabled={starting} className="mt-3 flex min-h-11 items-center gap-2 rounded-xl bg-yellow-400 px-5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
                  {starting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Use the three packages
                </button>
                <button type="button" onClick={() => open("p-new")} className="mt-1 min-h-11 font-semibold text-yellow-400">
                  Make my own
                </button>
                {error && (
                  <p className="mt-1 text-red-400" role="alert">
                    {error}
                  </p>
                )}
              </div>
            ) : (
              <section aria-labelledby="packages">
                <h2 id="packages" className={groupTitle}>
                  Packages
                </h2>
                <ul className={list}>
                  {packages.map((p) => (
                    <li key={p.id}>
                      <button type="button" onClick={() => open(`p-${p.id}`)} className={row}>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2">
                            <span className={`text-base font-extrabold ${p.active ? "" : "text-slate-400"}`}>{p.name}</span>
                            {!p.active ? <span className="text-sm font-semibold text-slate-400">Hidden</span> : p.featured && <span className="text-sm font-semibold text-yellow-400">Most popular</span>}
                          </span>
                          <span className="block text-sm text-slate-400">
                            {drafts.has(`p-${p.id}`) ? unsavedNote : `${p.tote_count} totes${p.dolly_count ? `, ${p.dolly_count} ${p.dolly_count === 1 ? "dolly" : "dollies"}` : ""}`}
                          </span>
                          <span className="mt-1 flex flex-wrap gap-x-4 text-sm text-slate-400">
                            {p.pricing_tiers.map((t) => (
                              <span key={t.duration_days}>
                                <b className="text-base text-white">{formatCents(t.price_cents)}</b> {span(t.duration_days)}
                              </span>
                            ))}
                          </span>
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section aria-labelledby="more-pricing">
              <h2 id="more-pricing" className={groupTitle}>
                For every booking
              </h2>
              <ul className={list}>
                <MenuRow icon={CirclePlus} title="Extras" now={extras.length ? extras.map((x) => x.name).join(", ") : "None yet"} onOpen={() => open("extras")} />
                <MenuRow icon={Truck} title="Delivery charges" now={deliveryLine} onOpen={onDelivery} />
                <MenuRow icon={Clock} title="Delivery times" now={windows.length ? `${windows.length} ${windows.length === 1 ? "choice" : "choices"}` : "You arrange it"} onOpen={() => open("times")} />
                <MenuRow icon={Tag} title="Discount codes" now={codes === null ? "" : codes.length ? `${codesOn} on` : "None yet"} onOpen={() => open("codes")} />
              </ul>
            </section>
          </div>
        </>
      ) : at === "extras" ? (
        <>
          <AreaBar back="Pricing" onBack={onBack}>
            {extras.length < EXTRA_LIMITS.maxExtras && add("x-new", "Add extra")}
          </AreaBar>
          {h1("Extras")}
          <p className="-mt-2 mb-4 text-sm text-slate-300">Customers can add these to any package at checkout.</p>
          <div className="space-y-6">
            {extras.length > 0 && (
              <ul className={list}>
                {extras.map((x) => (
                  <li key={x.id}>
                    <button type="button" onClick={() => open(`x-${x.id}`)} className={`${row} min-h-14`}>
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">{x.name}</span>
                        <span className="block text-sm text-slate-400">{drafts.has(`x-${x.id}`) ? unsavedNote : extraLine(x)}</span>
                      </span>
                      <span className="shrink-0 font-bold">{x.price_cents ? formatCents(x.price_cents) : "Free"}</span>
                      <ChevronRight className="-ml-1.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {unusedExtras.length > 0 && extras.length < EXTRA_LIMITS.maxExtras && (
              <section aria-labelledby="ideas">
                <h2 id="ideas" className={groupTitle}>
                  Common ones to start from
                </h2>
                <div className="flex flex-wrap gap-2">
                  {unusedExtras.map((s) => (
                    <button
                      key={s.name}
                      type="button"
                      onClick={() => {
                        drafts.set("x-new", extraDraft(s));
                        open("x-new");
                      }}
                      className="min-h-11 rounded-full bg-slate-800 px-4 text-sm font-semibold hover:bg-slate-700"
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </>
      ) : at === "codes" ? (
        <>
          <AreaBar back="Pricing" onBack={onBack}>
            {add("code-new", "New code")}
          </AreaBar>
          {h1("Discount codes")}
          <p className="-mt-2 mb-4 text-sm text-slate-300">For realtors, repeat customers or a post. Customers type the code at checkout.</p>
          {codesFailed ? (
            <div className="rounded-2xl bg-slate-900 p-4 text-sm">
              <p>We couldn&apos;t load your codes.</p>
              <button type="button" onClick={loadCodes} className="mt-1 min-h-11 font-semibold text-yellow-400">
                Try again
              </button>
            </div>
          ) : codes === null ? (
            <Spinner />
          ) : codes.length ? (
            <ul className={list}>
              {codes.map((c) => {
                const state = codeState(c, today);
                return (
                  <li key={c.id}>
                    <button type="button" onClick={() => open(`code-${c.id}`)} className={`${row} min-h-14`}>
                      <span className="min-w-0 flex-1">
                        <span className="block break-all font-bold">
                          {c.code} <span className="font-normal text-slate-300">{discountLabel(c)}</span>
                        </span>
                        <span className="block text-sm text-slate-400">{drafts.has(`code-${c.id}`) ? unsavedNote : codeLine(c, today)}</span>
                      </span>
                      <span className={`shrink-0 text-sm font-semibold ${state === "On" ? "text-emerald-300" : "text-slate-400"}`}>{state}</span>
                      <ChevronRight className="-ml-1.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded-2xl bg-slate-900 p-4 text-sm text-slate-300">No codes yet. A code for each realtor shows you who sends the most moves.</p>
          )}
        </>
      ) : at === "times" ? (
        <>
          <AreaBar back="Pricing" onBack={onBack} />
          {h1("Delivery times")}
          <TimesPage windows={windows} onSaved={onWindows} />
        </>
      ) : waiting ? (
        <>
          <AreaBar back="Discount codes" onBack={onBack} />
          <Spinner />
        </>
      ) : at.startsWith("p-") ? (
        <>
          <AreaBar back="Pricing" onBack={onBack} />
          {h1(pkg?.name ?? "New package")}
          <PackagePage key={at} id={at} pkg={pkg} packages={packages} onSaved={(all, text) => (setPackages(all), done(text))} />
        </>
      ) : at.startsWith("x-") ? (
        <>
          <AreaBar back="Extras" onBack={onBack} />
          {h1(extra?.name ?? "New extra")}
          <ExtraPage key={at} id={at} extra={extra} extras={extras} onSaved={(all, text) => (onExtras(all), done(text))} />
        </>
      ) : (
        <>
          <AreaBar back="Discount codes" onBack={onBack} />
          {h1(code?.code ?? "New code")}
          <CodePage
            key={at}
            id={at}
            code={code}
            today={today}
            onChanged={(c) => setCodes((l) => l?.map((x) => (x.id === c.id ? c : x)) ?? l)}
            onSaved={(c) => {
              setCodes((l) => (code ? (l ?? []).map((x) => (x.id === c.id ? c : x)) : [c, ...(l ?? [])]));
              done(code ? `Saved ${c.code}.` : `${c.code} is ready to share.`);
            }}
            onDeleted={(c) => {
              setCodes((l) => l?.filter((x) => x.id !== c.id) ?? l);
              done(`Deleted ${c.code}.`);
            }}
          />
        </>
      )}
      <Toast>{toast}</Toast>
    </div>
  );
}

// ── Pages ────────────────────────────────────────────────────────────────

function DeleteButton({ busy, onClick, children }: { busy: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" disabled={busy} onClick={onClick} className="flex min-h-11 items-center gap-2 px-1 text-sm font-semibold text-slate-400 hover:text-red-400 disabled:opacity-60">
      <Trash2 className="h-4 w-4" aria-hidden /> {children}
    </button>
  );
}

function Check({ on, onChange, title, children }: { on: boolean; onChange: (on: boolean) => void; title: string; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-yellow-400" />
      <span className="text-sm">
        <span className="block font-semibold">{title}</span>
        <span className="block text-slate-400">{children}</span>
      </span>
    </label>
  );
}

const Dollars = ({ value, onChange, name, className = "" }: { value: string; onChange: (v: string) => void; name: string; className?: string }) => (
  <span className={`flex items-center rounded-lg border border-slate-700 bg-slate-900 focus-within:border-yellow-400 ${className}`}>
    <span className="pl-3 text-slate-400" aria-hidden>
      $
    </span>
    <input className="w-full min-w-0 bg-transparent px-2 py-2.5 text-base text-white outline-none" inputMode="decimal" value={value} onChange={(e) => onChange(decimal(e.target.value))} aria-label={name} />
  </span>
);

function PackagePage({ id, pkg, packages, onSaved }: { id: string; pkg?: ToteBusinessPackage; packages: ToteBusinessPackage[]; onSaved: (all: ToteBusinessPackage[], text: string) => void }) {
  const [d, setD, dirty] = useDraft(id, pkg ? packageDraft(pkg) : NEW_PACKAGE);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<SaveNote>(null);
  const edit = (patch: Partial<PackageDraft>) => {
    setNote(null);
    setD({ ...d, ...patch });
  };
  const tier = (k: number, patch: Partial<{ days: string; price: string }>) => edit({ tiers: d.tiers.map((t, j) => (j === k ? { ...t, ...patch } : t)) });

  const commit = async (all: PackageInput[], text: string) => {
    setBusy(true);
    setNote(null);
    const res = await saveMyPackages(all).catch(() => ({ ok: false as const, error: OOPS }));
    setBusy(false);
    if (!res.ok) return setNote({ ok: false, text: res.error });
    drafts.delete(id);
    onSaved(res.packages, text);
  };
  const save = () => {
    const mine = fromDraft(d, pkg?.id);
    // One "Most popular": marking this one clears the rest
    const rest = packages.map((p) => (p.id === pkg?.id ? mine : { ...asInput(p), featured: d.featured ? false : p.featured }));
    commit(pkg ? rest : [...rest, mine], `Saved ${d.name.trim()}.`);
  };
  const remove = () => {
    if (window.confirm(`Delete the ${pkg!.name} package? Bookings already made keep it.`)) commit(packages.filter((p) => p.id !== pkg!.id).map(asInput), `Deleted ${pkg!.name}.`);
  };

  // Prices are what gets changed most; a new one needs its name first
  const nameField = (
      <label className="block">
        <span className={label}>Name</span>
        <input className={input} value={d.name} onChange={(e) => edit({ name: e.target.value })} placeholder="Home" required maxLength={60} />
      </label>
  );
  return (
    <div className="space-y-4">
      <form
        className={`${card} space-y-5`}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {!pkg && nameField}
        <fieldset>
          <legend className={label}>Prices</legend>
          <div className="space-y-2">
            {d.tiers.map((t, k) => (
              <div key={k} className="flex items-center gap-2">
                <Dollars value={t.price} onChange={(price) => tier(k, { price })} name="Price" className="w-24 sm:w-28" />
                <span className="text-sm text-slate-300">for</span>
                <input className={`${input} !w-14 !px-1 text-center`} inputMode="numeric" value={t.days} onChange={(e) => tier(k, { days: digits(e.target.value) })} aria-label="Days" />
                <span className="text-sm text-slate-300">days</span>
                {d.tiers.length > 1 && (
                  <button type="button" aria-label={`Remove the ${t.days || "blank"} day price`} onClick={() => edit({ tiers: d.tiers.filter((_, j) => j !== k) })} className="ml-auto flex h-11 w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
          {d.tiers.length < 6 && (
            <button type="button" onClick={() => edit({ tiers: [...d.tiers, { days: "", price: "" }] })} className="mt-1 min-h-11 text-sm font-semibold text-yellow-400">
              Add another rental length
            </button>
          )}
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <label>
            <span className={label}>Totes</span>
            <input className={input} inputMode="numeric" value={d.totes} onChange={(e) => edit({ totes: digits(e.target.value) })} />
          </label>
          <label>
            <span className={label}>Dollies</span>
            <input className={input} inputMode="numeric" value={d.dollies} onChange={(e) => edit({ dollies: digits(e.target.value) })} />
          </label>
        </div>
        {pkg && nameField}
        <label className="block">
          <span className={label}>Who it&apos;s for</span>
          <input className={input} value={d.description} onChange={(e) => edit({ description: e.target.value })} placeholder="2 to 3 bedroom home" maxLength={140} />
        </label>
        <label className="block">
          <span className={label}>What&apos;s included, one per line</span>
          <textarea className={input} rows={3} value={d.features} onChange={(e) => edit({ features: e.target.value })} placeholder={"Moving blankets\nDelivery and pickup"} />
        </label>
        <div className="space-y-3">
          <Check on={d.active} onChange={(active) => edit({ active })} title="Show on my booking site">
            Turn off to hide it without deleting it.
          </Check>
          <Check on={d.featured} onChange={(featured) => edit({ featured })} title="Mark as most popular">
            One package at a time.
          </Check>
        </div>
        <SaveBar busy={busy} dirty={dirty} note={note} text={pkg ? "Save" : "Add package"} />
      </form>
      {pkg && (
        <DeleteButton busy={busy} onClick={remove}>
          Delete this package
        </DeleteButton>
      )}
    </div>
  );
}

function ExtraPage({ id, extra, extras, onSaved }: { id: string; extra?: ToteExtra; extras: ToteExtra[]; onSaved: (all: ToteExtra[], text: string) => void }) {
  const [d, setD, dirty] = useDraft(id, extra ? extraDraft(extra) : NEW_EXTRA);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<SaveNote>(null);
  const edit = (patch: Partial<ExtraDraft>) => {
    setNote(null);
    setD({ ...d, ...patch });
  };
  const commit = async (all: Partial<ToteExtra>[], text: string) => {
    setBusy(true);
    setNote(null);
    const res = await saveMyExtras(all).catch(() => ({ ok: false as const, error: OOPS }));
    setBusy(false);
    if (!res.ok) return setNote({ ok: false, text: res.error });
    drafts.delete(id);
    onSaved(res.extras, text);
  };
  const save = () => {
    const n = (k: Kind) => (d.kind === k ? Number(d.amount || 0) : 0);
    const mine = { id: extra?.id, name: d.name, price_cents: Math.round(Number(d.price || "x") * 100), max_qty: Number(d.max || 1), adds_days: n("days"), adds_totes: n("totes"), adds_dollies: n("dollies"), ...(d.kind === "item" && d.own !== "" ? { stock: Number(d.own) } : {}) };
    commit(extra ? extras.map((x) => (x.id === extra.id ? mine : x)) : [...extras, mine], `Saved ${d.name.trim()}.`);
  };
  return (
    <div className="space-y-4">
      <form
        className={`${card} space-y-5`}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="block">
          <span className={label}>Name</span>
          <input className={input} value={d.name} onChange={(e) => edit({ name: e.target.value })} placeholder="Extra week" required maxLength={50} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className={label}>Price</span>
            <Dollars value={d.price} onChange={(price) => edit({ price })} name="Price" />
          </div>
          <label>
            <span className={label}>Most per booking</span>
            <input className={input} inputMode="numeric" value={d.max} onChange={(e) => edit({ max: digits(e.target.value) })} />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className={d.kind === "item" ? "col-span-2" : ""}>
            <span className={label}>Also adds</span>
            <select className={input} value={d.kind} onChange={(e) => edit({ kind: e.target.value as Kind, amount: KIND_START[e.target.value as Kind] })}>
              <option value="item">Nothing else</option>
              <option value="days">Days</option>
              <option value="totes">Totes</option>
              <option value="dollies">Dollies</option>
            </select>
          </label>
          {d.kind !== "item" && (
            <label className="self-end">
              <span className={label}>How many {d.kind}</span>
              <input className={input} inputMode="numeric" value={d.amount} onChange={(e) => edit({ amount: digits(e.target.value) })} />
            </label>
          )}
        </div>
        {d.kind === "item" && (
          <label className="block">
            <span className={label}>How many you own (optional)</span>
            <input className={input} inputMode="numeric" placeholder="Not counted" value={d.own} onChange={(e) => edit({ own: digits(e.target.value) })} />
            <span className="mt-1 block text-sm text-slate-400">For things that come back, like a hand truck. Customers can always book it. If you&apos;re out of them, we tell you how many to buy and by when.</span>
          </label>
        )}
        <SaveBar busy={busy} dirty={dirty} note={note} text={extra ? "Save" : "Add extra"} />
      </form>
      {extra && (
        <DeleteButton busy={busy} onClick={() => window.confirm(`Delete ${extra.name}?`) && commit(extras.filter((x) => x.id !== extra.id), `Deleted ${extra.name}.`)}>
          Delete this extra
        </DeleteButton>
      )}
    </div>
  );
}

function CodePage({
  id,
  code,
  today,
  onChanged,
  onSaved,
  onDeleted,
}: {
  id: string;
  code?: ToteDiscount;
  today: string;
  onChanged: (c: ToteDiscount) => void;
  onSaved: (c: ToteDiscount) => void;
  onDeleted: (c: ToteDiscount) => void;
}) {
  const [d, setD, dirty] = useDraft(id, {
    code: code?.code ?? "",
    kind: (code?.amount_off_cents ? "amount" : "percent") as "percent" | "amount",
    value: code ? (code.percent_off ? String(code.percent_off) : money(code.amount_off_cents ?? 0)) : "",
    maxUses: code?.max_uses ? String(code.max_uses) : "",
    expiresOn: code?.expires_on ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<SaveNote>(null);
  const edit = (patch: Partial<typeof d>) => {
    setNote(null);
    setD({ ...d, ...patch });
  };
  const save = async () => {
    setBusy(true);
    setNote(null);
    const res = await saveMyDiscount({
      id: code?.id,
      code: d.code,
      kind: d.kind,
      value: d.kind === "percent" ? Number(d.value) : Math.round(Number(d.value) * 100),
      maxUses: d.maxUses ? Number(d.maxUses) : null,
      expiresOn: d.expiresOn || null,
    }).catch(() => ({ ok: false as const, error: OOPS }));
    setBusy(false);
    if (!res.ok) return setNote({ ok: false, text: res.error });
    drafts.delete(id);
    onSaved({ ...res.discount, uses: code?.uses ?? 0 });
  };
  const toggle = async (active: boolean) => {
    onChanged({ ...code!, active });
    const res = await setMyDiscountActive(code!.id, active).catch(() => ({ ok: false as const, error: OOPS }));
    if (!res.ok) {
      onChanged(code!);
      setNote({ ok: false, text: "That didn't save. Try again." });
    }
  };
  const remove = async () => {
    if (!window.confirm(`Delete ${code!.code}? Past bookings keep their discount.`)) return;
    setBusy(true);
    const res = await deleteMyDiscount(code!.id).catch(() => ({ ok: false as const, error: OOPS }));
    setBusy(false);
    if (!res.ok) return setNote({ ok: false, text: "That didn't delete. Try again." });
    drafts.delete(id);
    onDeleted(code!);
  };
  return (
    <div className="space-y-4">
      {code && (
        <div className={card}>
          <Check on={code.active} onChange={toggle} title="Customers can use this code">
            {codeLine(code, today)}
          </Check>
        </div>
      )}
      <form
        className={`${card} space-y-5`}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {/* Uses are counted by the code's name, so that stays put */}
        {!code && (
          <label className="block">
            <span className={label}>Code</span>
            <input className={`${input} uppercase placeholder:normal-case`} value={d.code} onChange={(e) => edit({ code: cleanCode(e.target.value) })} placeholder="MOVE20" autoCapitalize="characters" autoCorrect="off" required />
          </label>
        )}
        <div>
          <span className={label}>Takes off</span>
          <div className="flex gap-2">
            <input className={`${input} !w-28`} inputMode="decimal" value={d.value} onChange={(e) => edit({ value: decimal(e.target.value) })} required aria-label={d.kind === "percent" ? "Percent off" : "Dollars off"} />
            <select className={`${input} !w-auto`} value={d.kind} onChange={(e) => edit({ kind: e.target.value as "percent" | "amount" })} aria-label="Percent or dollars">
              <option value="percent">percent</option>
              <option value="amount">dollars</option>
            </select>
          </div>
        </div>
        <label className="block">
          <span className={label}>How many times it can be used</span>
          <input className={input} inputMode="numeric" value={d.maxUses} onChange={(e) => edit({ maxUses: digits(e.target.value) })} placeholder="No limit" />
        </label>
        <label className="block">
          <span className={label}>Last day (optional)</span>
          <input className={`${input} [color-scheme:dark]`} type="date" min={code ? undefined : today} value={d.expiresOn} onChange={(e) => edit({ expiresOn: e.target.value })} />
        </label>
        <SaveBar busy={busy} dirty={dirty} note={note} text={code ? "Save" : "Create code"} />
      </form>
      {code && (
        <DeleteButton busy={busy} onClick={remove}>
          Delete this code
        </DeleteButton>
      )}
    </div>
  );
}

/** Each change saves as it's made */
function TimesPage({ windows, onSaved }: { windows: string[]; onSaved: (w: string[]) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<SaveNote>(null);
  const has = (w: string) => windows.some((x) => x.toLowerCase() === w.trim().toLowerCase());
  const save = async (next: string[], said: string) => {
    setBusy(true);
    setNote(null);
    const res = await saveMyTimeWindows(next).catch(() => ({ ok: false as const, error: OOPS }));
    setBusy(false);
    if (!res.ok) return setNote({ ok: false, text: res.error });
    onSaved(res.windows);
    setText("");
    setNote({ ok: true, text: said });
  };
  const add = (w: string) => w.trim() && !has(w) && save([...windows, w.trim()], `Added ${w.trim()}.`);
  const ideas = WINDOW_SUGGESTIONS.filter((w) => !has(w));
  return (
    <div className="space-y-6">
      <p className="-mt-2 text-sm text-slate-300">After booking, customers pick one of these for drop-off and one for pickup. With none, you arrange the time with them.</p>
      {windows.length > 0 && (
        <ul className={list}>
          {windows.map((w) => (
            <li key={w} className="flex min-h-14 items-center pl-3.5 pr-1.5">
              <span className="flex-1 font-bold">{w}</span>
              <button type="button" disabled={busy} onClick={() => save(windows.filter((x) => x !== w), `Removed ${w}.`)} aria-label={`Remove ${w}`} className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-60">
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {windows.length < WINDOW_LIMITS.max && (
        <div className="space-y-3">
          {ideas.length > 0 && (
            <div>
              <h2 className={groupTitle}>Tap to add</h2>
              <div className="flex flex-wrap gap-2">
                {ideas.map((w) => (
                  <button key={w} type="button" disabled={busy} onClick={() => add(w)} className="min-h-11 rounded-full bg-slate-800 px-4 text-sm font-semibold hover:bg-slate-700 disabled:opacity-60">
                    {w}
                  </button>
                ))}
              </div>
            </div>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add(text);
            }}
          >
            <input className={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="Your own, like 9 AM to noon" maxLength={WINDOW_LIMITS.maxLen} aria-label="Your own time" />
            <button type="submit" disabled={busy || !text.trim() || has(text)} className="min-h-11 shrink-0 rounded-lg bg-yellow-400 px-5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:bg-slate-800 disabled:text-slate-400">
              Add
            </button>
          </form>
        </div>
      )}
      {note && (
        <p className={`text-sm font-semibold ${note.ok ? "text-emerald-400" : "text-red-400"}`} role={note.ok ? "status" : "alert"}>
          {note.text}
        </p>
      )}
    </div>
  );
}
