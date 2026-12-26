"use client";

// Photos on a post or reply. Tapping one opens it full screen.

import { useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { Photo } from "@/lib/community";

const round = "absolute flex h-12 w-12 items-center justify-center rounded-full bg-black/70 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400";

export default function Photos({ photos, by }: { photos: Photo[]; by: string }) {
  const box = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState(0);
  if (photos.length === 0) return null;
  const move = (by: number) => setAt((i) => (i + by + photos.length) % photos.length);

  return (
    <>
      <ul className={`mt-3 grid gap-2 ${photos.length === 1 ? "" : "grid-cols-2 sm:grid-cols-3"}`}>
        {photos.map((p, i) => (
          <li key={p.id}>
            <button
              type="button"
              aria-label={`Open photo ${i + 1} of ${photos.length}`}
              onClick={() => {
                setAt(i);
                box.current?.showModal();
              }}
              className="block w-full overflow-hidden rounded-xl bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400"
            >
              {photos.length === 1 ? (
                <Image src={p.url} alt={`Photo from ${by}`} width={1200} height={900} sizes="(max-width: 700px) 100vw, 640px" className="max-h-96 w-full object-cover" />
              ) : (
                <Image src={p.url} alt={`Photo from ${by}`} width={480} height={480} sizes="(max-width: 640px) 50vw, 210px" className="aspect-square w-full object-cover" />
              )}
            </button>
          </li>
        ))}
      </ul>
      <dialog
        ref={box}
        aria-label={`Photo ${at + 1} of ${photos.length}`}
        onClick={(e) => e.target === e.currentTarget && box.current?.close()}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") move(-1);
          if (e.key === "ArrowRight") move(1);
        }}
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-black/95 p-0"
      >
        <Image src={photos[at].url} alt={`Photo from ${by}`} width={1600} height={1200} sizes="100vw" className="pointer-events-none h-full w-full object-contain" />
        <button type="button" aria-label="Close" onClick={() => box.current?.close()} className={`${round} right-3 top-3`}>
          <X className="h-6 w-6" />
        </button>
        {photos.length > 1 && (
          <>
            <button type="button" aria-label="Photo before" onClick={() => move(-1)} className={`${round} bottom-6 left-6`}>
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button type="button" aria-label="Next photo" onClick={() => move(1)} className={`${round} bottom-6 right-6`}>
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        )}
      </dialog>
    </>
  );
}
