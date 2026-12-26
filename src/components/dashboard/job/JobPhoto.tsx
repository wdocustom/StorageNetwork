"use client";

// A photo of the finished job, kept on the ticket. Saving one doesn't change
// where the job stands.

import { useRef, useState } from "react";
import Image from "next/image";
import { Camera } from "lucide-react";
import { uploadJobPhoto } from "@/app/actions/photo-upload";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { Busy, Card, ErrorNote, secondaryBtn } from "@/components/dashboard/ui";

export default function JobPhoto({ leadId, photoUrl, onSaved }: { leadId: string; photoUrl: string | null; onSaved: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const photo = saved ?? photoUrl;

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("photo", await shrinkPhoto(file, "job.jpg"));
      const r = await uploadJobPhoto(leadId, body);
      if (!r.success || !r.publicUrl) return setError(r.error || "The photo didn't save. Please try again.");
      setSaved(r.publicUrl);
      onSaved();
    } catch {
      setError("The photo didn't upload. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Finished photo">
      {photo ? (
        <Image src={photo} alt="The finished job" width={800} height={600} unoptimized className="mb-3 max-h-80 w-full rounded-xl object-cover" />
      ) : (
        <p className="mb-3 text-slate-300">Keep a photo of the finished job, in case a question comes up later.</p>
      )}
      <input ref={input} type="file" accept="image/*" onChange={upload} className="hidden" aria-label="Photo of the finished job" />
      <button type="button" onClick={() => input.current?.click()} disabled={busy} className={secondaryBtn}>
        <Busy on={busy}>
          <Camera className="h-5 w-5" aria-hidden /> {photo ? "Change the photo" : "Add a photo"}
        </Busy>
      </button>
      {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
    </Card>
  );
}
