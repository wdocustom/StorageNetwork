import "server-only";

// Emails installers when someone replies to them in the community. Runs after
// the reply is saved and never throws: the reply is up either way.

import { sendCommunityReplyEmail, type CommunityReplyEmail } from "@/lib/emails/communityReplyTemplate";
import { signCommunityToken } from "@/lib/server/request-link";
import { getServiceClient } from "@/lib/supabase-server";
import { getAppUrl } from "@/lib/url-helper";

/** Several replies in a row from one person send one email. */
const QUIET_MINUTES = 10;

export const communityUnsubscribeUrl = (profileId: string) => `${getAppUrl()}/api/unsubscribe-community?token=${signCommunityToken(profileId)}`;

/**
 * Who hears about a reply, and why. A reply to the post goes to its author.
 * An answer also goes to whoever wrote that reply and anyone else who
 * answered it. Nobody hears about their own.
 */
export function whoToTell(o: { from: string; postAuthor: string; parentAuthor: string | null; answerers: string[] }): Map<string, CommunityReplyEmail["about"]> {
  const people = new Map<string, CommunityReplyEmail["about"]>();
  for (const id of o.answerers) people.set(id, "thread");
  people.set(o.postAuthor, "post");
  if (o.parentAuthor) people.set(o.parentAuthor, "reply");
  people.delete(o.from);
  return people;
}

export async function emailAboutReply(o: { replyId: string; hasPhotos: boolean }): Promise<void> {
  try {
    const db = getServiceClient();
    const { data: reply, error } = await db.from("comments").select("id, post_id, parent_id, author_id, content, created_at").eq("id", o.replyId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!reply) return;

    const since = new Date(Date.parse(reply.created_at) - QUIET_MINUTES * 60_000).toISOString();
    const recent = db.from("comments").select("id").eq("post_id", reply.post_id).eq("author_id", reply.author_id).neq("id", reply.id).gte("created_at", since).lte("created_at", reply.created_at);
    const [post, parent, answers, earlier] = await Promise.all([
      db.from("posts").select("title, author_id").eq("id", reply.post_id).maybeSingle(),
      reply.parent_id ? db.from("comments").select("author_id").eq("id", reply.parent_id).maybeSingle() : { data: null },
      reply.parent_id ? db.from("comments").select("author_id").eq("parent_id", reply.parent_id) : { data: [] },
      (reply.parent_id ? recent.eq("parent_id", reply.parent_id) : recent.is("parent_id", null)).limit(1),
    ]);
    if (!post.data || earlier.data?.length) return;

    const people = whoToTell({
      from: reply.author_id,
      postAuthor: post.data.author_id,
      parentAuthor: parent.data?.author_id ?? null,
      answerers: (answers.data ?? []).map((a) => a.author_id),
    });
    if (people.size === 0) return;
    const { data: profiles, error: profilesError } = await db
      .from("profiles")
      .select("id, email, first_name, business_name, community_emails, active, is_suspended")
      .in("id", [reply.author_id, ...people.keys()]);
    if (profilesError) throw new Error(profilesError.message);
    const author = profiles?.find((p) => p.id === reply.author_id);

    for (const p of profiles ?? []) {
      const about = people.get(p.id);
      if (!about || !p.email || p.community_emails === false || p.active === false || p.is_suspended) continue;
      const sent = await sendCommunityReplyEmail(p.email, {
        name: p.first_name,
        from: author?.business_name?.trim() || author?.first_name?.trim() || "An installer",
        about,
        postTitle: post.data.title,
        postId: reply.post_id,
        replyId: reply.id,
        reply: reply.content ?? "",
        hasPhotos: o.hasPhotos,
        unsubscribeUrl: communityUnsubscribeUrl(p.id),
      });
      if (!sent.success) console.error("[Community] reply email:", sent.error);
    }
  } catch (err) {
    console.error("[Community] emailAboutReply:", err);
  }
}
