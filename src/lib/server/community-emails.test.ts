import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sent: { to: string; html: string; text?: string; subject: string; headers?: Record<string, string> }[] = [];
vi.mock("@/lib/emails/core", () => ({ sendTransactionalEmail: async (m: (typeof sent)[number]) => (sent.push(m), { success: true }) }));

type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
vi.mock("@/lib/supabase-server", () => {
  const from = (table: string) => {
    let rows = tables[table] ?? [];
    let change: Row | null = null;
    const keep = (f: (r: Row) => boolean) => ((rows = rows.filter(f)), q);
    const q: Record<string, unknown> = {
      select: () => q,
      limit: () => q,
      update: (c: Row) => ((change = c), q),
      eq: (k: string, v: unknown) => keep((r) => r[k] === v),
      is: (k: string, v: unknown) => keep((r) => r[k] === v),
      neq: (k: string, v: unknown) => keep((r) => r[k] !== v),
      in: (k: string, v: unknown[]) => keep((r) => v.includes(r[k])),
      gte: (k: string, v: string) => keep((r) => (r[k] as string) >= v),
      lte: (k: string, v: string) => keep((r) => (r[k] as string) <= v),
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (ok: (r: unknown) => unknown) => {
        if (change) rows.forEach((r) => Object.assign(r, change));
        return Promise.resolve({ data: rows, error: null }).then(ok);
      },
    };
    return q;
  };
  return { getServiceClient: () => ({ from }) };
});

process.env.REQUEST_LINK_SECRET = "test";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/unsubscribe-community/route";
import { buildCommunityReplyEmail } from "@/lib/emails/communityReplyTemplate";
import { communityUnsubscribeUrl, emailAboutReply, whoToTell } from "./community-emails";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [ann, bo, cy] = [id(1), id(2), id(3)];
const at = (min: number) => new Date(Date.UTC(2026, 0, 1, 12, min)).toISOString();
const reply = (r: Row) => ({ post_id: "p", parent_id: null, content: "Use 3 inch casters.", ...r });

beforeEach(() => {
  sent.length = 0;
  tables = {
    posts: [{ id: "p", title: "Best casters?", author_id: ann }],
    comments: [reply({ id: "r1", author_id: bo, created_at: at(0) })],
    profiles: [ann, bo, cy].map((p, i) => ({ id: p, email: `${"abc"[i]}@mail.co`, first_name: ["Ann", "Bo", "Cy"][i], business_name: `Shop ${i + 1}`, community_emails: true, active: true, is_suspended: false })),
  };
});

describe("community reply emails", () => {
  it("emails the post's author", async () => {
    await emailAboutReply({ replyId: "r1", hasPhotos: false });
    expect(sent.map((m) => [m.to, m.subject])).toEqual([["a@mail.co", "Shop 2 replied to your post"]]);
    expect(sent[0].html).toContain("/community/post/p#reply-r1");
    expect(sent[0].headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });

  it("tells everyone in a conversation once, but not the person writing", () => {
    expect([...whoToTell({ from: ann, postAuthor: ann, parentAuthor: bo, answerers: [ann, cy, cy] })]).toEqual([[cy, "thread"], [bo, "reply"]]);
    expect(whoToTell({ from: ann, postAuthor: ann, parentAuthor: null, answerers: [] }).size).toBe(0);
  });

  it("skips people who turned it off, closed their account or are suspended", async () => {
    for (const off of [{ community_emails: false }, { active: false }, { is_suspended: true }]) {
      const was = { ...tables.profiles[0] };
      Object.assign(tables.profiles[0], off);
      await emailAboutReply({ replyId: "r1", hasPhotos: false });
      tables.profiles[0] = was;
    }
    expect(sent).toEqual([]);
  });

  it("sends one email for several replies in a row", async () => {
    tables.comments.push(reply({ id: "r2", author_id: bo, created_at: at(4) }), reply({ id: "r3", author_id: bo, created_at: at(30) }));
    await emailAboutReply({ replyId: "r2", hasPhotos: false });
    expect(sent).toHaveLength(0);
    await emailAboutReply({ replyId: "r3", hasPhotos: false });
    expect(sent).toHaveLength(1);
  });

  it("turns off only with the button, and only with a real link", async () => {
    const url = communityUnsubscribeUrl(ann);
    expect((await GET(new NextRequest(url))).status).toBe(200);
    expect(tables.profiles[0].community_emails).toBe(true);
    expect((await POST(new NextRequest(url.replace(ann, bo), { method: "POST" }))).status).toBe(400);
    expect(tables.profiles[1].community_emails).toBe(true);
    expect((await POST(new NextRequest(url, { method: "POST" }))).status).toBe(200);
    expect(tables.profiles[0].community_emails).toBe(false);
  });

  it("escapes what people write, shortens long replies, and stays small", () => {
    const e = buildCommunityReplyEmail({ name: "Ann", from: "<b>Shop</b>", about: "reply", postTitle: 'A "title" <script>', postId: "p", replyId: "r", reply: `<img src=x>\n${"word ".repeat(400)}`, hasPhotos: true, unsubscribeUrl: "https://x.test/u" });
    expect(e.html).not.toMatch(/<script>|<img src=x>|<b>Shop/);
    expect(e.html).toContain("…");
    expect(e.html).toContain("They sent photos too.");
    expect(e.text).toContain("https://x.test/u");
    expect(e.html.length).toBeLessThan(20_000);
    const photoOnly = buildCommunityReplyEmail({ name: null, from: "Shop", about: "post", postTitle: "T", postId: "p", replyId: "r", reply: "", hasPhotos: true, unsubscribeUrl: "u" });
    expect(photoOnly.text).toContain("They sent photos on");
  });
});
