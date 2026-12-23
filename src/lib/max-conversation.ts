// The conversation Storage Network has with a MAX lead, shown to the business.
//
// Grokbot sends every message, both sides (POST /api/max-leads/conversation).
// The business always sees what we said and their public replies. Their side
// of private messages stays private until they agree to be handed off to the
// business: until then the card shows that they replied, not what they said.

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

/** What the business sees, oldest first */
export function visibleThread(messages: ConversationMessage[], handedOff: boolean): ThreadMessage[] {
  return [...messages]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((m) => ({ at: m.at, fromUs: m.fromUs, channel: m.channel, text: m.fromUs || m.channel === "comment" || handedOff ? m.text : null }));
}
