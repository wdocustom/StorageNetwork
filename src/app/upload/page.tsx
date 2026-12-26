"use client";

// Opened on a phone from the code on a computer's New post page. Photos land
// in that post a few seconds after they're picked.

import { useEffect, useRef, useState } from "react";
import { Check, ImagePlus } from "lucide-react";
import { Busy, ErrorNote, primaryBtn, secondaryBtn } from "@/components/dashboard/ui";
import { shrinkPhoto } from "@/lib/shrink-photo";

export default function PhoneUploadPage() {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [sent, setSent] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => setToken(new URLSearchParams(window.location.search).get("token")), []);

  async function send(files: File[]) {
    if (!token || files.length === 0) return;
    setBusy(true);
    setError("");
    let failed = 0;
    let why = "";
    for (const file of files) {
      try {
        const form = new FormData();
        form.set("token", token);
        form.set("image", await shrinkPhoto(file));
        const r = (await (await fetch("/api/community/qr-upload", { method: "POST", body: form })).json()) as { url?: string; error?: string };
        if (r.url) setSent((s) => [...s, r.url!]);
        else {
          failed++;
          why = r.error ?? "";
        }
      } catch {
        failed++;
        why = "Check your connection and try again.";
      }
    }
    if (failed) setError(`${failed === 1 ? "1 photo" : `${failed} photos`} didn't send. ${why}`);
    setBusy(false);
  }

  if (token === undefined) return <div className="min-h-screen bg-slate-950" />;
  return (
    <main className="min-h-screen bg-slate-950 p-4">
      <div className="mx-auto max-w-md space-y-3 rounded-2xl bg-slate-900 p-4">
        {token === null ? (
          <>
            <h1 className="text-lg font-extrabold text-white">This link doesn&apos;t work</h1>
            <p className="text-slate-300">Scan the code on your computer again. If it&apos;s been 30 minutes, make a new one there.</p>
          </>
        ) : (
          <>
            <h1 className="text-lg font-extrabold text-white">{sent.length ? `${sent.length} ${sent.length === 1 ? "photo" : "photos"} sent` : "Send photos to your computer"}</h1>
            <p className="text-slate-300">{sent.length ? "They're in your post. Finish it on your computer." : "Pick the photos for your post. They show up on your computer in a few seconds."}</p>
            {sent.length > 0 && (
              <ul className="grid grid-cols-3 gap-2">
                {sent.map((url) => (
                  <li key={url} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt="" className="aspect-square w-full rounded-xl object-cover" />
                    <Check className="absolute right-1 top-1 h-6 w-6 rounded-full bg-emerald-500 p-1 text-white" aria-label="Sent" />
                  </li>
                ))}
              </ul>
            )}
            <ErrorNote>{error}</ErrorNote>
            <button type="button" disabled={busy} onClick={() => input.current?.click()} className={sent.length ? secondaryBtn : primaryBtn}>
              <Busy on={busy}>
                <ImagePlus className="h-5 w-5" aria-hidden /> {sent.length ? "Send more" : "Choose photos"}
              </Busy>
            </button>
            <input
              ref={input}
              type="file"
              accept="image/*"
              multiple
              aria-label="Photos"
              tabIndex={-1}
              className="sr-only"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                void send(files);
              }}
            />
          </>
        )}
      </div>
    </main>
  );
}
