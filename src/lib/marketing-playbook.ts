// ═══════════════════════════════════════════════════════════════════════════
// Installer Marketing tab: the "Get found locally" playbook, the seasonal
// calendar and the "why mine costs more" points. Content and copy-ready
// text only (client-safe, no I/O). Everything written here follows the same
// rules as the AI generator (api/marketing/prompt-config.ts): first person,
// "tote rack" (never sliding/drawer), no prices, no bracket placeholders,
// and only facts the product really has.
// ═══════════════════════════════════════════════════════════════════════════

/** The playbook's channels, in order; their ids are what's saved as done */
export const PLAYBOOK_IDS = ["google-profile", "reviews", "nextdoor", "partners", "neighborhood", "short-video", "fb-groups", "events"] as const;
export type PlaybookId = (typeof PLAYBOOK_IDS)[number];

export interface PlaybookProgress {
  done: PlaybookId[];
  googleReviewUrl: string | null;
}

/** A stored progress value read safely */
export function readPlaybook(raw: unknown): PlaybookProgress {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const done = Array.isArray(r.done) ? r.done.filter((d): d is PlaybookId => (PLAYBOOK_IDS as readonly string[]).includes(d as string)) : [];
  const url = typeof r.googleReviewUrl === "string" && isReviewUrl(r.googleReviewUrl) ? r.googleReviewUrl : null;
  return { done: [...new Set(done)], googleReviewUrl: url };
}

/** A Google review link: an https link on a Google host */
export function isReviewUrl(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return u.protocol === "https:" && /(^|\.)(google\.com|g\.page|goo\.gl|maps\.app\.goo\.gl)$/i.test(u.hostname) && url.length <= 500;
  } catch {
    return false;
  }
}

/** Who the text is about: the installer, their area and their link */
export interface Installer {
  name: string;
  firstName: string | null;
  city: string | null;
  state: string | null;
  link: string;
  /** Service-area cities, home first */
  areas: string[];
}

const where = (i: Installer) => (i.city ? i.city : "the area");
const metro = (i: Installer) => (i.city && i.state ? `${i.city}, ${i.state}` : "your area");
const me = (i: Installer) => i.firstName || i.name;

// ── Seasonal calendar (Northern / Midwest timing) ────────────────────────

export interface Season {
  id: string;
  /** Months it covers, 0 = January */
  months: number[];
  label: string;
  hook: string;
  /** The generator's "Additional angle": the existing Spring cleaning and Holiday prep chips reuse theirs */
  prompt: string;
}

export const SEASONS: Season[] = [
  {
    id: "new-year",
    months: [0, 1],
    label: "New year reset",
    hook: "New Year garage reset, and the holiday decorations coming down",
    prompt:
      "New Year garage reset angle. The holiday decorations are coming down and need a real home, and January is when people finally want the garage sorted. Tote racks on the wall, overhead storage for the decorations.",
  },
  {
    id: "spring",
    months: [2, 3, 4],
    label: "Spring Cleaning",
    hook: "Spring cleaning and garage sale prep",
    prompt:
      "Seasonal spring cleaning angle — garage season is here. Getting the wall sorted before summer means not tripping over everything all season.",
  },
  {
    id: "summer",
    months: [5, 6, 7],
    label: "Summer and moving",
    hook: "Summer projects and moving season",
    prompt:
      "Summer angle: summer projects and moving season. People moving into a new place want the garage set up before the boxes take over, and summer gear needs somewhere to live.",
  },
  {
    id: "fall",
    months: [8, 9],
    label: "Fall cleanup",
    hook: "Back-to-school gear and fall cleanup",
    prompt:
      "Fall angle: summer gear going away, sports and back-to-school stuff coming out, and getting the garage sorted before it's too cold to work in it.",
  },
  {
    id: "holiday",
    months: [10, 11],
    label: "Holiday prep",
    hook: "Holiday decoration storage, and the garage floor back before winter",
    prompt:
      "Holiday season angle — holiday decorations need a home. Overhead ceiling storage is exactly what that dead space above your head is for.",
  },
];

export function seasonFor(date = new Date()): Season {
  const m = date.getMonth();
  return SEASONS.find((s) => s.months.includes(m)) ?? SEASONS[0];
}

/** The craftsmanship angle for the generator: lead with the build, not the price */
export const QUALITY_ANGLE = {
  label: "Built to last",
  prompt:
    "Quality angle: lead with how it's built, not price. I build it on the wall myself from 2x4 framing bolted into the studs, it holds 1,000+ lbs, and it's sized for 27-gallon HDX totes so every bin pulls out without moving the others. Customers design it in 3D first and see the exact price. Contrast it with flat-pack kits and freestanding shelves that lean, without naming or trashing anyone. No prices, no warranty claims.",
};

// ── Why mine costs more ──────────────────────────────────────────────────

export const COMPARISON: { mine: string; kit: string }[] = [
  { mine: "Custom-built on your wall and installed", kit: "Flat-pack kit you put together yourself" },
  { mine: "Bolted into the studs", kit: "Freestanding or leaning on the wall" },
  { mine: "2x4 framing, 1,000+ lbs capacity", kit: "Light frame, light loads" },
  { mine: "Built to fit 27-gallon HDX totes", kit: "Bins that may or may not fit" },
  { mine: "Every bin pulls out without moving the others", kit: "Stacked bins you dig through" },
  { mine: "Designed in 3D with the exact price up front", kit: "Guess the size, hope it fits" },
  { mine: "A local installer measures and handles the wall", kit: "You measure, haul and mount it" },
];

export function comparisonText(i: Installer): string {
  return [
    `Why my tote racks cost more than a kit:`,
    "",
    ...COMPARISON.map((c) => `• ${c.mine} (vs. ${c.kit.charAt(0).toLowerCase()}${c.kit.slice(1)})`),
    "",
    `Local to ${where(i)}. Send me a photo of your garage wall and I'll tell you what fits.`,
  ].join("\n");
}

export function cheaperReply(i: Installer): string {
  return `Totally fair to compare. The ones on Marketplace are usually kits or freestanding shelves you put together yourself. Mine are built on your wall from 2x4 framing, bolted into the studs, and sized for 27-gallon HDX totes, so every bin pulls out without moving the others and it holds 1,000+ lbs. I measure and install it, and you can design it yourself first and see the exact price here: ${i.link}

If a kit does what you need, go for it. If you want it built to last and done for you, I'm happy to help.`;
}

export const MARKETPLACE_CHECKLIST = [
  "Use your own install photos, never stock or render images",
  "First line: installed, not flat-packed",
  "Say it's bolted to studs and built for 27-gallon HDX totes",
  "Name the cities you serve",
  "List it under services, not items for sale",
  "Renew or repost weekly; reply to every message within the hour",
];

export function marketplaceListing(i: Installer): string {
  return `Custom Tote Racks, Built and Installed in ${where(i)}

Not a kit. I build these on your garage wall from 2x4 framing, bolted into the studs. Holds 1,000+ lbs and fits 27-gallon HDX totes, so every bin pulls out without moving the others. Overhead storage and shelving too.

Serving ${i.areas.slice(0, 4).join(", ") || metro(i)}.

Message me a photo of your garage wall and I'll tell you what fits.`;
}

// ── The playbook ─────────────────────────────────────────────────────────

export interface CopyBlock {
  label: string;
  text: string;
}

/** Google's category list changes; the installer picks the closest match */
export const GBP_CATEGORY_HINT = "Type \u201cgarage\u201d, \u201corganiz\u201d or \u201chandyman\u201d and pick the closest match to building garage storage.";

export function googleProfileCopy(i: Installer): CopyBlock[] {
  return [
    { label: "Business name", text: i.name },
    { label: "Service areas", text: (i.areas.length ? i.areas : [metro(i)]).slice(0, 20).join("; ") },
    { label: "Website", text: i.link },
    {
      label: "Description",
      text: `I build and install custom tote racks for garages in ${metro(i)}. 2x4 framing bolted into the studs, built for 27-gallon HDX totes, holds 1,000+ lbs, and every bin pulls out without moving the others. Overhead storage and shelving too. Design yours in 3D and see the exact price before you book.`,
    },
  ];
}

export const GBP_PHOTOS = [
  "Before and after of the same wall",
  "A finished rack, straight on, lights on",
  "Close-up of the framing bolted to the studs",
  "A bin pulled halfway out",
  "Overhead storage, looking up",
  "You or your truck on the job",
];

export function reviewRequest(i: Installer, googleUrl: string | null): string {
  return `Hi, it's ${me(i)}. Thanks again for having me build your tote rack. If you have a minute, a quick Google review helps a small local business a lot: ${googleUrl ?? "(your Google review link)"}`;
}

export function referralAsk(i: Installer): string {
  return `Glad you're happy with it! Know a neighbor whose garage looks like yours did? Send them my way. They can design theirs and see the price here: ${i.link}`;
}

export function nextdoorPost(i: Installer): string {
  return `Neighbors in ${where(i)}, I build custom tote racks for garages: 2x4 framing bolted into the studs, sized for 27-gallon HDX totes, and every bin pulls out without moving the others. Overhead storage too. If your garage has turned into a pile of bins, send me a message with a photo of the wall and I'll tell you what fits.`;
}

export function nextdoorReply(i: Installer): string {
  return `I do exactly this here in ${where(i)}. I build tote racks on the wall from 2x4s, bolted into the studs, for 27-gallon HDX totes, plus overhead storage. Happy to look at a photo of your wall and tell you what fits. You can also design one and see the price here: ${i.link}`;
}

export function nextdoorRecommendAsk(i: Installer): string {
  return `One small favor: if you're on Nextdoor, would you recommend ${i.name} there? Neighbors trust neighbors, and it helps me a lot. Thanks!`;
}

export const PARTNER_TARGETS: { who: string; why: string }[] = [
  { who: "Realtors", why: "A rack is a closing gift or listing prep that makes the garage show well." },
  { who: "Garage floor coating / epoxy companies", why: "Their customers just cleared the garage and want it to stay that way." },
  { who: "Home organizers", why: "They sort the stuff; you give it a wall to live on." },
  { who: "Movers and moving-tote rental businesses", why: "Their customers are unpacking into a new garage right now." },
  { who: "Overhead / garage storage dealers", why: "You cover the walls they don't." },
  { who: "Handyman services", why: "They get asked about garages and would rather send it to a specialist." },
  { who: "Property managers", why: "Storage helps rentals show and tenants stay." },
  { who: "Hardware store staff", why: "They sell the HDX totes and hear 'how do I store these?' every day." },
];

export function partnerPitch(i: Installer): string {
  return `Hi, I'm ${me(i)} with ${i.name}. I build custom tote racks for garages in ${metro(i)}: 2x4 framing bolted into the studs, for 27-gallon HDX totes. A lot of your customers are dealing with a packed garage. I'd like to give you a referral link: your clients get a discount, and you get a cut of every job that comes from it. Want me to send it over?`;
}

export function yardSign(i: Installer): string {
  return `Garage storage installed by ${i.name}
Custom tote racks · Built here in ${where(i)}
Design yours: ${i.link.replace(/^https?:\/\//, "")}`;
}

export function doorHanger(i: Installer): string {
  return `Your neighbor just got their garage back.

I just built a custom tote rack a few houses down: 2x4 framing bolted into the studs, every 27-gallon tote pulls out without moving the others.

Want the same for yours? Scan the code to design it in 3D and see the exact price, or text me a photo of your wall.

${i.name} · ${i.link.replace(/^https?:\/\//, "")}`;
}

export function truckMagnet(i: Installer): string {
  return `${i.name}
Custom Tote Racks · Overhead Storage
${i.link.replace(/^https?:\/\//, "")}`;
}

export const SHOT_LIST = [
  "Wide shot of the cluttered wall before you start (5 sec)",
  "Timelapse of framing going up, phone on a tripod (10 to 15 sec of the full install)",
  "Close-up: driving a bolt into a stud",
  "Totes sliding in one by one",
  "Pull one bin out from the middle without moving the others",
  "Wide shot of the finished wall, same angle as the first shot",
];

export function videoHooks(i: Installer): string[] {
  return [
    "This garage had no floor this morning.",
    "Every one of these bins pulls out without moving the others.",
    `POV: your garage in ${where(i)} after one day.`,
    "Stop stacking your totes. Watch this.",
    "This rack holds over 1,000 lbs. Here's how it's built.",
  ];
}

export function videoCaption(i: Installer): string {
  const tag = (i.city ?? "local").toLowerCase().replace(/[^a-z0-9]/g, "");
  return `Another garage back in ${where(i)}. Tote racks built on the wall, bolted to the studs. Link in bio to design yours.

#garageorganization #toterack #garagestorage #${tag} #${tag}homes #homeorganization #garagemakeover`;
}

export function groupPostAngles(i: Installer): CopyBlock[] {
  return [
    {
      label: "The question opener",
      text: `Honest question for ${where(i)}: does anyone actually park in their garage in winter? I build tote racks that get the bins off the floor and onto the wall, every one pulls out without moving the others. Happy to look at a photo if you're curious what would fit.`,
    },
    {
      label: "The helpful tip",
      text: `Garage tip from someone who organizes them for a living: buy one size of tote. I build racks for 27-gallon HDX totes because they're sturdy and easy to find. Once everything's the same size, a wall rack turns the pile into something you can actually use. Comment or message me if you want to see one.`,
    },
  ];
}

export const GROUP_RULES = [
  "Read the group rules; many allow business posts only on one day of the week",
  "Post as yourself, a neighbor who does this, not as an ad",
  "No links in the post: they get hidden. Ask people to comment or message you",
  "Reply to comments fast, then send your configurator link in Messenger",
];

export const EVENT_IDEAS = [
  "Home and garden shows: bring one built section and let people pull a bin out",
  "Farmers markets and community fairs: a small table, a photo board and your QR code",
  "Hardware store demo days: ask the store manager near the tote aisle",
  "HOA and neighborhood newsletters: a short write-up with before-and-after photos",
];
