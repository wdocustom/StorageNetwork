import { AUDIENCES, type Approach, type Audience, type AudienceGroup } from "@/lib/max-audiences";
import { COMMENT_GUIDE } from "@/lib/max-leads";

// ═══════════════════════════════════════════════════════════════════════════
// The MAX outreach playbook, shared with Grokbot.
//
// The audiences in max-audiences.ts and the comment rules are the defaults.
// Grokbot sends changes (POST /api/max-leads/playbook): a new angle for an
// audience, a new kind of partner, a new rule. Each one is checked here and
// goes live at once unless it breaks a guardrail; then it's saved as
// blocked, with the reason, and never served.
//
// Guardrails (blocked, not just flagged):
//   pay      offering anyone money for sending customers (kickbacks, referral
//            fees, commissions, revenue share, a cut, cash or gift cards).
//            Businesses haven't opted in to paying anyone, so nobody may
//            offer it in their name. When an opt-in exists, it becomes a
//            per-business fact, not playbook wording.
//   link     a link or web address in what's said in public (hook, pitch)
//   ai       mentioning AI in anything said to people
// ═══════════════════════════════════════════════════════════════════════════

export const PAY_RULE =
  "Never offer or hint at paying anyone for sending customers: no kickbacks, referral fees, commissions, revenue share, a cut, cash or gift cards. No business has agreed to that. Sending work both ways is fine.";

/** Default rules on top of the comment rules */
export const DEFAULT_RULES = [PAY_RULE];

export type PlaybookFlag = "pay" | "link" | "ai" | "price" | "long";

export const FLAG_REASON: Record<PlaybookFlag, string> = {
  pay: "Offers payment for referrals (kickback, referral fee, commission, a cut). No business has opted in to that, so it can't be offered.",
  link: "Has a link or web address in something said in public. Links only go in DMs.",
  ai: "Mentions AI.",
  price: "Has a price in something said in public. Prices only go in DMs, when they ask.",
  long: "Too long for a comment. Keep it to two or three short sentences (under 360 characters).",
};

// Paying someone for customers, however it's worded. "Refer" alone is fine:
// sending work both ways is the pitch.
const PAY = [
  /kick\s*-?\s*backs?/i,
  /referral\s+(fee|bonus|reward|payment|commission|credit|program|incentive|kicker)s?/i,
  /finder'?s?\s+fees?/i,
  /\bcommissions?\b/i,
  /\brev(enue)?\s*-?\s*shar(e|es|ing)\b/i,
  /\bprofit\s*-?\s*shar(e|es|ing)\b/i,
  /\b(a|your|their|our)\s+cut\b/i,
  /\bcut\s+of\s+(each|every|the|all|any)\b/i,
  /\d+\s?%\s+(cut|back|of\s+(each|every|the))\b/i,
  /\bspiff/i,
  /\bpay(s|ing|out|outs)?\s+(you|them|movers?|stagers?|agents?|partners?)\b/i,
  /\b(we|they)('ll| will)?\s+pay\b/i,
  /\bget\s+paid\b/i,
  /\bpaid\s+(for|per|on)\s+(each|every|any|all)?\s*(referral|customer|job|booking|lead)/i,
  /\b(per|for each|for every)\s+(referral|referred|booking|customer|lead)\b/i,
  /\$\s?\d+[^.]{0,40}\b(referral|refer|send|sent|booking)/i,
  /\d+\s?%[^.]{0,40}\b(referral|refer|booking|job|back)/i,
  /\b(gift\s*cards?|cash)\b[^.]{0,40}\b(referral|refer|send)/i,
  /\b(referral|refer|send)[^.]{0,40}\b(gift\s*cards?|cash|\$\s?\d)/i,
];
const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|app|co|io|us|biz|info)\b)/i;
/** @handles aren't links, even with dots in them (@deserttote.co) */
const withoutHandles = (t: string) => t.replace(/@[a-z0-9._]+/gi, "@handle");
const PRICE = /\$\s?\d|\b\d+\s?(dollars|bucks)\b/i;
export const COMMENT_MAX = 360;
const AI = [/\bA\.?I\b/, /\b(artificial intelligence|chat\s?gpt|chatbot|gpt|llm|grok\w*)\b/i];

/**
 * publicText: said in comments (no links). saidToPeople: anything that reaches
 * a person (no AI). Payment offers are blocked everywhere.
 */
export function checkText(text: string, opts: { publicText?: boolean; saidToPeople?: boolean } = {}): PlaybookFlag[] {
  const flags: PlaybookFlag[] = [];
  if (PAY.some((r) => r.test(text))) flags.push("pay");
  if (opts.publicText && LINK.test(withoutHandles(text))) flags.push("link");
  if ((opts.saidToPeople || opts.publicText) && AI.some((r) => r.test(text))) flags.push("ai");
  return flags;
}

// ── Changes ──────────────────────────────────────────────────────────────

const GROUPS: AudienceGroup[] = ["moving", "hidden", "partner"];
const APPROACHES: Approach[] = ["reply", "comment", "dm", "partner"];
const TEXT_FIELDS = ["label", "who", "angle", "hook", "pitch"] as const;
const LIST_FIELDS = ["lookFor", "where"] as const;
/** Said in public (comments): no links */
const PUBLIC_FIELDS = new Set(["hook", "pitch"]);
/** Reach a person one way or another */
const PEOPLE_FIELDS = new Set(["angle", "hook", "pitch"]);

export type AudienceFields = Partial<Pick<Audience, "label" | "who" | "angle" | "hook" | "pitch" | "lookFor" | "where" | "group" | "approach" | "peakMonths" | "sensitive">>;

export type PlaybookChange =
  | { kind: "audience"; key: string; fields: AudienceFields; note: string | null }
  | { kind: "rule"; text: string; note: string | null };

export interface CheckedChange {
  change: PlaybookChange | null;
  /** Why it can't be used as sent (bad shape); null when it's well formed */
  error: string | null;
  flags: PlaybookFlag[];
}

const str = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};

/** Reads one change from Grokbot, checks its shape and the guardrails */
export function checkChange(raw: unknown, known: (key: string) => boolean): CheckedChange {
  const bad = (error: string): CheckedChange => ({ change: null, error, flags: [] });
  if (!raw || typeof raw !== "object") return bad("Each change must be an object.");
  const r = raw as Record<string, unknown>;
  const note = str(r.note ?? r.why, 500);

  if (r.kind === "rule") {
    const text = str(r.text, 400);
    if (!text) return bad("A rule needs text.");
    return { change: { kind: "rule", text, note }, error: null, flags: checkText(text) };
  }
  if (r.kind !== "audience") return bad('kind must be "audience" or "rule".');

  const key = str(r.key, 40)?.toLowerCase() ?? "";
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(key)) return bad("key must be lowercase letters, numbers and underscores (like home_stagers).");
  const src = (r.fields && typeof r.fields === "object" ? r.fields : r) as Record<string, unknown>;
  const fields: AudienceFields = {};
  const flags = new Set<PlaybookFlag>();
  for (const f of TEXT_FIELDS) {
    const v = str(src[f], f === "label" ? 80 : 400);
    if (v) {
      fields[f] = v;
      for (const x of checkText(v, { publicText: PUBLIC_FIELDS.has(f), saidToPeople: PEOPLE_FIELDS.has(f) })) flags.add(x);
    }
  }
  for (const f of LIST_FIELDS) {
    if (Array.isArray(src[f])) {
      const list = (src[f] as unknown[]).map((v) => str(v, 120)).filter((v): v is string => !!v).slice(0, 15);
      if (list.length) {
        fields[f] = list;
        for (const v of list) for (const x of checkText(v)) if (x === "pay") flags.add(x);
      }
    }
  }
  if (src.group !== undefined) {
    if (!GROUPS.includes(src.group as AudienceGroup)) return bad(`group must be one of ${GROUPS.join(", ")}.`);
    fields.group = src.group as AudienceGroup;
  }
  if (src.approach !== undefined) {
    if (!APPROACHES.includes(src.approach as Approach)) return bad(`approach must be one of ${APPROACHES.join(", ")}.`);
    fields.approach = src.approach as Approach;
  }
  if (Array.isArray(src.peakMonths)) fields.peakMonths = [...new Set(src.peakMonths.map(Number).filter((m) => Number.isInteger(m) && m >= 1 && m <= 12))].sort((a, b) => a - b);
  if (typeof src.sensitive === "boolean") fields.sensitive = src.sensitive;
  if (Object.keys(fields).length === 0) return bad("Nothing to change: send at least one field.");

  if (!known(key)) {
    const missing = (["label", "who", "angle", "hook", "group", "approach"] as const).filter((f) => fields[f] === undefined);
    if (fields.group === "partner" && !fields.pitch) missing.push("pitch" as never);
    if (!fields.lookFor) missing.push("lookFor" as never);
    if (missing.length) return bad(`New audience "${key}" needs: ${missing.join(", ")}.`);
  }
  return { change: { kind: "audience", key, fields, note }, error: null, flags: [...flags] };
}

// ── The live playbook ────────────────────────────────────────────────────

export interface Playbook {
  audiences: Audience[];
  rules: string[];
}

/** The defaults with every live change applied, oldest first */
export function applyChanges(changes: PlaybookChange[], defaults: Audience[] = AUDIENCES): Playbook {
  const byKey = new Map(defaults.map((a) => [a.key, { ...a }]));
  const order = defaults.map((a) => a.key);
  const rules = [...COMMENT_GUIDE.rules, ...DEFAULT_RULES];
  for (const c of changes) {
    if (c.kind === "rule") {
      if (!rules.includes(c.text)) rules.push(c.text);
      continue;
    }
    const cur = byKey.get(c.key);
    if (cur) byKey.set(c.key, { ...cur, ...c.fields });
    else {
      const f = c.fields;
      if (!f.label || !f.who || !f.angle || !f.hook || !f.group || !f.approach || !f.lookFor) continue;
      byKey.set(c.key, {
        key: c.key,
        label: f.label,
        who: f.who,
        angle: f.angle,
        hook: f.hook,
        group: f.group,
        approach: f.approach,
        lookFor: f.lookFor,
        where: f.where ?? [],
        peakMonths: f.peakMonths ?? [],
        ...(f.pitch ? { pitch: f.pitch } : {}),
        ...(f.sensitive ? { sensitive: true } : {}),
      });
      order.push(c.key);
    }
  }
  // Last guard: anything that would offer payment never goes out, whatever its history
  const audiences = order
    .map((k) => byKey.get(k)!)
    .filter((a) => ![a.angle, a.hook, a.pitch ?? "", a.who].some((t) => checkText(t).includes("pay")));
  return { audiences, rules: rules.filter((r) => r === PAY_RULE || !checkText(r).includes("pay")) };
}

/**
 * What's wrong with a public comment or reply before it's posted (or after,
 * as a warning): payment offers, links, prices, AI, length. A DM only
 * can't offer payment or mention AI; links and prices are fine there.
 */
export function checkMessage(text: string, channel: "comment" | "dm" = "comment"): PlaybookFlag[] {
  if (channel === "dm") return checkText(text, { saidToPeople: true });
  const flags = checkText(text, { publicText: true });
  if (PRICE.test(text)) flags.push("price");
  if (text.trim().length > COMMENT_MAX) flags.push("long");
  return flags;
}
