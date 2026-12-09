"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Get it built: find a Storage Network builder by ZIP, or send the design to
// someone you know who builds (they're invited to join).
//
// With a design (the designer before the $29 unlock: `spec`; the unlocked
// design's page: `designToken`) the homeowner sends it. Without one (the
// landing page) it only finds builders, and starts a design.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, Hammer, Loader2, MapPin, Search, Send, UserPlus, X } from "lucide-react";
import { findBuildersNear, sendBuildRequest } from "@/app/actions/build-requests";
import type { BuilderCard } from "@/lib/structures/build-requests";
import { sanitizePostalInput } from "@/lib/geo/postal";
import type { StructureSpec } from "@/lib/structures/spec";

type Target = { kind: "network"; builder: BuilderCard } | { kind: "invite" };

const field = "mt-1 block h-11 w-full rounded-xl border border-slate-700 bg-slate-950/40 px-3 text-white placeholder:text-slate-500 focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400/30";
const label = "block text-sm font-semibold text-slate-100";

export default function BuilderFinder({
  spec,
  designToken,
  kind,
  startHref,
  startLabel,
}: {
  spec?: StructureSpec;
  designToken?: string;
  kind: "shed" | "coop";
  /** Without a design: where "Start your design" goes */
  startHref?: string;
  startLabel?: string;
}) {
  const canSend = !!spec || !!designToken;
  const [zip, setZip] = useState("");
  const [searching, setSearching] = useState(false);
  const [builders, setBuilders] = useState<BuilderCard[] | null>(null);
  const [searchedZip, setSearchedZip] = useState("");
  const [target, setTarget] = useState<Target | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ builderName: "", builderEmail: "", name: "", email: "", phone: "", message: "", website: "" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSearching(true);
    const r = await findBuildersNear(zip).catch(() => ({ ok: false as const, error: "Couldn't search right now. Try again." }));
    setSearching(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setBuilders(r.builders);
    setSearchedZip(zip);
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setBusy(true);
    setError(null);
    const r = await sendBuildRequest({
      spec,
      designToken: designToken ?? null,
      homeowner: { name: form.name, email: form.email, phone: form.phone, zip: searchedZip || zip },
      to: target.kind === "network" ? { kind: "network", installerId: target.builder.id } : { kind: "invite", name: form.builderName, email: form.builderEmail },
      message: form.message,
      website: form.website,
    }).catch(() => ({ ok: false as const, error: "Couldn't send it right now. Try again." }));
    setBusy(false);
    if (r.ok) setSent(r.note);
    else setError(r.error);
  };

  if (sent) {
    return (
      <div role="status" className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-100">
        <p className="flex items-center gap-2 font-bold">
          <CheckCircle2 className="h-5 w-5 flex-none" /> Your design is on its way
        </p>
        <p className="mt-1 text-sm">{sent}</p>
        <button
          type="button"
          onClick={() => {
            setSent(null);
            setTarget(null);
          }}
          className="mt-3 text-sm font-bold text-emerald-200 underline-offset-2 hover:underline"
        >
          Send it to someone else too
        </button>
      </div>
    );
  }

  if (target && canSend) {
    const to = target.kind === "network" ? target.builder.name : "someone you know";
    return (
      <form onSubmit={(e) => void send(e)} className="space-y-3">
        <button type="button" onClick={() => setTarget(null)} className="-ml-1 flex items-center gap-1 rounded-lg px-1 py-1 text-sm font-semibold text-slate-300 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <p className="text-[15px] text-slate-200">
          {target.kind === "network" ? (
            <>
              Send your {kind} to <b className="text-white">{to}</b>. It goes straight to their projects with your details, and they&apos;ll come back to you with a price.
            </>
          ) : (
            <>
              Your partner, a neighbor, the carpenter you trust: send them your {kind}. They get the design in 3D and an invitation to join Storage Network free to price it.
            </>
          )}
        </p>
        {target.kind === "invite" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="bf-bname" className={label}>
                Their name <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input id="bf-bname" value={form.builderName} onChange={set("builderName")} autoComplete="off" className={field} />
            </div>
            <div>
              <label htmlFor="bf-bemail" className={label}>
                Their email
              </label>
              <input id="bf-bemail" type="email" required value={form.builderEmail} onChange={set("builderEmail")} autoComplete="off" placeholder="builder@example.com" className={field} />
            </div>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="bf-name" className={label}>
              Your name
            </label>
            <input id="bf-name" required value={form.name} onChange={set("name")} autoComplete="name" className={field} />
          </div>
          <div>
            <label htmlFor="bf-email" className={label}>
              Your email
            </label>
            <input id="bf-email" type="email" required value={form.email} onChange={set("email")} autoComplete="email" placeholder="you@example.com" className={field} />
          </div>
        </div>
        <div>
          <label htmlFor="bf-phone" className={label}>
            Your phone <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <input id="bf-phone" type="tel" value={form.phone} onChange={set("phone")} autoComplete="tel" className={field} />
        </div>
        <div>
          <label htmlFor="bf-msg" className={label}>
            A note <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <textarea
            id="bf-msg"
            rows={3}
            maxLength={1000}
            value={form.message}
            onChange={set("message")}
            placeholder={target.kind === "network" ? "When you'd like it built, what the ground is like, anything to know." : "Hi! Could you build this for us this spring?"}
            className="mt-1 block w-full rounded-xl border border-slate-700 bg-slate-950/40 px-3 py-2 text-white placeholder:text-slate-500 focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400/30"
          />
        </div>
        {/* People never see or fill this */}
        <input type="text" name="website" value={form.website} onChange={set("website")} tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
        {error && (
          <p role="alert" className="text-sm font-semibold text-red-300">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 text-base font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-70">
          {busy ? <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
          {busy ? "Sending" : target.kind === "network" ? `Send to ${to}` : "Send my design"}
        </button>
        <p className="text-center text-xs text-slate-400">We email you a copy. Your details go only to the builder you pick.</p>
      </form>
    );
  }

  return (
    <div>
      <form onSubmit={(e) => void search(e)} className="flex gap-2">
        <label htmlFor="bf-zip" className="sr-only">
          Your ZIP code
        </label>
        <div className="relative min-w-0 flex-1">
          <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            id="bf-zip"
            inputMode="numeric"
            autoComplete="postal-code"
            value={zip}
            onChange={(e) => setZip(sanitizePostalInput(e.target.value))}
            placeholder="Your ZIP code"
            className="block h-12 w-full rounded-xl border border-slate-700 bg-slate-950/40 pl-9 pr-3 text-white placeholder:text-slate-500 focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400/30"
          />
        </div>
        <button type="submit" disabled={searching || zip.length < 3} className="flex h-12 items-center gap-2 rounded-xl bg-yellow-400 px-5 font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
          {searching ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
          Find builders
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-sm font-semibold text-red-300">
          {error}
        </p>
      )}

      {builders && (
        <div className="mt-4" aria-live="polite">
          {builders.length > 0 ? (
            <>
              <p className="text-sm text-slate-300">
                {builders.length === 1 ? "1 builder covers" : `${builders.length} builders cover`} {searchedZip}.
              </p>
              <ul className="mt-2 divide-y divide-slate-800 overflow-hidden rounded-xl border border-slate-800">
                {builders.map((b) => (
                  <li key={b.id} className="flex items-center gap-3 bg-slate-900 p-3">
                    {b.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={b.logoUrl} alt="" className="h-10 w-10 flex-none rounded-lg bg-white object-contain" />
                    ) : (
                      <span className="flex h-10 w-10 flex-none items-center justify-center rounded-lg bg-slate-800 text-yellow-300">
                        <Hammer className="h-5 w-5" aria-hidden />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold text-white">{b.name}</span>
                      <span className="block text-xs text-slate-400">
                        {[b.place, b.completedJobs > 0 ? `${b.completedJobs} ${b.completedJobs === 1 ? "job" : "jobs"} on Storage Network` : null].filter(Boolean).join(", ") || "Storage Network builder"}
                      </span>
                    </span>
                    {canSend ? (
                      <button type="button" onClick={() => setTarget({ kind: "network", builder: b })} className="flex min-h-10 flex-none items-center gap-1.5 rounded-lg bg-yellow-400 px-3 text-sm font-bold text-slate-950 hover:bg-yellow-300">
                        <Send className="h-4 w-4" aria-hidden /> Send
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="rounded-xl border border-slate-800 bg-slate-900 p-3 text-sm text-slate-200">
              No Storage Network builders cover {searchedZip} yet. Know someone who builds? {canSend ? "Send it to them and we'll invite them to join." : "Design yours, then send it to them from the designer: we'll invite them to join."}
            </p>
          )}
        </div>
      )}

      {canSend ? (
        <button
          type="button"
          onClick={() => setTarget({ kind: "invite" })}
          className={`mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold ${builders && builders.length === 0 ? "bg-yellow-400 text-slate-950 hover:bg-yellow-300" : "border border-slate-700 text-white hover:bg-slate-800"}`}
        >
          <UserPlus className="h-4 w-4" aria-hidden /> Send it to someone I know
        </button>
      ) : (
        startHref && (
          <a href={startHref} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-700 px-4 text-sm font-bold text-white hover:bg-slate-800">
            {startLabel ?? `Start your ${kind} design`}
          </a>
        )
      )}
    </div>
  );
}

/** The same, in a dialog (the designer's top bar) */
export function GetItBuiltDialog({ spec, kind, onClose }: { spec: StructureSpec; kind: "shed" | "coop"; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="built-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-slate-900 p-5 shadow-2xl sm:rounded-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="built-title" className="text-xl font-extrabold text-white">
            Get it built
          </h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mb-4 mt-1 text-slate-200">Find a Storage Network builder near you, or send your {kind} to someone you know who builds. Free to send.</p>
        <BuilderFinder spec={spec} kind={kind} />
      </div>
    </div>
  );
}
