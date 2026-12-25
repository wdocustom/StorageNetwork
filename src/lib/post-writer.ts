// What an installer can post about and where. Labels are what they see;
// prompts and ids go to /api/marketing/generate (prompt-config.ts).

export const PRODUCTS: { id: string; label: string; prompt: string }[] = [
  {
    id: "tote-racks",
    label: "Tote racks",
    prompt:
      "Focus on tote racks — the core product. Wall-mounted, 2x4 framing, 27-gallon HDX bins in rows and columns. Pull any bin out without moving the others. 1,000+ lbs, bolted to studs. Call them 'tote racks' or 'racks' — not 'sliding tote racks' or 'wall racks.' The bins pull out, there are no drawer tracks.",
  },
  {
    id: "overhead",
    label: "Overhead storage",
    prompt:
      "Focus on overhead storage. Hook: all that dead space above your head in the garage that most people walk past every day. Same 27-gallon HDX bins mounted to the ceiling joists — out of the way but easy to pull down. Seasonal stuff, camping gear, holiday decorations. Call it 'overhead storage' — not 'overhead ceiling storage.'",
  },
  {
    id: "open-shelving",
    label: "Shelving",
    prompt:
      "Focus on open shelving as a bonus add-on. For things that don't fit in totes — toolboxes, paint cans, coolers, sports gear. Same 2x4 build quality. Wall-mounted or freestanding. Call it 'shelving' or 'open shelving' — not 'open shelving add-on system.'",
  },
  {
    id: "full-garage",
    label: "The whole garage",
    prompt:
      "Pitch the full garage setup — tote racks on the walls, overhead storage on the ceiling, open shelving for everything else. Top to bottom. One installer, one visit, done. Natural hook: most people start with the walls, see the ceiling space, and end up doing both.",
  },
  {
    id: "raised-beds",
    label: "Raised beds",
    prompt:
      "Focus on raised beds — handmade cedar garden beds. Two styles: elevated on legs or ground-level. Sizes from small to 48x48. Cedar, stained, or painted white. Call them 'raised beds' or 'garden beds' — not 'handmade cedar raised bed planters.'",
  },
  {
    id: "string-light",
    label: "String light posts",
    prompt:
      "Focus on the cedar planter base with a center post for outdoor string lights. 24x24 cedar base, 7-foot post. Perfect for patios, backyard entertaining, outdoor dining. Natural cedar, stained, or painted white.",
  },
  {
    id: "adirondack",
    label: "Adirondack chairs",
    prompt:
      "Focus on the handmade Adirondack chair — solid lumber, low-slung classic style. Not a box store chair. Great for patios, backyards. Natural upsell when someone is already getting storage work — they're fixing up the space anyway. Call it 'the chair' or 'Adirondack' — not 'Low Boy Adirondack Chair.'",
  },
];

export type Place = "nextdoor" | "facebook-group" | "google-business" | "instagram" | "tiktok-reels" | "facebook-page" | "facebook-marketplace" | "craigslist" | "general";

/** Where to post, best first: what works there, where to open it, and what to do with the booking link */
export const PLACES: { id: Place; label: string; tip: string; open?: string; link: string }[] = [
  {
    id: "nextdoor",
    label: "Nextdoor",
    tip: "Write like a neighbor, not an ad, and ask for a photo of their garage wall.",
    open: "https://nextdoor.com/news_feed/",
    link: "Put your link in the first comment after you post.",
  },
  {
    id: "facebook-group",
    label: "Facebook group",
    tip: "Read the group's rules first. Leave links out of the post.",
    open: "https://www.facebook.com/groups/feed/",
    link: "When someone comments or messages you, send your link in Messenger.",
  },
  {
    id: "google-business",
    label: "Google",
    tip: "Post once a week with a photo of a real install.",
    open: "https://business.google.com/",
    link: "Add a Book button to the post and paste your link there.",
  },
  {
    id: "instagram",
    label: "Instagram",
    tip: "Lead with a photo of the finished wall.",
    open: "https://www.instagram.com/",
    link: "Put your link in your bio.",
  },
  {
    id: "tiktok-reels",
    label: "TikTok or Reels",
    tip: "You'll get a short script to film. Show a bin pulling out without moving the others.",
    open: "https://www.tiktok.com/upload",
    link: "Put your link in your bio.",
  },
  {
    id: "facebook-page",
    label: "Facebook page",
    tip: "Your page is your portfolio. Post every finished job with real photos.",
    open: "https://www.facebook.com/",
    link: "When someone comments or messages you, send your link in Messenger.",
  },
  {
    id: "facebook-marketplace",
    label: "Marketplace",
    tip: "It's full of cheap kits. Lead with your own photos and that you build it on their wall.",
    open: "https://www.facebook.com/marketplace/create/item",
    link: "When someone messages you, send your link in Messenger.",
  },
  { id: "craigslist", label: "Craigslist", tip: "Put your city in the title and repost weekly.", open: "https://post.craigslist.org/", link: "Send your link when someone replies." },
  { id: "general", label: "Anywhere else", tip: "Use a real photo of your own work.", link: "Add your link wherever people can tap it." },
];

export const TONES = [
  ["casual", "Friendly"],
  ["storytelling", "Tells a story"],
  ["professional", "Professional"],
  ["direct", "Straight to the point"],
  ["humorous", "Funny"],
  ["reverse-psychology", "\u201cDon't buy this\u201d"],
  ["urgent", "Few openings left"],
] as const;
export type Tone = (typeof TONES)[number][0];

export const REASONS = [
  ["circle-back", "Nothing special, just checking in", "Easy to send and easy to answer"],
  ["just-sold", "I just sold a rack", "Offer to buy their lumber on the same trip"],
  ["last-spots", "My schedule is filling up", "Give them first pick of what's left"],
  ["price-change", "My prices are going up", "Let them lock in today's price with a deposit"],
  ["season", "The season", "Spring cleaning, holidays, getting ready for winter"],
] as const;
export type Reason = (typeof REASONS)[number][0];

export const OFFERS = [
  ["none", "No offer"],
  ["10-off", "10% off"],
  ["20-off", "15 to 20% off"],
  ["priority", "Next open slot"],
] as const;
export type Offer = (typeof OFFERS)[number][0];

/** Generated text as it should paste: no markdown marks */
export function plainText(text: string): string {
  return text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^[ \t]*[*-][ \t]+/gm, "• ")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/^---+\s*$/gm, "")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1\n$2")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** "## Tips" or a bold line of its own. Not "#hashtag". */
const HEADING = /^[ \t]*(?:#{1,6}[ \t]+\S|\*\*[^*\n]+\*\*:?[ \t]*$)/;

/** The post itself, and the tips that come after it (never pasted). Instagram hashtags come after the tips and belong to the post. */
export function splitPost(script: string): { post: string; tips: string[] } {
  const lines = script.split("\n");
  const from = lines.findIndex((l) => /^[ \t]*(?:#{1,6}[ \t]*|\*\*)[ \t]*Pro[- ]?Tips/i.test(l));
  if (from < 0) return { post: plainText(script), tips: [] };
  const next = lines.findIndex((l, i) => i > from && HEADING.test(l));
  const to = next < 0 ? lines.length : next;
  const after = lines.slice(to).filter((l) => !HEADING.test(l));
  return {
    post: plainText([...lines.slice(0, from), "", ...after].join("\n")),
    tips: lines
      .slice(from + 1, to)
      .filter((l) => /^[ \t]*(?:[*-]|\d+\.)[ \t]+/.test(l))
      .map((l) => plainText(l.replace(/^[ \t]*(?:[*-]|\d+\.)[ \t]+/, ""))),
  };
}

const MESSAGE_NAMES: [RegExp, string][] = [
  [/version a/i, "Straight to it"],
  [/version b/i, "Starts with your news"],
  [/version c/i, "No pressure"],
  [/group post/i, "To post in a group"],
];

/** The messages in a follow-up script, plus its sending tips */
export function splitMessages(script: string): { messages: { title: string; text: string }[]; tips: string[] } {
  const messages: { title: string; text: string }[] = [];
  let tips: string[] = [];
  for (const part of script.replace(/^\*\*(##\s)/gm, "$1").split(/^##\s+/m).slice(1)) {
    const nl = part.indexOf("\n");
    if (nl < 0) continue;
    const title = part.slice(0, nl).replace(/\*\*/g, "").trim();
    const text = plainText(part.slice(nl));
    if (!text) continue;
    if (/tips/i.test(title)) tips = text.split("\n").map((l) => l.replace(/^(?:•|\d+\.)\s*/, "").trim()).filter(Boolean);
    else messages.push({ title: MESSAGE_NAMES.find(([re]) => re.test(title))?.[1] ?? title, text });
  }
  return messages.length ? { messages, tips } : { messages: [{ title: "Message", text: plainText(script) }], tips };
}
