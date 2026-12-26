"use client";

// Picks photos for a post or reply and shows them before they're sent.

import { useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { addPhoto } from "@/app/actions/community";
import { shrinkPhoto } from "@/lib/shrink-photo";

export interface Picked {
  file: File;
  preview: string;
}

/** Sends them one at a time; returns how many didn't make it. */
export async function sendPhotos(target: { postId: string } | { replyId: string }, photos: Picked[]): Promise<number> {
  let failed = 0;
  for (const p of photos) {
    try {
      const form = new FormData();
      form.append("photo", await shrinkPhoto(p.file));
      if (!(await addPhoto(target, form)).ok) failed++;
    } catch {
      failed++;
    }
    URL.revokeObjectURL(p.preview);
  }
  return failed;
}

export default function PhotoPicker({ photos, onChange, max }: { photos: Picked[]; onChange: (photos: Picked[]) => void; max: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState("");

  function add(files: FileList | null) {
    const images = Array.from(files ?? []).filter((f) => !f.type || f.type.startsWith("image/"));
    const room = Math.max(0, max - photos.length);
    setNote(images.length > room ? `Only ${max} photos fit, so the rest were left out.` : "");
    onChange([...photos, ...images.slice(0, room).map((file) => ({ file, preview: URL.createObjectURL(file) }))]);
  }

  return (
    <div>
      {photos.length > 0 && (
        <ul className="mb-2 grid grid-cols-3 gap-2">
          {photos.map((p, i) => (
            <Thumb
              key={p.preview}
              src={p.preview}
              label={`Remove photo ${i + 1}`}
              onRemove={() => {
                URL.revokeObjectURL(p.preview);
                setNote("");
                onChange(photos.filter((x) => x !== p));
              }}
            />
          ))}
        </ul>
      )}
      {photos.length < max && (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="flex min-h-11 items-center gap-2 text-sm font-semibold text-yellow-400 hover:text-yellow-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400"
        >
          <ImagePlus className="h-5 w-5" aria-hidden /> {photos.length ? "Add more photos" : "Add photos"}
        </button>
      )}
      {note && <p className="text-sm text-slate-400">{note}</p>}
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        aria-label="Photos"
        tabIndex={-1}
        className="sr-only"
        onChange={(e) => {
          add(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

export function Thumb({ src, label, onRemove }: { src: string; label: string; onRemove: () => void }) {
  return (
    <li className="relative">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="aspect-square w-full rounded-xl bg-slate-800 object-cover" />
      <button type="button" aria-label={label} onClick={onRemove} className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/80 text-white">
          <X className="h-4 w-4" aria-hidden />
        </span>
      </button>
    </li>
  );
}
