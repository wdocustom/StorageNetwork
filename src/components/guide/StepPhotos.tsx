"use client";

// ═══════════════════════════════════════════════════════════════════════════
// BUILD GUIDES — progress photos, shared by the shed/coop and custom guides
//
// useStepPhotos keeps a build's photos (on this device, see step-photos.ts);
// StepPhotosSection is the step card's "Photos of this step" block, and
// PhotoViewer shows one large with save/share and delete.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useMemo, useState } from "react";
import { ImagePlus, Loader2, Trash2, X } from "lucide-react";
import { addStepPhoto, canKeepPhotos, deleteStepPhoto, listBuildPhotos, type StepPhoto } from "@/components/guide/step-photos";
import { saveFile } from "@/components/structures/snapshot";

export interface StepPhotos {
  /** False on the server and where the browser can't keep them (some private windows) */
  ok: boolean;
  photos: StepPhoto[];
  urls: Map<string, string>;
  adding: boolean;
  error: string | null;
  viewing: StepPhoto | null;
  view: (id: string | null) => void;
  add: (step: string, files: FileList | null) => Promise<void>;
  remove: (id: string) => Promise<void>;
  share: (p: StepPhoto) => Promise<void>;
  countFor: (step: string) => number;
}

/** A build's photos. `stepNumber` names a shared file: "<name> step 4.jpg" */
export function useStepPhotos(build: string, name: string, stepNumber: (step: string) => number): StepPhotos {
  const [photos, setPhotos] = useState<StepPhoto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [viewingId, setViewing] = useState<string | null>(null);
  // Known only in the browser: decided after the page has loaded, so the server's page matches
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!canKeepPhotos()) return;
    setOk(true);
    setPhotos([]);
    listBuildPhotos(build)
      .then(setPhotos)
      .catch(() => {});
  }, [build]);
  const urls = useMemo(() => new Map(photos.map((p) => [p.id, URL.createObjectURL(p.blob)])), [photos]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  return {
    ok,
    photos,
    urls,
    adding,
    error,
    viewing: viewingId ? photos.find((p) => p.id === viewingId) ?? null : null,
    view: setViewing,
    add: async (step, files) => {
      if (!files?.length) return;
      setAdding(true);
      setError(null);
      try {
        const added: StepPhoto[] = [];
        for (const f of Array.from(files).slice(0, 12)) added.push(await addStepPhoto(build, step, f));
        setPhotos((ps) => [...ps, ...added]);
      } catch {
        setError("Couldn't keep that photo on this device. A private window may not allow it.");
      } finally {
        setAdding(false);
      }
    },
    remove: async (id) => {
      await deleteStepPhoto(id).catch(() => {});
      setPhotos((ps) => ps.filter((p) => p.id !== id));
      setViewing(null);
    },
    share: async (p) => {
      await saveFile(p.blob, `${name.replace(/[^\w -]+/g, "").trim() || "build"} step ${stepNumber(p.step)}.jpg`);
    },
    countFor: (step) => photos.filter((p) => p.step === step).length,
  };
}

/** The step card's photos: thumbnails, then "Add a photo" (opens the camera on a phone) */
export function StepPhotosSection({ photos, step }: { photos: StepPhotos; step: string }) {
  if (!photos.ok) return null;
  const here = photos.photos.filter((p) => p.step === step);
  return (
    <div className="mt-5">
      <h3 className="text-sm font-bold text-white">Photos of this step</h3>
      <p className="text-xs text-slate-400">A record of the work as you go. Kept on this device only.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {here.map((p) => (
          <button key={p.id} type="button" onClick={() => photos.view(p.id)} aria-label="Open this photo" className="h-20 w-20 overflow-hidden rounded-lg border border-slate-800">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photos.urls.get(p.id)} alt="" className="h-full w-full object-cover" />
          </button>
        ))}
        <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-600 text-xs font-semibold text-slate-200 hover:bg-slate-900 focus-within:ring-2 focus-within:ring-yellow-400">
          {photos.adding ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
          Add a photo
          <input
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            className="sr-only"
            onChange={(e) => {
              void photos.add(step, e.currentTarget.files);
              e.currentTarget.value = "";
            }}
          />
        </label>
      </div>
      {photos.error && (
        <p role="alert" className="mt-1.5 text-sm text-amber-200">
          {photos.error}
        </p>
      )}
    </div>
  );
}

/** One photo, large, over everything */
export function PhotoViewer({ photos, stepNumber }: { photos: StepPhotos; stepNumber: (step: string) => number }) {
  const viewed = photos.viewing;
  if (!viewed) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Photo" className="fixed inset-0 z-[60] flex flex-col bg-black/90" onClick={() => photos.view(null)}>
      <div className="flex items-center justify-end gap-2 p-3" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => void photos.share(viewed)} className="flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-700 px-3 text-sm font-semibold text-white hover:bg-slate-800">
          Save or share
        </button>
        <button type="button" onClick={() => void photos.remove(viewed.id)} className="flex min-h-11 items-center gap-1.5 rounded-xl border border-red-400/40 px-3 text-sm font-semibold text-red-200 hover:bg-red-500/10">
          <Trash2 className="h-4 w-4" /> Delete
        </button>
        <button type="button" onClick={() => photos.view(null)} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-xl text-white hover:bg-slate-800">
          <X className="h-5 w-5" />
        </button>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photos.urls.get(viewed.id)} alt={`Photo of step ${stepNumber(viewed.step)}`} className="min-h-0 flex-1 object-contain p-3" />
    </div>
  );
}
