import Link from "next/link";
import PageHeader from "@/components/dashboard/PageHeader";
import { loadPost, requireMember } from "@/lib/server/community";
import PostView from "./PostView";

export default async function PostPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ missing?: string }> }) {
  const { id } = await params;
  const me = await requireMember(`/community/post/${id}`);
  const post = await loadPost(me, id);
  if (!post) {
    return (
      <div className="min-h-screen bg-slate-950">
        <PageHeader title="Post" back="/community" />
        <main className="mx-auto max-w-2xl p-4">
          <section className="rounded-2xl bg-slate-900 p-4">
            <h2 className="text-lg font-extrabold text-white">This post is gone</h2>
            <p className="mt-1 text-slate-300">It was deleted, or the link is missing a piece.</p>
            <Link href="/community" className="mt-3 inline-flex min-h-11 items-center font-bold text-yellow-400 hover:text-yellow-300">
              See all posts
            </Link>
          </section>
        </main>
      </div>
    );
  }
  const missing = Number((await searchParams).missing) || 0;
  return <PostView post={post} missing={Math.min(Math.max(missing, 0), 99)} />;
}
