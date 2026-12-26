"use client";

// The installer's public page: photos of their work, a short bio and where
// else to find them.

import { useRef, useState } from "react";
import Image from "next/image";
import { Camera } from "lucide-react";
import BottomDrawer from "@/components/build/BottomDrawer";
import { deletePortfolioPhoto, updatePortfolioSettings, uploadPortfolioPhoto, type PortfolioPhoto } from "@/app/actions/profile";
import { Busy, Card, ErrorNote, inputCls, quietBtn, secondaryBtn } from "@/components/dashboard/ui";
import { shrinkImage } from "@/lib/shrink-image";
import { Field, SaveBar } from "./kit";
import type { ScreenProps } from "./types";

const BIO_MAX = 280;

function Photos({ profile, patch }: ScreenProps) {
  const photos = profile.portfolio_photos ?? [];
  const input = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [open, setOpen] = useState<PortfolioPhoto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async (files: File[]) => {
    setError(null);
    let have = photos;
    let missed = 0;
    for (const [i, f] of files.entries()) {
      setAdding(files.length > 1 ? `${i + 1} of ${files.length}` : "Adding");
      try {
        const { base64, ext } = await shrinkImage(f);
        const r = await uploadPortfolioPhoto(profile.id, base64, ext);
        if (!r.success || !r.photo) throw new Error(r.error);
        have = [...have, r.photo];
        patch({ portfolio_photos: have });
      } catch {
        missed++;
      }
    }
    setAdding(null);
    if (missed) setError(missed === files.length ? "Couldn't add that. Try a JPG or PNG photo." : `${missed} of ${files.length} photos couldn't be added. The rest are on your page.`);
  };

  const remove = async (p: PortfolioPhoto) => {
    setDeleting(true);
    const r = await deletePortfolioPhoto(profile.id, p.url).catch(() => null);
    setDeleting(false);
    setOpen(null);
    if (!r?.success) return setError("Couldn't delete that photo. Please try again.");
    patch({ portfolio_photos: photos.filter((x) => x.url !== p.url) });
  };

  return (
    <Card title="Photos of your work">
      {photos.length === 0 && <p className="mb-3 text-slate-300">Real jobs you&apos;ve finished are what customers look at first.</p>}
      <div className="grid grid-cols-3 gap-2">
        {photos.map((p, i) => (
          <button key={p.url} type="button" aria-label={`Photo ${i + 1}`} onClick={() => setOpen(p)} className="relative aspect-square overflow-hidden rounded-xl bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400">
            <Image src={p.url} alt={p.caption || ""} fill sizes="200px" className="object-cover" />
          </button>
        ))}
        <button
          type="button"
          disabled={!!adding}
          onClick={() => input.current?.click()}
          className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl bg-slate-800 text-sm font-bold text-white hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400"
        >
          <Busy on={!!adding}>
            <Camera className="h-6 w-6 text-yellow-400" aria-hidden />
          </Busy>
          {adding ?? "Add photos"}
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) add(files);
        }}
      />
      <div className="mt-3 empty:hidden">
        <ErrorNote>{error}</ErrorNote>
      </div>
      <BottomDrawer isOpen={!!open} onClose={() => setOpen(null)} title="Photo">
        {open && (
          <>
            <div className="relative h-[50vh] overflow-hidden rounded-xl bg-slate-950">
              <Image src={open.url} alt={open.caption || "Photo of your work"} fill sizes="600px" className="object-contain" />
            </div>
            <button type="button" disabled={deleting} onClick={() => remove(open)} className={`${secondaryBtn} mt-4 !bg-red-500/20 !text-red-200 hover:!bg-red-500/30`}>
              <Busy on={deleting}>Delete this photo</Busy>
            </button>
          </>
        )}
      </BottomDrawer>
    </Card>
  );
}

export default function PageDetails(props: ScreenProps) {
  const { profile, done } = props;
  const [was] = useState({ bio: profile.bio ?? "", instagram_url: profile.instagram_url ?? "", facebook_url: profile.facebook_url ?? "" });
  const [v, setV] = useState(was);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const write = async () => {
    setWriting(true);
    setError(null);
    try {
      const res = await fetch("/api/profile/generate-bio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessName: profile.business_name || undefined, firstName: profile.first_name || undefined, city: profile.city || undefined, state: profile.state || undefined, existingBio: v.bio.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok || !data.bio) throw new Error();
      setV((x) => ({ ...x, bio: String(data.bio).slice(0, BIO_MAX) }));
    } catch {
      setError("Couldn't write one just now. Try again in a minute, or type your own.");
    }
    setWriting(false);
  };

  const save = async () => {
    const r = await updatePortfolioSettings({ user_id: profile.id, ...v });
    if (!r.success) return r.error || "That didn't save. Please try again.";
    done({ bio: v.bio.trim() || null, instagram_url: v.instagram_url.trim() || null, facebook_url: v.facebook_url.trim() || null });
  };

  return (
    <>
      <Photos {...props} />
      <Card
        title="About you"
        action={
          <button type="button" onClick={write} disabled={writing} className={quietBtn}>
            <Busy on={writing}>{v.bio.trim() ? "Reword it" : "Write it for me"}</Busy>
          </button>
        }
      >
        <textarea
          aria-label="About you"
          value={v.bio}
          maxLength={BIO_MAX}
          rows={5}
          placeholder="How long you've been building, what you care about, where you work."
          onChange={(e) => setV({ ...v, bio: e.target.value })}
          className={`${inputCls} resize-none py-3 leading-relaxed`}
        />
        <p className="mt-1 text-sm text-slate-400">{BIO_MAX - v.bio.length} characters left</p>
        <ErrorNote>{error}</ErrorNote>
      </Card>
      <Card title="Where else to find you">
        <div className="space-y-4">
          <Field label="Instagram">
            <input value={v.instagram_url} onChange={(e) => setV({ ...v, instagram_url: e.target.value })} placeholder="@yourbusiness" autoCapitalize="none" className={inputCls} />
          </Field>
          <Field label="Facebook">
            <input value={v.facebook_url} onChange={(e) => setV({ ...v, facebook_url: e.target.value })} placeholder="Page name or link" autoCapitalize="none" className={inputCls} />
          </Field>
        </div>
      </Card>
      <SaveBar changed={JSON.stringify(v) !== JSON.stringify(was)} onSave={save} />
    </>
  );
}
