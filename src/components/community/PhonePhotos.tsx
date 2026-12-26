"use client";

// On a computer: a code to scan with the phone the photos are on. They appear
// here as they arrive. The parent keeps the code and attaches them on posting.

import { useEffect, useRef, useState } from "react";
import QRCode from "react-qr-code";
import { Smartphone } from "lucide-react";
import { createUploadSession } from "@/app/actions/qr-upload";
import { ErrorNote } from "@/components/dashboard/ui";

export interface FromPhone {
  token: string;
  urls: string[];
}

export default function PhonePhotos({ onPhotos }: { onPhotos: (got: FromPhone) => void }) {
  const [wide, setWide] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState("");
  const tell = useRef(onPhotos);
  tell.current = onPhotos;
  const seen = useRef(0);

  useEffect(() => setWide(window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches), []);

  useEffect(() => {
    if (!token) return;
    const timer = setInterval(async () => {
      try {
        const { images } = (await (await fetch(`/api/community/qr-upload?token=${token}`)).json()) as { images: { url: string }[] };
        if (images.length > seen.current) {
          seen.current = images.length;
          tell.current({ token, urls: images.map((i) => i.url) });
        }
      } catch {
        // Tries again in a moment
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [token]);

  if (!wide) return null;
  if (!token) {
    return (
      <>
        <button
          type="button"
          onClick={async () => {
            setError("");
            try {
              setToken((await createUploadSession()).token);
            } catch {
              setError("Couldn't make a code. Try again.");
            }
          }}
          className="flex min-h-11 items-center gap-2 text-sm font-semibold text-yellow-400 hover:text-yellow-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400"
        >
          <Smartphone className="h-5 w-5" aria-hidden /> Send photos from your phone
        </button>
        <ErrorNote>{error}</ErrorNote>
      </>
    );
  }
  return (
    <div className="flex items-center gap-4 rounded-xl bg-slate-950 p-4">
      <span className="shrink-0 rounded-xl bg-white p-3">
        <QRCode value={`${window.location.origin}/upload?token=${token}`} size={128} level="M" />
      </span>
      <p className="text-slate-300">Scan this with your phone&apos;s camera and pick your photos. They show up here in a few seconds. The code works for 30 minutes.</p>
    </div>
  );
}
