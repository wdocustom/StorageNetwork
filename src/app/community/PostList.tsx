"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Pin, SquarePen } from "lucide-react";
import Avatar from "@/components/community/Avatar";
import PageHeader from "@/components/dashboard/PageHeader";
import { inputCls, primaryBtn } from "@/components/dashboard/ui";
import type { PostSummary, Topic } from "@/lib/community";
import { timeAgo } from "@/lib/reviews";

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400";
const MINE = "mine";

/** Newest activity first, whether that's a post or a reply. */
export default function PostList({ posts, topics }: { posts: PostSummary[]; topics: Topic[] }) {
  const [show, setShow] = useState("");
  const list = posts.filter((p) => !show || (show === MINE ? p.mine : p.topic.slug === show));
  const picked = topics.find((t) => t.slug === show);

  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader title="Community" subtitle="Questions and builds from other installers" back="/dashboard/more" />
      <main className="mx-auto max-w-2xl space-y-3 p-4">
        <Link href={picked ? `/community/new?topic=${picked.slug}` : "/community/new"} className={primaryBtn}>
          <SquarePen className="h-5 w-5" aria-hidden /> Ask or share something
        </Link>

        {posts.length > 0 && (
          <select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value)} className={`${inputCls} !bg-slate-900`}>
            <option value="">All posts</option>
            {posts.some((p) => p.mine) && <option value={MINE}>My posts</option>}
            {topics.map((t) => (
              <option key={t.id} value={t.slug}>
                {t.name} ({posts.filter((p) => p.topic.slug === t.slug).length})
              </option>
            ))}
          </select>
        )}

        {list.length === 0 ? (
          <section className="rounded-2xl bg-slate-900 p-4">
            <h2 className="text-lg font-extrabold text-white">{picked ? `Nothing in ${picked.name} yet` : "No posts yet"}</h2>
            <p className="mt-1 text-slate-300">{picked?.description || "Ask how others handle something, or show a rack you're proud of."}</p>
          </section>
        ) : (
          <ul className="divide-y divide-slate-800 overflow-hidden rounded-2xl bg-slate-900">
            {list.map((p) => (
              <li key={p.id}>
                <Link href={`/community/post/${p.id}`} className={`flex gap-3 px-4 py-3.5 hover:bg-slate-800/60 active:bg-slate-800 ${focus}`}>
                  <Avatar author={p.author} />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-bold leading-snug text-white">
                      {p.pinned && <Pin className="mr-1.5 inline h-4 w-4 text-yellow-400" aria-label="Pinned" />}
                      {p.title}
                    </span>
                    <span className="mt-0.5 block text-sm text-slate-400">
                      {p.author.name}, {timeAgo(p.postedAt).toLowerCase()}
                    </span>
                    <span className="mt-1 line-clamp-2 break-words text-sm text-slate-300">{p.preview}</span>
                    <span className={`mt-1.5 block text-sm font-semibold ${p.replies ? "text-slate-300" : "text-yellow-400"}`}>
                      {p.replies === 0 ? "No replies yet" : `${p.replies} ${p.replies === 1 ? "reply" : "replies"}`}
                    </span>
                  </span>
                  {p.photo && <Image src={p.photo} alt="" width={72} height={72} sizes="72px" className="h-[72px] w-[72px] shrink-0 rounded-xl object-cover" />}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
