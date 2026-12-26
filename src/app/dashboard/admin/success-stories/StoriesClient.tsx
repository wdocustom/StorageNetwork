"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Loader2, Trash2, Upload } from "lucide-react";
import {
  deleteSocialNumbers,
  saveSocialNumbers,
  saveStory,
  setStoryImages,
  setStoryPublished,
  uploadStoryImage,
  type AdminStoryBusiness,
  type StoryFields,
} from "@/app/actions/admin-success-stories";
import { IMAGE_STAGES, STAGE_LABEL, storySlug, type ImageStage, type StoryImage } from "@/lib/success-stories";

const input = "mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-yellow-400 focus:outline-none";
const label = "block text-sm font-semibold text-stone-300";

export default function StoriesClient({ initial }: { initial: AdminStoryBusiness[] }) {
  const [businesses, setBusinesses] = useState(initial);
  const [selectedId, setSelectedId] = useState<string | null>(initial.find((b) => b.story)?.id ?? initial[0]?.id ?? null);
  const selected = businesses.find((b) => b.id === selectedId) ?? null;
  const update = (id: string, patch: Partial<AdminStoryBusiness>) => setBusinesses((bs) => bs.map((b) => (b.id === id ? { ...b, ...patch } : b)));

  if (!businesses.length) return <p className="rounded-2xl bg-slate-900 p-4 text-slate-300">No tote rental businesses yet.</p>;

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
      <ul className="space-y-1.5">
        {businesses.map((b) => (
          <li key={b.id}>
            <button
              onClick={() => setSelectedId(b.id)}
              className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                b.id === selectedId ? "border-yellow-400 bg-yellow-400/10" : "border-slate-800 bg-slate-900 hover:border-slate-600"
              }`}
            >
              <span className="block font-semibold text-white">{b.name}</span>
              <span className="text-xs text-stone-400">
                {b.story ? (b.story.status === "published" ? "Published" : "Draft") : "No story yet"}
                {b.status !== "live" ? ", site not live" : ""}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {selected && <Editor key={selected.id} biz={selected} onChange={(patch) => update(selected.id, patch)} />}
    </div>
  );
}

function Editor({ biz, onChange }: { biz: AdminStoryBusiness; onChange: (p: Partial<AdminStoryBusiness>) => void }) {
  const s = biz.story;
  const [f, setF] = useState<StoryFields>({
    slug: s?.slug ?? storySlug(biz.slug),
    headline: s?.headline ?? "",
    summary: s?.summary ?? "",
    body: s?.body ?? "",
    before_note: s?.before_note ?? "",
    quote: s?.quote ?? "",
    quote_by: s?.quote_by ?? "",
    social_url: s?.social_url ?? "",
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: keyof StoryFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const dirty = useMemo(() => !s || (Object.keys(f) as (keyof StoryFields)[]).some((k) => (f[k] || "") !== ((s[k] as string | null) || "")), [f, s]);

  const save = async () => {
    setBusy("save");
    const res = await saveStory(biz.id, f);
    setBusy(null);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    onChange({ story: res.story });
    setF((x) => ({ ...x, slug: res.story.slug }));
    setMsg({ ok: true, text: "Saved." });
  };

  const publish = async (on: boolean) => {
    if (!s) return;
    setBusy("publish");
    const res = await setStoryPublished(s.id, on);
    setBusy(null);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    onChange({ story: res.story });
    setMsg({ ok: true, text: on ? "Published." : "Back to draft." });
  };

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">{biz.name}</h2>
            <p className="text-sm text-stone-400">
              {[biz.city, biz.state].filter(Boolean).join(", ") || "No city set"}. Joined {new Date(biz.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.
            </p>
          </div>
          {s && (
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`/success-stories/${s.slug}${s.status === "published" ? "" : "?preview=1"}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-sm font-semibold hover:border-yellow-400 hover:text-yellow-400"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {s.status === "published" ? "View page" : "Preview"}
              </a>
              <button
                onClick={() => publish(s.status !== "published")}
                disabled={!!busy || dirty}
                title={dirty ? "Save your changes first" : undefined}
                className={`rounded-lg px-3 py-1.5 text-sm font-bold disabled:opacity-50 ${
                  s.status === "published" ? "border border-slate-700 text-stone-300 hover:border-red-400 hover:text-red-300" : "bg-yellow-400 text-slate-900 hover:bg-yellow-300"
                }`}
              >
                {busy === "publish" ? <Loader2 className="h-4 w-4 animate-spin" /> : s.status === "published" ? "Unpublish" : "Publish"}
              </button>
            </div>
          )}
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className={label}>
            Page address
            <div className="mt-1 flex items-center rounded-lg border border-slate-700 bg-slate-900 text-sm focus-within:border-yellow-400">
              <span className="pl-3 text-slate-500">/success-stories/</span>
              <input value={f.slug} onChange={set("slug")} className="w-full bg-transparent px-1 py-2 text-white focus:outline-none" />
            </div>
          </label>
          <label className={label}>
            Instagram, Facebook or TikTok link
            <input value={f.social_url} onChange={set("social_url")} placeholder="https://instagram.com/..." className={input} />
          </label>
          <label className={`${label} sm:col-span-2`}>
            Headline
            <input value={f.headline} onChange={set("headline")} placeholder="From 0 bookings to booked every weekend in 8 weeks" className={input} />
          </label>
          <label className={`${label} sm:col-span-2`}>
            Summary (one or two sentences, shown on the list page and in search results)
            <textarea value={f.summary} onChange={set("summary")} rows={2} className={input} />
          </label>
          <label className={`${label} sm:col-span-2`}>
            Where they started
            <textarea value={f.before_note} onChange={set("before_note")} rows={3} placeholder="Leave a blank line between paragraphs." className={input} />
          </label>
          <label className={`${label} sm:col-span-2`}>
            How they grew
            <textarea value={f.body} onChange={set("body")} rows={7} placeholder="What they did, week by week. Leave a blank line between paragraphs." className={input} />
          </label>
          <label className={label}>
            Quote from the owner
            <textarea value={f.quote} onChange={set("quote")} rows={3} className={input} />
          </label>
          <label className={label}>
            Quote by
            <input value={f.quote_by} onChange={set("quote_by")} placeholder="Name, owner of ..." className={input} />
          </label>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <button onClick={save} disabled={!!busy || !dirty} className="rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-900 hover:bg-yellow-300 disabled:opacity-50">
            {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : s ? "Save changes" : "Create draft"}
          </button>
          {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.text}</p>}
        </div>
      </section>

      {s ? (
        <Pictures storyId={s.id} images={s.images ?? []} onImages={(images) => onChange({ story: { ...s, images } })} />
      ) : (
        <p className="text-sm text-stone-400">Create the draft to add screenshots.</p>
      )}

      <SocialNumbersBox biz={biz} onChange={onChange} />
    </div>
  );
}

function Pictures({ storyId, images, onImages }: { storyId: string; images: StoryImage[]; onImages: (i: StoryImage[]) => void }) {
  const [stage, setStage] = useState<ImageStage>("before");
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const upload = async (file: File) => {
    setBusy(true);
    setErr(null);
    const base64 = await new Promise<string>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
      r.readAsDataURL(file);
    });
    const res = await uploadStoryImage(storyId, base64, file.type, stage, caption);
    setBusy(false);
    if (!res.ok) return setErr(res.error);
    onImages(res.images);
    setCaption("");
  };

  const saveImages = async (next: StoryImage[]) => {
    const res = await setStoryImages(storyId, next);
    if (!res.ok) return setErr(res.error);
    onImages(res.images);
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
      <h3 className="text-lg font-bold">Screenshots</h3>
      <p className="mt-1 text-sm text-stone-400">Their Instagram or Facebook before, along the way and now. Crop out anyone who hasn&apos;t agreed to be shown.</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className={label}>
          Stage
          <select value={stage} onChange={(e) => setStage(e.target.value as ImageStage)} className={input}>
            {IMAGE_STAGES.map((st) => (
              <option key={st} value={st}>
                {STAGE_LABEL[st]}
              </option>
            ))}
          </select>
        </label>
        <label className={`${label} min-w-[220px] flex-1`}>
          Caption
          <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Instagram on day 14: 41 followers" className={input} />
        </label>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-900 hover:bg-yellow-300">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          Upload image
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload(file);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {err && <p className="mt-2 text-sm text-red-400">{err}</p>}
      {images.length > 0 && (
        <ul className="mt-5 grid gap-4 sm:grid-cols-2">
          {images.map((img, i) => (
            <li key={img.url} className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt="" className="h-48 w-full bg-slate-900 object-contain" />
              <div className="space-y-2 p-3">
                <select
                  value={img.stage}
                  onChange={(e) => saveImages(images.map((x, j) => (j === i ? { ...x, stage: e.target.value as ImageStage } : x)))}
                  className={input}
                >
                  {IMAGE_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {STAGE_LABEL[st]}
                    </option>
                  ))}
                </select>
                <input
                  defaultValue={img.caption}
                  onBlur={(e) => e.target.value !== img.caption && saveImages(images.map((x, j) => (j === i ? { ...x, caption: e.target.value } : x)))}
                  placeholder="Caption"
                  className={input}
                />
                <button
                  onClick={() => confirm("Remove this image from the story?") && saveImages(images.filter((_, j) => j !== i))}
                  className="inline-flex items-center gap-1.5 text-sm text-stone-400 hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SocialNumbersBox({ biz, onChange }: { biz: AdminStoryBusiness; onChange: (p: Partial<AdminStoryBusiness>) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [row, setRow] = useState({ date: today, followers: "", following: "", posts: "", note: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const n = (v: string) => (v.trim() === "" ? undefined : Number(v));

  const add = async () => {
    setBusy(true);
    setErr(null);
    const entry = { followers: n(row.followers), following: n(row.following), posts: n(row.posts), note: row.note || undefined };
    const res = await saveSocialNumbers(biz.id, row.date, entry);
    setBusy(false);
    if (!res.ok) return setErr(res.error);
    const rest = biz.social.filter((x) => x.date !== row.date);
    onChange({ social: [...rest, { date: row.date, ...entry }].sort((a, b) => a.date.localeCompare(b.date)) });
    setRow({ date: today, followers: "", following: "", posts: "", note: "" });
  };

  const remove = async (date: string) => {
    const res = await deleteSocialNumbers(biz.id, date);
    if (!res.ok) return setErr(res.error);
    onChange({ social: biz.social.filter((x) => x.date !== date) });
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
      <h3 className="text-lg font-bold">Social numbers</h3>
      <p className="mt-1 text-sm text-stone-400">
        Their followers and posts on a given day, from their profile. The first entry is shown as where they started, the latest as now.
      </p>
      {biz.social.length > 0 && (
        <table className="mt-4 w-full text-left text-sm">
          <thead className="text-stone-400">
            <tr>
              <th className="py-1.5 font-semibold">Date</th>
              <th className="py-1.5 font-semibold">Followers</th>
              <th className="py-1.5 font-semibold">Following</th>
              <th className="py-1.5 font-semibold">Posts</th>
              <th className="py-1.5 font-semibold">Note</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {biz.social.map((x) => (
              <tr key={x.date} className="border-t border-slate-800 tabular-nums">
                <td className="py-1.5">{x.date}</td>
                <td className="py-1.5">{x.followers ?? ""}</td>
                <td className="py-1.5">{x.following ?? ""}</td>
                <td className="py-1.5">{x.posts ?? ""}</td>
                <td className="py-1.5 text-stone-400">{x.note ?? ""}</td>
                <td className="py-1.5 text-right">
                  <button onClick={() => remove(x.date)} className="text-stone-500 hover:text-red-400" aria-label={`Delete ${x.date}`}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-[150px_repeat(3,minmax(0,1fr))]">
        <label className={label}>
          Date
          <input type="date" value={row.date} onChange={(e) => setRow({ ...row, date: e.target.value })} className={input} />
        </label>
        {(["followers", "following", "posts"] as const).map((k) => (
          <label key={k} className={`${label} capitalize`}>
            {k}
            <input type="number" min={0} inputMode="numeric" value={row[k]} onChange={(e) => setRow({ ...row, [k]: e.target.value })} className={input} />
          </label>
        ))}
        <label className={`${label} sm:col-span-4`}>
          Note
          <input value={row.note} onChange={(e) => setRow({ ...row, note: e.target.value })} placeholder="Day 14 of daily posting" className={input} />
        </label>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button onClick={add} disabled={busy} className="rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-900 hover:bg-yellow-300 disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save numbers"}
        </button>
        {err && <p className="text-sm text-red-400">{err}</p>}
      </div>
    </section>
  );
}
