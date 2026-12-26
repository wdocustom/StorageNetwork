// What the installer community pages pass around.

export interface Topic {
  id: string;
  name: string;
  slug: string;
  description: string | null;
}

export interface Author {
  name: string;
  photo: string | null;
}

export interface Photo {
  id: string;
  url: string;
}

export interface PostSummary {
  id: string;
  title: string;
  preview: string;
  author: Author;
  topic: { name: string; slug: string };
  pinned: boolean;
  postedAt: string;
  replies: number;
  lastReplyAt: string | null;
  photo: string | null;
  mine: boolean;
}

export interface Reply {
  id: string;
  /** The reply this answers; one level deep */
  parentId: string | null;
  content: string;
  author: Author;
  postedAt: string;
  photos: Photo[];
  helpful: number;
  iFoundHelpful: boolean;
  /** Mine, or I look after the community, and nobody has answered it */
  canDelete: boolean;
}

export interface PostDetail {
  id: string;
  title: string;
  content: string;
  topic: { name: string; slug: string };
  author: Author;
  pinned: boolean;
  postedAt: string;
  photos: Photo[];
  helpful: number;
  iFoundHelpful: boolean;
  canEdit: boolean;
  canDelete: boolean;
  replies: Reply[];
}

export const MAX_TITLE = 200;
export const MAX_TEXT = 10_000;
export const POST_PHOTOS = 8;
export const REPLY_PHOTOS = 4;

/** Pinned first, then whichever had something new last: a post or a reply. */
export function byActivity(a: PostSummary, b: PostSummary): number {
  return Number(b.pinned) - Number(a.pinned) || (b.lastReplyAt ?? b.postedAt).localeCompare(a.lastReplyAt ?? a.postedAt);
}

/** Replies in reading order: each one, then the answers to it. */
export function threaded<T extends { id: string; parentId: string | null }>(replies: T[]): T[] {
  const parent = new Map(replies.map((r) => [r.id, r.parentId]));
  const root = (r: T): string | null => {
    let at = r.parentId;
    if (!at || !parent.has(at)) return null;
    while (parent.get(at) && parent.has(parent.get(at)!)) at = parent.get(at)!;
    return at;
  };
  const flat = replies.map((r) => ({ ...r, parentId: root(r) }));
  return flat.filter((r) => !r.parentId).flatMap((r) => [r, ...flat.filter((c) => c.parentId === r.id)]);
}

/** Text split at web addresses, so they can be tapped. */
export function linkParts(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = [];
  let at = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, "");
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push({ text: url, href: url });
    at = m.index + url.length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}
