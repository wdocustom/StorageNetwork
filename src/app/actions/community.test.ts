import { beforeEach, describe, expect, it, vi } from "vitest";

// Who's asking comes from the session: nobody writes signed out, and nobody
// changes someone else's post.

let member: { id: string; admin: boolean } | null = null;
const writes: string[] = [];
const rows: Record<string, unknown> = {};

vi.mock("@/lib/server/community", () => ({ getMember: async () => member }));
const emailed: unknown[] = [];
vi.mock("next/server", () => ({ after: (run: () => unknown) => run() }));
vi.mock("@/lib/server/community-emails", () => ({ emailAboutReply: async (r: unknown) => emailed.push(r) }));
vi.mock("@/lib/supabase-server", () => {
  const from = (table: string) => {
    let wrote = false;
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "order"]) q[m] = () => q;
    for (const m of ["insert", "update", "delete"]) q[m] = () => ((wrote = true), writes.push(`${m} ${table}`), q);
    const result = () => ({ data: wrote ? { id: "new" } : (rows[table] ?? null), error: null, count: (rows[`${table}:count`] as number) ?? 0 });
    q.single = q.maybeSingle = async () => result();
    q.then = (ok: (r: unknown) => unknown) => Promise.resolve({ ...result(), data: [] }).then(ok);
    return q;
  };
  return { getServiceClient: () => ({ from, storage: { from: () => ({ remove: async () => ({ error: null }) }) } }) };
});

import { addPhonePhotos, addPhoto, addReply, createPost, deletePost, deleteReply, editPost, setHelpful } from "./community";

const photo = (type: string) => {
  const f = new FormData();
  f.append("photo", new File(["x"], "a", { type }));
  return f;
};
const edit = { postId: "p", title: "T", content: "C", removePhotos: [] };

beforeEach(() => {
  member = { id: "me", admin: false };
  writes.length = 0;
  emailed.length = 0;
  for (const k of Object.keys(rows)) delete rows[k];
});

describe("community actions", () => {
  it("writes nothing for someone signed out", async () => {
    member = null;
    const all = await Promise.all([
      createPost({ topicId: "t", title: "T", content: "C" }),
      editPost(edit),
      deletePost("p"),
      addReply({ postId: "p", parentId: null, content: "x", hasPhotos: false }),
      deleteReply("r"),
      setHelpful({ postId: "p" }, true),
      addPhoto({ postId: "p" }, photo("image/jpeg")),
      addPhonePhotos("p", "t", ["u"]),
    ]);
    expect(all.every((r) => !r.ok)).toBe(true);
    expect(writes).toEqual([]);
    expect(emailed).toEqual([]);
  });

  it("leaves other people's posts and replies alone", async () => {
    rows.posts = { author_id: "them" };
    rows.comments = { author_id: "them" };
    const all = await Promise.all([editPost(edit), deletePost("p"), deleteReply("r"), addPhoto({ postId: "p" }, photo("image/jpeg")), addPhoto({ replyId: "r" }, photo("image/jpeg")), addPhonePhotos("p", "t", ["u"])]);
    expect(all.every((r) => !r.ok)).toBe(true);
    expect(writes).toEqual([]);
  });

  it("lets an admin take a post down but not rewrite it", async () => {
    member = { id: "me", admin: true };
    rows.posts = { author_id: "them" };
    expect((await editPost(edit)).ok).toBe(false);
    expect((await deletePost("p")).ok).toBe(true);
    expect(writes).toEqual(["delete posts"]);
  });

  it("keeps a reply that others have answered", async () => {
    rows.comments = { author_id: "me" };
    rows["comments:count"] = 1;
    expect(await deleteReply("r")).toMatchObject({ ok: false });
    expect(writes).toEqual([]);
  });

  it("asks for a title and details, and only takes photos", async () => {
    expect(await createPost({ topicId: "t", title: " ", content: "C" })).toEqual({ ok: false, error: "Add a title." });
    expect(await createPost({ topicId: "t", title: "T", content: "\n" })).toEqual({ ok: false, error: "Add some details." });
    rows.posts = { author_id: "me" };
    expect((await addPhoto({ postId: "p" }, photo("image/svg+xml"))).ok).toBe(false);
    expect(writes).toEqual([]);
  });

  it("sends the email once the reply is saved", async () => {
    expect(await addReply({ postId: "p", parentId: null, content: "x", hasPhotos: false })).toEqual({ ok: true, id: "new" });
    expect(emailed).toEqual([{ replyId: "new", hasPhotos: false }]);
  });
});
