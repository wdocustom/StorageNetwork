import "server-only";

// Reads for the installer community. Pages and actions get the member from
// getMember(), never from the browser.

import { redirect } from "next/navigation";
import { ACCOUNT_ROLE_COLUMNS, homeFor } from "@/lib/account-home";
import { getAuthenticatedUser } from "@/lib/auth";
import { byActivity, threaded, type Author, type Photo, type PostDetail, type PostSummary, type Reply, type Topic } from "@/lib/community";
import { getServiceClient } from "@/lib/supabase-server";

export interface Member {
  id: string;
  /** Looks after the community: can take down any post */
  admin: boolean;
}

/** The signed-in installer, or null for visitors and other kinds of account. */
export async function getMember(): Promise<Member | null> {
  const user = await getAuthenticatedUser().catch(() => null);
  if (!user) return null;
  const { data } = await getServiceClient().from("profiles").select(`id, is_admin, ${ACCOUNT_ROLE_COLUMNS}`).eq("id", user.id).maybeSingle();
  if (!data || (!data.is_admin && homeFor(data) !== "/dashboard")) return null;
  return { id: data.id, admin: data.is_admin === true };
}

/** For pages: sends visitors to sign in, and other kinds of account to their own home. */
export async function requireMember(path: string): Promise<Member> {
  const me = await getMember();
  if (me) return me;
  const user = await getAuthenticatedUser().catch(() => null);
  if (!user) redirect(`/login?redirect=${encodeURIComponent(path)}`);
  const { data } = await getServiceClient().from("profiles").select(ACCOUNT_ROLE_COLUMNS).eq("id", user.id).maybeSingle();
  redirect(homeFor(data));
}

export async function loadTopics(): Promise<Topic[]> {
  const { data, error } = await getServiceClient().from("communities").select("id, name, slug, description").order("name");
  if (error) throw new Error(error.message);
  return data ?? [];
}

async function loadAuthors(ids: string[]): Promise<(id: string) => Author> {
  const unique = [...new Set(ids)];
  const { data } = unique.length ? await getServiceClient().from("profiles").select("id, first_name, business_name, avatar_url").in("id", unique) : { data: [] };
  const byId = new Map((data ?? []).map((p) => [p.id, { name: p.business_name?.trim() || p.first_name?.trim() || "Installer", photo: p.avatar_url as string | null }]));
  return (id) => byId.get(id) ?? { name: "Installer", photo: null };
}

/** Words shown under a title: no line breaks or leftover formatting marks. */
const preview = (text: string) => text.replace(/[#*_~`]/g, "").replace(/\s+/g, " ").trim().slice(0, 180);

export async function loadPosts(member: Member, topics: Topic[]): Promise<PostSummary[]> {
  const db = getServiceClient();
  const { data: posts, error } = await db
    .from("posts")
    .select("id, community_id, author_id, title, content, is_pinned, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  const ids = (posts ?? []).map((p) => p.id);
  if (ids.length === 0) return [];
  const [replies, photos, author] = await Promise.all([
    db.from("comments").select("post_id, created_at").in("post_id", ids).order("created_at", { ascending: false }).limit(1000),
    db.from("post_images").select("post_id, image_url").in("post_id", ids).order("sort_order"),
    loadAuthors(posts!.map((p) => p.author_id)),
  ]);
  return posts!
    .map((p): PostSummary => {
      const its = (replies.data ?? []).filter((r) => r.post_id === p.id);
      const topic = topics.find((t) => t.id === p.community_id);
      return {
        id: p.id,
        title: p.title,
        preview: preview(p.content),
        author: author(p.author_id),
        topic: { name: topic?.name ?? "General", slug: topic?.slug ?? "" },
        pinned: p.is_pinned === true,
        postedAt: p.created_at,
        replies: its.length,
        lastReplyAt: its[0]?.created_at ?? null,
        photo: (photos.data ?? []).find((i) => i.post_id === p.id)?.image_url ?? null,
        mine: p.author_id === member.id,
      };
    })
    .sort(byActivity);
}

export async function loadPost(member: Member, postId: string): Promise<PostDetail | null> {
  const db = getServiceClient();
  const { data: p, error } = await db.from("posts").select("id, community_id, author_id, title, content, is_pinned, created_at, upvotes").eq("id", postId).maybeSingle();
  // 22P02: the address isn't a post id at all
  if (error && error.code !== "22P02") throw new Error(error.message);
  if (!p) return null;

  const [topic, comments, photos, myPostVote] = await Promise.all([
    db.from("communities").select("name, slug").eq("id", p.community_id).maybeSingle(),
    db.from("comments").select("id, parent_id, author_id, content, created_at, upvotes").eq("post_id", p.id).order("created_at"),
    db.from("post_images").select("id, image_url").eq("post_id", p.id).order("sort_order"),
    db.from("votes").select("id").eq("user_id", member.id).eq("post_id", p.id).eq("vote_value", 1).maybeSingle(),
  ]);
  if (comments.error) throw new Error(comments.error.message);
  const rows = comments.data ?? [];
  const ids = rows.map((c) => c.id);
  const [author, replyPhotos, votes] = await Promise.all([
    loadAuthors([p.author_id, ...rows.map((c) => c.author_id)]),
    ids.length ? db.from("comment_images").select("id, comment_id, image_url").in("comment_id", ids).order("sort_order") : { data: [] },
    ids.length ? db.from("votes").select("comment_id").eq("user_id", member.id).eq("vote_value", 1).in("comment_id", ids) : { data: [] },
  ]);
  const asPhoto = (i: { id: string; image_url: string }): Photo => ({ id: i.id, url: i.image_url });

  return {
    id: p.id,
    title: p.title,
    content: p.content,
    topic: { name: topic.data?.name ?? "General", slug: topic.data?.slug ?? "" },
    author: author(p.author_id),
    pinned: p.is_pinned === true,
    postedAt: p.created_at,
    photos: (photos.data ?? []).map(asPhoto),
    helpful: p.upvotes ?? 0,
    iFoundHelpful: !!myPostVote.data,
    canEdit: p.author_id === member.id,
    canDelete: p.author_id === member.id || member.admin,
    replies: threaded(
      rows.map((c): Reply => ({
        id: c.id,
        parentId: c.parent_id,
        content: c.content,
        author: author(c.author_id),
        postedAt: c.created_at,
        photos: (replyPhotos.data ?? []).filter((i) => i.comment_id === c.id).map(asPhoto),
        helpful: c.upvotes ?? 0,
        iFoundHelpful: (votes.data ?? []).some((v) => v.comment_id === c.id),
        canDelete: (c.author_id === member.id || member.admin) && !rows.some((r) => r.parent_id === c.id),
      })),
    ),
  };
}
