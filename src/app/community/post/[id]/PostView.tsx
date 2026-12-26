"use client";

// One post and its replies. Changes save, then the page reloads its data, so
// what's shown is always what everyone else sees.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, ThumbsUp, Trash2 } from "lucide-react";
import { addReply, deletePost, deleteReply, editPost, setHelpful } from "@/app/actions/community";
import Avatar from "@/components/community/Avatar";
import PhotoPicker, { sendPhotos, Thumb, type Picked } from "@/components/community/PhotoPicker";
import Photos from "@/components/community/Photos";
import PageHeader from "@/components/dashboard/PageHeader";
import { Busy, ErrorNote, inputCls, primaryBtn, quietBtn, secondaryBtn } from "@/components/dashboard/ui";
import { linkParts, MAX_TEXT, MAX_TITLE, POST_PHOTOS, REPLY_PHOTOS, type PostDetail, type Reply } from "@/lib/community";
import { timeAgo } from "@/lib/reviews";

const OFFLINE = "That didn't go through. Check your connection and try again.";
const lost = (n: number) => `${n === 1 ? "1 photo" : `${n} photos`} didn't upload.`;
const deleteBtn = "min-h-11 px-1 text-sm font-semibold text-red-400 hover:text-red-300 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400";

export default function PostView({ post, missing }: { post: PostDetail; missing: number }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(missing > 0 ? `Your post is up, but ${lost(missing)} Tap Edit to add ${missing === 1 ? "it" : "them"} again.` : "");
  const top = post.replies.filter((r) => !r.parentId);

  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader title={post.topic.name} back="/community" />
      <main className="mx-auto max-w-2xl space-y-3 p-4">
        <ErrorNote>{note}</ErrorNote>
        <article className="rounded-2xl bg-slate-900 p-4">
          {editing ? (
            <EditPost
              post={post}
              onDone={(failed) => {
                setEditing(false);
                setNote(failed ? `Saved, but ${lost(failed)}` : "");
                router.refresh();
              }}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <>
              <h1 className="break-words text-2xl font-extrabold leading-tight text-white">{post.title}</h1>
              <Byline author={post.author} at={post.postedAt} />
              <Text>{post.content}</Text>
              <Photos photos={post.photos} by={post.author.name} />
              <div className="mt-3 flex items-center gap-4">
                <Helpful key={`${post.helpful}${post.iFoundHelpful}`} target={{ postId: post.id }} count={post.helpful} on={post.iFoundHelpful} />
                {post.canEdit && (
                  <button type="button" onClick={() => setEditing(true)} className="flex min-h-11 items-center gap-1.5 text-sm font-semibold text-slate-300 hover:text-white">
                    <Pencil className="h-4 w-4" aria-hidden /> Edit
                  </button>
                )}
                {post.canDelete && (
                  <Delete
                    what="this post and its replies"
                    run={() => deletePost(post.id)}
                    done={() => {
                      router.replace("/community");
                      router.refresh();
                    }}
                  />
                )}
              </div>
            </>
          )}
        </article>

        <section aria-labelledby="replies" className="rounded-2xl bg-slate-900 p-4">
          <h2 id="replies" className="text-lg font-extrabold text-white">
            {post.replies.length === 0 ? "Be the first to reply" : `${post.replies.length} ${post.replies.length === 1 ? "reply" : "replies"}`}
          </h2>
          {top.length > 0 && (
            <ul className="divide-y divide-slate-800">
              {top.map((r) => (
                <li key={r.id} id={`reply-${r.id}`} className="scroll-mt-20 py-4">
                  <OneReply reply={r} answers={post.replies.filter((c) => c.parentId === r.id)} postId={post.id} />
                </li>
              ))}
            </ul>
          )}
          <div className={top.length > 0 ? "border-t border-slate-800 pt-4" : "pt-3"}>
            <ReplyForm postId={post.id} parentId={null} label="Your reply" />
          </div>
        </section>
      </main>
    </div>
  );
}

function Byline({ author, at }: { author: PostDetail["author"]; at: string }) {
  return (
    <div className="mt-3 flex items-center gap-3">
      <Avatar author={author} />
      <p className="min-w-0">
        <span className="block truncate font-bold text-white">{author.name}</span>
        <span className="block text-sm text-slate-400" suppressHydrationWarning>
          {timeAgo(at)}
        </span>
      </p>
    </div>
  );
}

function Text({ children }: { children: string }) {
  if (!children) return null;
  return (
    <p className="mt-3 whitespace-pre-wrap break-words leading-relaxed text-slate-200">
      {linkParts(children).map((part, i) =>
        part.href ? (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-yellow-400 underline underline-offset-2">
            {part.text}
          </a>
        ) : (
          part.text
        ),
      )}
    </p>
  );
}

function OneReply({ reply, answers, postId }: { reply: Reply; answers: Reply[]; postId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const row = (r: Reply) => (
    <>
      <div className="-mt-3">
        <Byline author={r.author} at={r.postedAt} />
      </div>
      <Text>{r.content}</Text>
      <Photos photos={r.photos} by={r.author.name} />
      <div className="mt-1 flex items-center gap-4">
        <Helpful key={`${r.helpful}${r.iFoundHelpful}`} target={{ replyId: r.id }} count={r.helpful} on={r.iFoundHelpful} />
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-11 text-sm font-semibold text-slate-300 hover:text-white">
          Reply
        </button>
        {r.canDelete && <Delete what="this reply" run={() => deleteReply(r.id)} done={() => router.refresh()} />}
      </div>
    </>
  );
  return (
    <>
      {row(reply)}
      {answers.length > 0 && (
        <ul className="ml-4 mt-3 space-y-4 border-l-2 border-slate-800 pl-4">
          {answers.map((a) => (
            <li key={a.id} id={`reply-${a.id}`} className="scroll-mt-20">{row(a)}</li>
          ))}
        </ul>
      )}
      {open && (
        <div className="ml-4 mt-3 border-l-2 border-slate-800 pl-4">
          <ReplyForm postId={postId} parentId={reply.id} label={`Reply to ${reply.author.name}`} focus onSent={() => setOpen(false)} />
        </div>
      )}
    </>
  );
}

function Helpful({ target, count, on }: { target: { postId: string } | { replyId: string }; count: number; on: boolean }) {
  const [state, setState] = useState({ count, on });
  const [busy, setBusy] = useState(false);
  async function toggle() {
    if (busy) return;
    const before = state;
    const next = !state.on;
    setBusy(true);
    setState({ on: next, count: Math.max(0, state.count + (next ? 1 : -1)) });
    const r = await setHelpful(target, next).catch(() => null);
    setState(r?.ok ? { on: next, count: r.helpful } : before);
    setBusy(false);
  }
  return (
    <button
      type="button"
      aria-pressed={state.on}
      onClick={toggle}
      className={`flex min-h-11 items-center gap-1.5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400 ${state.on ? "text-yellow-400" : "text-slate-300 hover:text-white"}`}
    >
      <ThumbsUp className={`h-4 w-4 ${state.on ? "fill-current" : ""}`} aria-hidden /> Helpful{state.count > 0 && ` (${state.count})`}
    </button>
  );
}

/** Asks once before deleting, right where the button is. */
function Delete({ what, run, done }: { what: string; run: () => Promise<{ ok: true } | { ok: false; error: string }>; done: () => void }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className="flex min-h-11 items-center gap-1.5 text-sm font-semibold text-slate-300 hover:text-white">
        <Trash2 className="h-4 w-4" aria-hidden /> Delete
      </button>
    );
  }
  return (
    <span className="min-w-0">
      {error ? <span className="block text-sm text-red-300">{error}</span> : <span className="sr-only">Delete {what}?</span>}
      <button
        type="button"
        autoFocus
        disabled={busy}
        aria-label={`Yes, delete ${what}`}
        onClick={() =>
          start(async () => {
            const r = await run().catch(() => ({ ok: false as const, error: OFFLINE }));
            if (r.ok) done();
            else setError(r.error);
          })
        }
        className={deleteBtn}
      >
        {busy ? "Deleting" : "Yes, delete"}
      </button>
      <button type="button" disabled={busy} onClick={() => setAsking(false)} className="ml-3 min-h-11 text-sm font-semibold text-slate-300 hover:text-white">
        Keep it
      </button>
    </span>
  );
}

function ReplyForm({ postId, parentId, label, focus, onSent }: { postId: string; parentId: string | null; label: string; focus?: boolean; onSent?: () => void }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!text.trim() && photos.length === 0) return setError("Write something first.");
    setBusy(true);
    setError("");
    try {
      const r = await addReply({ postId, parentId, content: text, hasPhotos: photos.length > 0 });
      if (!r.ok) return setError(r.error);
      const failed = await sendPhotos({ replyId: r.id }, photos);
      setText("");
      setPhotos([]);
      if (failed) setError(`Your reply is up, but ${lost(failed)}`);
      router.refresh();
      if (!failed) onSent?.();
    } catch {
      setError(OFFLINE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send} className="space-y-2">
      <textarea aria-label={label} placeholder={label} value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_TEXT} rows={3} autoFocus={focus} className={`${inputCls} py-3`} />
      <PhotoPicker photos={photos} onChange={setPhotos} max={REPLY_PHOTOS} />
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" disabled={busy} className={parentId ? secondaryBtn : primaryBtn}>
        <Busy on={busy}>Send reply</Busy>
      </button>
    </form>
  );
}

function EditPost({ post, onDone, onCancel }: { post: PostDetail; onDone: (failed: number) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(post.title);
  const [content, setContent] = useState(post.content);
  const [gone, setGone] = useState<string[]>([]);
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const kept = post.photos.filter((p) => !gone.includes(p.id));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await editPost({ postId: post.id, title, content, removePhotos: gone });
      if (!r.ok) return setError(r.error);
      onDone(await sendPhotos({ postId: post.id }, photos));
    } catch {
      setError(OFFLINE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <input aria-label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={MAX_TITLE} className={`${inputCls} font-bold`} />
      <textarea aria-label="Details" value={content} onChange={(e) => setContent(e.target.value)} maxLength={MAX_TEXT} rows={10} className={`${inputCls} py-3`} />
      {kept.length > 0 && (
        <ul className="grid grid-cols-3 gap-2">
          {kept.map((p, i) => (
            <Thumb key={p.id} src={p.url} label={`Remove photo ${i + 1}`} onRemove={() => setGone((g) => [...g, p.id])} />
          ))}
        </ul>
      )}
      <PhotoPicker photos={photos} onChange={setPhotos} max={POST_PHOTOS - kept.length} />
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" disabled={busy} className={primaryBtn}>
        <Busy on={busy}>Save changes</Busy>
      </button>
      <button type="button" disabled={busy} onClick={onCancel} className={`${quietBtn} w-full`}>
        Cancel
      </button>
    </form>
  );
}
