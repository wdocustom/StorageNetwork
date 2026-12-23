// ═══════════════════════════════════════════════════════════════════════════
// DIY PLANS CATALOG — the hub's search (client-safe)
//
// The server turns the catalog into small entries (searchIndex); the browser
// matches what's typed against them. Every word typed has to start a word in
// the plan's title, category, tags, keywords or summary, so "27 gal" and
// "coops" both work, and results get narrower as someone types.
// ═══════════════════════════════════════════════════════════════════════════

export interface SearchEntry {
  slug: string;
  title: string;
  /** "Tote Racks · $19" */
  note: string;
  href: string;
  thumb?: string;
  /** Normalized words: the title's, then everything else's */
  titleWords: string;
  words: string;
  popularity: number;
}

/** Words that say nothing about which plan */
const FILLER = new Set(["a", "an", "and", "build", "building", "diy", "for", "how", "i", "in", "make", "my", "of", "plan", "the", "to", "want", "with"]);

const singular = (w: string) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);

/** "10 × 12 Storage Sheds" → ["10x12", "storage", "shed"] */
export function searchWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/×/g, "x")
    .replace(/(\d)\s*(?:x|by)\s*(?=\d)/g, "$1x")
    .replace(/[^a-z0-9.]+/g, " ")
    .split(" ")
    .map((w) => singular(w.replace(/^\.+|\.+$/g, "")))
    .filter(Boolean);
}

/** The plans that match, best first. Nothing useful typed: no results. */
export function searchPlans(entries: readonly SearchEntry[], query: string): SearchEntry[] {
  const typed = searchWords(query).filter((w) => !FILLER.has(w));
  if (!typed.length) return [];
  const starts = (words: string, w: string) => ` ${words}`.includes(` ${w}`);
  return entries
    .flatMap((e) => {
      let score = 0;
      for (const w of typed) {
        if (starts(e.titleWords, w)) score += 2;
        else if (starts(e.words, w)) score += 1;
        else return [];
      }
      return [{ e, score }];
    })
    .sort((a, b) => b.score - a.score || b.e.popularity - a.e.popularity)
    .map((r) => r.e);
}
