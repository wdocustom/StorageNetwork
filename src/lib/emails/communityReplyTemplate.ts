import { CONTACT_EMAIL } from "@/lib/plan-library";
import { getAppUrl } from "@/lib/url-helper";
import { escapeHtml } from "@/utils/escapeHtml";
import { sendTransactionalEmail, type SendEmailResult } from "./core";
import { ctaButton, marketingShell, marketingTextFooter, paragraph, unsubscribeHeaders } from "./marketingLayout";

// A notification, not marketing: someone replied to this installer in the
// community. It has its own off switch (profiles.community_emails).

export interface CommunityReplyEmail {
  /** First name of the person it's going to */
  name: string | null;
  /** Business name of the person who replied */
  from: string;
  /** Did they reply to this person's post, answer their reply, or write in a conversation they're in? */
  about: "post" | "reply" | "thread";
  postTitle: string;
  postId: string;
  replyId: string;
  reply: string;
  hasPhotos: boolean;
  unsubscribeUrl: string;
}

const LONGEST = 500;

/** Cut at a word, so a long reply is finished on the site. */
export function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = Array.from(text.slice(0, max)).join("");
  return `${cut.replace(/\s+\S*$/, "") || cut}…`;
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

export function buildCommunityReplyEmail(d: CommunityReplyEmail): { subject: string; html: string; text: string } {
  const from = shorten(oneLine(d.from), 40);
  const did = { post: "replied to your post", reply: "answered your reply", thread: "replied in your conversation" }[d.about];
  const title = shorten(oneLine(d.postTitle), 90);
  const hello = `Hi ${d.name?.trim() || "there"},`;
  const words = shorten(d.reply.trim(), LONGEST);
  const intro = words ? `Here's what they said on "${title}":` : `They sent photos on "${title}".`;
  const photos = words && d.hasPhotos ? "They sent photos too." : "";
  const href = `${getAppUrl()}/community/post/${d.postId}#reply-${d.replyId}`;
  const note = "Answer on the post so everyone can see it. Replies to this email go to our support team, not the community.";
  const footer = {
    reason: "You're getting this because someone replied to you in the installer community.",
    stillGet: "You'll still get emails about your jobs and payments.",
    unsubscribe: { url: d.unsubscribeUrl, label: "Turn off community emails" },
  };
  const box = words
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px;"><tr><td bgcolor="#171717" style="background-color:#171717;border-radius:14px;padding:18px;">
<p style="margin:0;color:#ffffff;font-size:16px;line-height:1.6;word-break:break-word;">${escapeHtml(words).replace(/\n/g, "<br>")}</p>
</td></tr></table>`
    : "";
  return {
    subject: `${from} ${did}`,
    html: marketingShell({
      preheader: words ? shorten(oneLine(words), 90) : `Photos on "${shorten(title, 60)}"`,
      headline: `${from} ${did}`,
      bodyHtml: `${paragraph(escapeHtml(hello))}${paragraph(escapeHtml(intro))}${box}${photos ? paragraph(photos) : ""}${ctaButton({ href, label: "Read and reply", image: "/email/installer/cta-read-and-reply.png" })}<p style="margin:20px 0 0;color:#a3a3a3;font-size:14px;line-height:1.6;text-align:center;">${escapeHtml(note)}</p>`,
      ...footer,
    }),
    text: [`${from} ${did}`, hello, intro, words, photos, `Read and reply: ${href}`, note, marketingTextFooter(footer)].filter(Boolean).join("\n\n"),
  };
}

export async function sendCommunityReplyEmail(to: string, d: CommunityReplyEmail): Promise<SendEmailResult> {
  return sendTransactionalEmail({ to, ...buildCommunityReplyEmail(d), replyTo: CONTACT_EMAIL, headers: unsubscribeHeaders(d.unsubscribeUrl) });
}
