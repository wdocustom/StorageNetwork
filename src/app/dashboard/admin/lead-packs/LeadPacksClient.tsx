"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, ImagePlus, Search, X } from "lucide-react";
import { adminLeadPackFromSnapshot, adminLinkLeadPack, adminListLeadPacks, adminMakeLeadPack } from "@/app/actions/admin-lead-packs";
import type { LeadPackSummary } from "@/lib/server/lead-packs";
import type { SnapshotFacts } from "@/lib/lead-research";

interface Shot {
  id: string;
  preview: string;
  mime: string;
  data: string;
}

/** A screenshot shrunk to 1600px on its longest side, as base64 JPEG */
async function shrink(file: File): Promise<Shot> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => fail(new Error("not an image"));
      i.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const preview = c.toDataURL("image/jpeg", 0.85);
    return { id: `${Date.now()}-${Math.random()}`, preview, mime: "image/jpeg", data: preview.split(",")[1] };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const field = "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-yellow-400";
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : null);

function CopyLink({ link }: { link: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard?.writeText(link).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        })
      }
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-800 px-3 text-sm font-bold hover:bg-slate-700"
    >
      {done ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />} {done ? "Copied" : "Copy link"}
    </button>
  );
}

function SignedUp({ p, onDone }: { p: LeadPackSummary; onDone: () => void }) {
  const [slug, setSlug] = useState(p.signed_up?.slug ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form
      className="mt-3 flex flex-wrap items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await adminLinkLeadPack(p.token, slug).catch(() => ({ ok: false, error: "Something went wrong." }));
        setMsg(r.ok ? "Saved" : (r.error ?? "Couldn't save that."));
        if (r.ok) onDone();
      }}
    >
      <label className="text-xs text-stone-400" htmlFor={`slug-${p.token}`}>
        Signed up as
      </label>
      <input id={`slug-${p.token}`} value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="their-address" className={`${field} max-w-[12rem] py-1.5`} />
      <button className="min-h-9 rounded-lg bg-slate-800 px-3 text-sm font-bold hover:bg-slate-700">Save</button>
      {msg && <span className="text-xs text-stone-400">{msg}</span>}
    </form>
  );
}

export default function LeadPacksClient({ initial }: { initial: LeadPackSummary[] }) {
  const [packs, setPacks] = useState(initial);
  const [form, setForm] = useState({ name: "", website: "", area: "" });
  const [busy, setBusy] = useState<"form" | "shot" | null>(null);
  const [result, setResult] = useState<{ url?: string; text: string; ok: boolean } | null>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [shotError, setShotError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  // What the last snapshot showed, kept for the form if it needs finishing by hand
  const [known, setKnown] = useState<SnapshotFacts | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const refresh = async () => setPacks(await adminListLeadPacks());

  const addFiles = async (files: Iterable<File>) => {
    setShotError(null);
    const images = [...files].filter((f) => f.type.startsWith("image/"));
    if (!images.length) return setShotError("That isn't an image. Use a PNG, JPG or WebP screenshot.");
    try {
      const added = await Promise.all(images.map(shrink));
      setShots((s) => [...s, ...added].slice(0, 4));
    } catch {
      setShotError("Couldn't open that image. Try a PNG or JPG.");
    }
  };

  // Paste a screenshot anywhere on the page
  const addRef = useRef(addFiles);
  addRef.current = addFiles;
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
      if (files.length) {
        e.preventDefault();
        addRef.current(files);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const done = (url: string, stats: { checked: number; groups: number; withContact: number }, name?: string) => {
    setResult({ ok: true, url, text: `${name ? `${name}: ` : ""}${stats.checked} leads checked out in ${stats.groups} groups (${stats.withContact} with a phone or email from their own site).` });
    setForm({ name: "", website: "", area: "" });
    setShots([]);
    setKnown(null);
    refresh();
  };

  return (
    <div className="mt-8 space-y-8">
      <form
        className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy("form");
          setResult(null);
          const fromShot = known && known.name === form.name.trim() ? known : null;
          const r = await adminMakeLeadPack({ ...form, color: fromShot?.color ?? undefined, known: fromShot ?? undefined }).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
          setBusy(null);
          if (r.ok) done(r.url, r.stats);
          else setResult({ ok: false, text: r.error });
        }}
      >
        <h2 className="text-lg font-black">Make a lead pack</h2>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            addFiles(e.dataTransfer.files);
          }}
          className={`mt-4 rounded-xl border-2 border-dashed p-4 ${dragging ? "border-yellow-400 bg-yellow-400/5" : "border-slate-700"}`}
        >
          <p className="text-sm font-bold">From a screenshot</p>
          <p className="mt-1 text-sm text-stone-400">
            Their Instagram or Facebook page, Google listing or website. We read the name, website and area off it, then search their area. Drop it here,
            paste it, or choose up to 4.
          </p>
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {shots.map((sh) => (
              <div key={sh.id} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={sh.preview} alt="Screenshot to read" className="h-20 w-20 rounded-lg border border-slate-700 object-cover object-top" />
                <button
                  type="button"
                  aria-label="Remove this screenshot"
                  onClick={() => setShots((s) => s.filter((x) => x.id !== sh.id))}
                  className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-white ring-1 ring-slate-600 hover:bg-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {shots.length < 4 && (
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-800 px-4 text-sm font-bold hover:bg-slate-700"
              >
                <ImagePlus className="h-4 w-4" /> {shots.length ? "Add another" : "Choose screenshots"}
              </button>
            )}
          </div>
          {shotError && (
            <p className="mt-2 text-sm text-red-300" role="alert">
              {shotError}
            </p>
          )}
          {shots.length > 0 && (
            <button
              type="button"
              disabled={!!busy}
              onClick={async () => {
                setBusy("shot");
                setResult(null);
                const r = await adminLeadPackFromSnapshot(shots.map(({ mime, data }) => ({ mime, data }))).catch(() => ({
                  facts: null,
                  result: { ok: false as const, error: "Something went wrong. Try again." },
                }));
                setBusy(null);
                if (r.result.ok) return done(r.result.url, r.result.stats, r.facts?.name);
                if (r.facts) {
                  setKnown(r.facts);
                  setForm({ name: r.facts.name, website: r.facts.website ?? "", area: r.facts.area });
                }
                setResult({ ok: false, text: r.result.error });
              }}
              className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-yellow-400 px-5 text-sm font-black text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
            >
              <Search className="h-4 w-4" /> {busy === "shot" ? "Reading it and searching their area (about 40 seconds)" : "Read it and make the pack"}
            </button>
          )}
        </div>

        <p className="mt-5 text-sm font-bold">Or type it in</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-stone-400">
            Business name
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={`${field} mt-1`} placeholder="Pretty Packed" />
          </label>
          <label className="text-xs text-stone-400">
            Their website (if they have one)
            <input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className={`${field} mt-1`} placeholder="prettypackedtotes.com" />
          </label>
          <label className="text-xs text-stone-400">
            Area they serve
            <input required value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} className={`${field} mt-1`} placeholder="Phoenix, Arizona" />
          </label>
        </div>
        <button
          disabled={!!busy}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-yellow-400 px-5 text-sm font-black text-slate-950 hover:bg-yellow-300 disabled:opacity-60"
        >
          <Search className="h-4 w-4" /> {busy === "form" ? "Searching their area (about 30 seconds)" : "Make the pack"}
        </button>
        {result && (
          <div className={`mt-4 rounded-xl p-4 text-sm ${result.ok ? "bg-emerald-500/10 text-emerald-200" : "bg-red-500/10 text-red-200"}`}>
            <p>{result.text}</p>
            {result.url && (
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={result.url} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-800 px-3 text-sm font-bold text-white hover:bg-slate-700">
                  <ExternalLink className="h-4 w-4" /> Open it
                </a>
                <CopyLink link={result.url} />
              </div>
            )}
          </div>
        )}
      </form>

      <section>
        <h2 className="text-lg font-black">Sent so far</h2>
        {packs.length === 0 && <p className="mt-2 text-sm text-stone-400">No packs yet.</p>}
        <ul className="mt-3 space-y-3">
          {packs.map((p) => (
            <li key={p.token} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-black">{p.business}</p>
                  <p className="text-sm text-stone-400">
                    {[p.area, `${p.leads} leads`, p.source === "gemini" ? "made here" : "from Grokbot", `made ${when(p.created_at)}`].filter(Boolean).join(", ")}
                  </p>
                  <p className="mt-1 text-sm">
                    {p.views > 0 ? (
                      <span className="text-emerald-300">
                        Opened {p.views} {p.views === 1 ? "time" : "times"} (first {when(p.first_viewed_at)})
                        {p.clicks > 0 ? `, tapped through ${p.clicks} ${p.clicks === 1 ? "time" : "times"}` : ""}
                      </span>
                    ) : (
                      <span className="text-stone-500">Not opened yet</span>
                    )}
                    {p.signed_up && <span className="ml-2 text-yellow-300">Signed up: {p.signed_up.slug}</span>}
                  </p>
                </div>
                <div className="flex gap-2">
                  <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-800 px-3 text-sm font-bold hover:bg-slate-700">
                    <ExternalLink className="h-4 w-4" /> Open
                  </a>
                  <CopyLink link={p.url} />
                </div>
              </div>
              <SignedUp p={p} onDone={refresh} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
