"use server";

// Writes for the installer community. Who's asking comes from the session;
// lib/server/community has the reads.

import { randomUUID } from "crypto";
import { after } from "next/server";
import { MAX_TEXT, MAX_TITLE, POST_PHOTOS, REPLY_PHOTOS } from "@/lib/community";
import { getMember, type Member } from "@/lib/server/community";
import { emailAboutReply } from "@/lib/server/community-emails";
import { getServiceClient } from "@/lib/supabase-server";

const BUCKET = "community-images";
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const SIGNED_OUT = fail("You've been signed out. Sign in again to keep going.");

const clean = (text: unknown) => (typeof text === "string" ? text.replace(/\r\n?/g, "\n").trim() : "");

function badText(title: string, content: string): string | null {
  if (!title) return "Add a title.";
  if (title.length > MAX_TITLE) return `Keep the title under ${MAX_TITLE} characters.`;
  if (!content) return "Add some details.";
  if (content.length > MAX_TEXT) return "That's too long to post. Trim it down and try again.";
  return null;
}

// ── Posts ───────────────────────────────────────────────────────────────

export async function createPost(input: { topicId: string; title: string; content: string }): Promise<Result<{ id: string }>> {
  const me = await getMember();
  if (!me) return SIGNED_OUT;
  const [title, content] = [clean(input.title), clean(input.content)];
  const problem = badText(title, content);
  if (problem) return fail(problem);
  const { data, error } = await getServiceClient().from("posts").insert({ community_id: input.topicId, author_id: me.id, title, content, tags: [] }).select("id").single();
  if (error || !data) {
    console.error("[Community] createPost:", error?.message);
    return fail("Your post didn't go up. Try again.");
  }
  return { ok: true, id: data.id };
}

async function ownPost(me: Member, postId: string, admins = false): Promise<boolean> {
  const { data } = await getServiceClient().from("posts").select("author_id").eq("id", postId).maybeSingle();
  return !!data && (data.author_id === me.id || (admins && me.admin));
}

export async function editPost(input: { postId: string; title: string; content: string; removePhotos: string[] }): Promise<Result> {
  const me = await getMember();
  if (!me) return SIGNED_OUT;
  const [title, content] = [clean(input.title), clean(input.content)];
  const problem = badText(title, content);
  if (problem) return fail(problem);
  if (!(await ownPost(me, input.postId))) return fail("You can only change your own posts.");
  const db = getServiceClient();
  const { error } = await db.from("posts").update({ title, content }).eq("id", input.postId);
  if (error) {
    console.error("[Community] editPost:", error.message);
    return fail("Your changes didn't save. Try again.");
  }
  if (input.removePhotos.length > 0) {
    const { data: gone } = await db.from("post_images").delete().eq("post_id", input.postId).in("id", input.removePhotos).select("storage_path");
    await removeFiles(gone);
  }
  return { ok: true };
}

export async function deletePost(postId: string): Promise<Result> {
  const me = await getMember();
  if (!me) return SIGNED_OUT;
  if (!(await ownPost(me, postId, true))) return fail("You can only delete your own posts.");
  const db = getServiceClient();
  const { data: comments } = await db.from("comments").select("id").eq("post_id", postId);
  const ids = (comments ?? []).map((c) => c.id);
  const [photos, replyPhotos] = await Promise.all([
    db.from("post_images").select("storage_path").eq("post_id", postId),
    ids.length ? db.from("comment_images").select("storage_path").in("comment_id", ids) : { data: [] },
  ]);
  // Its replies, helpful marks and photo rows go with it
  const { error } = await db.from("posts").delete().eq("id", postId);
  if (error) {
    console.error("[Community] deletePost:", error.message);
    return fail("The post wasn't deleted. Try again.");
  }
  await removeFiles([...(photos.data ?? []), ...(replyPhotos.data ?? [])]);
  return { ok: true };
}

// ── Replies ─────────────────────────────────────────────────────────────

export async function addReply(input: { postId: string; parentId: string | null; content: string; hasPhotos: boolean }): Promise<Result<{ id: string }>> {
  const me = await getMember();
  if (!me) return SIGNED_OUT;
  const content = clean(input.content);
  if (!content && !input.hasPhotos) return fail("Write something first.");
  if (content.length > MAX_TEXT) return fail("That's too long to post. Trim it down and try again.");
  const db = getServiceClient();
  if (input.parentId) {
    const { data: parent } = await db.from("comments").select("post_id").eq("id", input.parentId).maybeSingle();
    if (parent?.post_id !== input.postId) return fail("That reply was deleted. Refresh the page.");
  }
  const { data, error } = await db
    .from("comments")
    .insert({ post_id: input.postId, author_id: me.id, content, parent_id: input.parentId, depth: input.parentId ? 1 : 0 })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[Community] addReply:", error?.message);
    return fail("Your reply didn't go up. Try again.");
  }
  after(() => emailAboutReply({ replyId: data.id, hasPhotos: input.hasPhotos === true }));
  return { ok: true, id: data.id };
}

export async function deleteReply(replyId: string): Promise<Result> {
  const me = await getMember();
  if (!me) return SIGNED_OUT;
  const db = getServiceClient();
  const [{ data: reply }, { count }, { data: photos }] = await Promise.all([
    db.from("comments").select("author_id").eq("id", replyId).maybeSingle(),
    db.from("comments").select("id", { count: "exact", head: true }).eq("parent_id", replyId),
    db.from("comment_images").select("storage_path").eq("comment_id", replyId),
  ]);
  if (!reply || (reply.author_id !== me.id && !me.admin)) return fail("You can only delete your own replies.");
  // Deleting it would take other people's answers with it
  if (count) return fail("Someone answered this reply, so it can't be deleted.");
  const { error } = await db.from("comments").delete().eq("id", replyId);
  if (error) {
    console.error("[Community] deleteReply:", error.message);
    return fail("The reply wasn't deleted. Try again.");
  }
  await removeFiles(photos);
  return { ok: true };
}

// ── Helpful ─────────────────────────────────────────────────────────────

/** Marks a post or reply helpful, or takes the mark back. */
export async function setHelpful(target: { postId: string } | { replyId: string }, on: boolean): Promise<Result<{ helpful: number }>> {
  const me = await getMember();
  if (!me) return SIGNED_OUT;
  const db = getServiceClient();
  const [column, id, table] = "postId" in target ? (["post_id", target.postId, "posts"] as const) : (["comment_id", target.replyId, "comments"] as const);
  const cleared = await db.from("votes").delete().eq("user_id", me.id).eq(column, id);
  const { error } = on && !cleared.error ? await db.from("votes").insert({ user_id: me.id, [column]: id, vote_value: 1 }) : cleared;
  // Someone tapping twice fast already has their mark in
  if (error && error.code !== "23505") {
    console.error("[Community] setHelpful:", error.message);
    return fail("That didn't save. Try again.");
  }
  const { count } = await db.from("votes").select("id", { count: "exact", head: true }).eq(column, id).eq("vote_value", 1);
  await db.from(table).update({ upvotes: count ?? 0 }).eq("id", id);
  return { ok: true, helpful: count ?? 0 };
}

// ── Photos ──────────────────────────────────────────────────────────────

/** Storage paths come from our own rows, never the browser. */
async function removeFiles(rows: { storage_path: string | null }[] | null) {
  const paths = (rows ?? []).map((r) => r.storage_path).filter((p): p is string => !!p);
  if (paths.length === 0) return;
  const { error } = await getServiceClient().storage.from(BUCKET).remove(paths);
  if (error) console.error("[Community] removeFiles:", error.message);
}

export async function addPhoto(target: { postId: string } | { replyId: string }, form: FormData): Promise<Result> {
  const me = await getMember();
  if (!me) return SIGNED_OUT;
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return fail("No photo arrived.");
  const ext = TYPES[file.type];
  if (!ext) return fail("That photo can't be used. Try a JPEG or PNG.");
  if (file.size > 10 * 1024 * 1024) return fail("Photos have to be under 10MB.");

  const db = getServiceClient();
  const post = "postId" in target;
  const id = post ? target.postId : target.replyId;
  const { data: owner } = await db.from(post ? "posts" : "comments").select("author_id").eq("id", id).maybeSingle();
  if (owner?.author_id !== me.id) return fail("You can only add photos to your own posts.");

  const table = post ? "post_images" : "comment_images";
  const column = post ? "post_id" : "comment_id";
  const { count } = await db.from(table).select("id", { count: "exact", head: true }).eq(column, id);
  if ((count ?? 0) >= (post ? POST_PHOTOS : REPLY_PHOTOS)) return fail("That's as many photos as fit.");

  const path = `${post ? "" : "comments/"}${id}/${randomUUID()}.${ext}`;
  const { error } = await db.storage.from(BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type });
  if (error) {
    console.error("[Community] addPhoto:", error.message);
    return fail("The photo didn't upload.");
  }
  const { error: rowError } = await db
    .from(table)
    .insert({ [column]: id, image_url: db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl, storage_path: path, sort_order: count ?? 0 });
  if (rowError) {
    console.error("[Community] addPhoto row:", rowError.message);
    await removeFiles([{ storage_path: path }]);
    return fail("The photo didn't upload.");
  }
  return { ok: true };
}

/** Attaches photos sent from a phone with the code on a computer screen. */
export async function addPhonePhotos(postId: string, token: string, urls: string[]): Promise<Result> {
  const me = await getMember();
  if (!me) return SIGNED_OUT;
  if (!(await ownPost(me, postId))) return fail("You can only add photos to your own posts.");
  const db = getServiceClient();
  // The photos have to come from a code this member opened
  const { data: session } = await db.from("qr_upload_sessions").select("token").eq("token", token).eq("user_id", me.id).maybeSingle();
  if (!session) return fail("The photos from your phone didn't come through.");
  const [{ data: photos }, { count }] = await Promise.all([
    db.from("qr_upload_images").select("url, storage_path").eq("session_token", token).in("url", urls).order("created_at"),
    db.from("post_images").select("id", { count: "exact", head: true }).eq("post_id", postId),
  ]);
  const rows = (photos ?? []).slice(0, Math.max(0, POST_PHOTOS - (count ?? 0))).map((p, i) => ({ post_id: postId, image_url: p.url, storage_path: p.storage_path, sort_order: (count ?? 0) + i }));
  if (rows.length === 0) return fail("The photos from your phone didn't come through.");
  const { error } = await db.from("post_images").insert(rows);
  if (error) {
    console.error("[Community] addPhonePhotos:", error.message);
    return fail("The photos from your phone didn't come through.");
  }
  return { ok: true };
}
