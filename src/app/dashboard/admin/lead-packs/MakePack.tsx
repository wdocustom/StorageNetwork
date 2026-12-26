"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, ImagePlus, X } from "lucide-react";
import { adminLeadPackFromSnapshot, adminMakeLeadPack } from "@/app/actions/admin-lead-packs";
import type { SnapshotFacts } from "@/lib/lead-research";
import { smallBtn } from "@/components/admin/ui";
import FullView from "@/components/dashboard/FullView";
import { CopyButton, inputCls, primaryBtn } from "@/components/dashboard/ui";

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

/** A free lead pack for one business: from screenshots, or typed in */
export default function MakePack({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", website: "", area: "" });
  const [busy, setBusy] = useState<"form" | "shot" | null>(null);
  const [result, setResult] = useState<{ url?: string; text: string; ok: boolean } | null>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [shotError, setShotError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  // What the last snapshot showed, kept for the form if it needs finishing by hand
  const [known, setKnown] = useState<SnapshotFacts | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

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
    setResult({ ok: true, url, text: `${name ? `${name}: ` : ""}${stats.checked} leads, ${stats.withContact} with a phone or email. Nothing was sent.` });
    setForm({ name: "", website: "", area: "" });
    setShots([]);
    setKnown(null);
    router.refresh();
  };

  return (
    <FullView title="Make a lead pack" subtitle="Free local leads for one business" onClose={onClose}>
      {result && (
        <div role="status" className={`rounded-2xl p-4 ${result.ok ? "bg-slate-900" : "bg-red-500/15 text-red-300"}`}>
          {result.ok && <p className="text-lg font-extrabold">The pack is ready</p>}
          <p className={result.ok ? "text-slate-300" : ""}>{result.text}</p>
          {result.url && (
            <div className="mt-3 flex gap-2">
              <a href={result.url} target="_blank" rel="noreferrer" className={`${smallBtn} flex-1`}>
                <ExternalLink className="h-4 w-4 text-yellow-400" aria-hidden /> Open pack
              </a>
              <CopyButton text={result.url} label="Copy link" className={`${smallBtn} flex-1`} />
            </div>
          )}
        </div>
      )}

      <section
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
        className={`rounded-2xl p-4 ${dragging ? "bg-slate-800 ring-2 ring-yellow-400" : "bg-slate-900"}`}
      >
        <h3 className="text-lg font-extrabold">From a screenshot</h3>
        <p className="mt-1 text-slate-400">Their Instagram, Facebook, Google listing or website. We read their name and area off it. Up to 4.</p>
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
        {shots.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-3">
            {shots.map((sh) => (
              <div key={sh.id} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={sh.preview} alt="Screenshot to read" className="h-24 w-24 rounded-xl object-cover object-top" />
                <button
                  type="button"
                  aria-label="Remove this screenshot"
                  onClick={() => setShots((s) => s.filter((x) => x.id !== sh.id))}
                  className="absolute -right-3 -top-3 flex h-11 w-11 items-center justify-center"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-700 text-white">
                    <X className="h-4 w-4" aria-hidden />
                  </span>
                </button>
              </div>
            ))}
          </div>
        )}
        {shots.length < 4 && (
          <button type="button" onClick={() => fileInput.current?.click()} className={`${smallBtn} mt-3 w-full`}>
            <ImagePlus className="h-4 w-4 text-yellow-400" aria-hidden /> {shots.length ? "Add another" : "Choose screenshots"}
          </button>
        )}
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
            className={`${primaryBtn} mt-3`}
          >
            {busy === "shot" ? "Working, about 40 seconds" : "Make the pack"}
          </button>
        )}
      </section>

      <form
        className="rounded-2xl bg-slate-900 p-4"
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
        <h3 className="mb-3 text-lg font-extrabold">Or type it in</h3>
        <div className="space-y-3">
          <label className="block font-semibold">
            Business name
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={`${inputCls} mt-1.5 font-normal`} />
          </label>
          <label className="block font-semibold">
            Area they serve
            <input required value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} className={`${inputCls} mt-1.5 font-normal`} placeholder="Phoenix, Arizona" />
          </label>
          <label className="block font-semibold">
            Website, if they have one
            <input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className={`${inputCls} mt-1.5 font-normal`} autoCapitalize="none" />
          </label>
        </div>
        <button disabled={!!busy} className={`${shots.length ? `${smallBtn} w-full` : primaryBtn} mt-4`}>
          {busy === "form" ? "Working, about 30 seconds" : "Make the pack"}
        </button>
      </form>
    </FullView>
  );
}
