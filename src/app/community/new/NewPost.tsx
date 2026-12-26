"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { addPhonePhotos, createPost } from "@/app/actions/community";
import PhonePhotos, { type FromPhone } from "@/components/community/PhonePhotos";
import PhotoPicker, { sendPhotos, Thumb, type Picked } from "@/components/community/PhotoPicker";
import PageHeader from "@/components/dashboard/PageHeader";
import { Busy, ErrorNote, inputCls, primaryBtn } from "@/components/dashboard/ui";
import { MAX_TEXT, MAX_TITLE, POST_PHOTOS, type Topic } from "@/lib/community";

const label = "mb-1.5 block font-bold text-white";

export default function NewPost({ topics, start }: { topics: Topic[]; start: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [topicId, setTopicId] = useState(start);
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [phone, setPhone] = useState<FromPhone | null>(null);
  const [removed, setRemoved] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const topic = topics.find((t) => t.id === topicId);
  const phoneUrls = (phone?.urls ?? []).filter((u) => !removed.includes(u));

  async function post(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!title.trim() || !content.trim()) return setError(title.trim() ? "Add some details." : "Add a title.");
    setBusy(true);
    setError("");
    try {
      const r = await createPost({ topicId, title, content });
      if (!r.ok) {
        setError(r.error);
        return setBusy(false);
      }
      // The post is up from here on, so a lost photo is a note on it, not a retry
      let failed = await sendPhotos({ postId: r.id }, photos);
      if (phone && phoneUrls.length > 0 && !(await addPhonePhotos(r.id, phone.token, phoneUrls).catch(() => ({ ok: false }))).ok) failed += phoneUrls.length;
      router.replace(`/community/post/${r.id}${failed ? `?missing=${failed}` : ""}`);
    } catch {
      setError("Your post didn't go up. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader title="New post" back="/community" />
      <main className="mx-auto max-w-2xl p-4">
        <form onSubmit={post} onChange={() => error && setError("")} className="space-y-4 rounded-2xl bg-slate-900 p-4">
          <div>
            <label htmlFor="title" className={label}>
              Title
            </label>
            <input id="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={MAX_TITLE} placeholder="How do you price a second rack?" autoComplete="off" className={inputCls} />
          </div>
          <div>
            <label htmlFor="details" className={label}>
              Details
            </label>
            <textarea id="details" value={content} onChange={(e) => setContent(e.target.value)} maxLength={MAX_TEXT} rows={6} placeholder="What you tried, what happened, what you want to know" className={`${inputCls} py-3`} />
            <PhotoPicker photos={photos} onChange={setPhotos} max={POST_PHOTOS - phoneUrls.length} />
            {phoneUrls.length > 0 && (
              <ul className="mb-2 grid grid-cols-3 gap-2">
                {phoneUrls.map((u, i) => (
                  <Thumb key={u} src={u} label={`Remove photo ${i + 1} from your phone`} onRemove={() => setRemoved((r) => [...r, u])} />
                ))}
              </ul>
            )}
            <PhonePhotos onPhotos={setPhone} />
          </div>
          <div>
            <label htmlFor="topic" className={label}>
              Topic
            </label>
            <select id="topic" value={topicId} onChange={(e) => setTopicId(e.target.value)} className={inputCls}>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            {topic?.description && <p className="mt-1.5 text-sm text-slate-400">{topic.description}</p>}
          </div>
          <ErrorNote>{error}</ErrorNote>
          <button type="submit" disabled={busy} className={primaryBtn}>
            <Busy on={busy}>Post</Busy>
          </button>
          <p className="text-center text-sm text-slate-400">Other installers see your business name with this.</p>
        </form>
      </main>
    </div>
  );
}
