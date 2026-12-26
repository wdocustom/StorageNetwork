// The conversation Storage Network has with a MAX lead, shown to the business.
//
// Grokbot sends every message, both sides (POST /api/max-leads/conversation).
// The business always sees what we said and their public replies. What they
// answer in private messages depends on who they are:
//   a business (mover, realtor, property manager…): the business sees it all
//     as soon as they reply. Our first message to them says so.
//   someone moving house: private until they agree to be handed off. Until
//     then the card shows that they replied, not what they said.

export interface ConversationMessage {
  at: string;
  fromUs: boolean;
  channel: "comment" | "dm";
  text: string;
}

export interface ThreadMessage {
  at: string;
  fromUs: boolean;
  channel: "comment" | "dm";
  /** null: a private reply from them, shown once they agree to be handed off */
  text: string | null;
}

/** Movers, realtors and other businesses we reach out to, not people moving house */
export function isBusinessLead(l: { kind: string; approach?: string | null; group?: string | null }): boolean {
  return l.kind === "listing_agent" || (l.kind === "audience" && (l.approach === "partner" || l.group === "partner"));
}

/** Was it a private message? The finder's link to it says: an inbox, not a post */
export const isDirectLink = (url: string | null | undefined): boolean => !!url && /\/direct(\/|$|\?)|\/messages?\/|\/\/m\.me\/|messenger\.com/i.test(url);

/** One message from Grokbot, cleaned up; null if it can't be used */
export function readMessage(raw: unknown, now = Date.now()): ConversationMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const text = typeof r.text === "string" ? r.text.replace(/\r/g, "").trim().slice(0, 2000) : "";
  if (!text) return null;
  const from = r.from === "us" || r.from === "them" ? r.from : null;
  if (!from) return null;
  const channel = r.channel === "comment" ? "comment" : "dm";
  const t = typeof r.at === "string" ? Date.parse(r.at) : NaN;
  // A missing or future time becomes now
  const at = new Date(Number.isNaN(t) || t > now + 5 * 60_000 ? now : t).toISOString();
  return { at, fromUs: from === "us", channel, text };
}

/** Same message sent twice (retries) counts once */
export function fingerprint(m: ConversationMessage): string {
  const s = `${m.fromUs ? "u" : "t"}|${m.channel}|${m.at.slice(0, 16)}|${m.text}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${(h >>> 0).toString(36)}-${s.length}`;
}

/** What the business sees, oldest first. showAll: their private replies too */
export function visibleThread(messages: ConversationMessage[], showAll: boolean): ThreadMessage[] {
  // Our first message used to be saved as a comment even when it was a private
  // message, so it's there twice: keep the one the finder sent.
  const sent = new Set(messages.filter((m) => m.fromUs && m.channel === "dm").map((m) => m.text));
  return messages
    .filter((m) => !(m.fromUs && m.channel === "comment" && sent.has(m.text)))
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((m) => ({ at: m.at, fromUs: m.fromUs, channel: m.channel, text: m.fromUs || m.channel === "comment" || showAll ? m.text : null }));
}
