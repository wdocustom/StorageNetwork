"use client";

import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { logActivityClient } from "@/lib/activity-client";
import {
  Copy,
  Check,
  Share2,
  Loader2,
  RefreshCw,
  Facebook,
  Instagram,
  MapPin,
  Globe,
  Video,
  List,
  Link2,
  ShoppingBag,
  ExternalLink,
  MessageCircle,
  ArrowRight,
  Tag,
  X,
  Box,
  Layers,
  LayoutGrid,
  Flower2,
  Lightbulb,
  Armchair,
  PenLine,
  Reply,
  Search,
  ChevronDown,
} from "lucide-react";
import DiscountCodesCard from "@/components/dashboard/DiscountCodesCard";
import { MARKETPLACE_CHECKLIST, QUALITY_ANGLE, SEASONS, marketplaceListing, seasonFor } from "@/lib/marketing-playbook";
import { CopyText } from "@/components/dashboard/marketing/ui";

// ═══════════════════════════════════════════════════════════════════════════
// AI Script Generator — Platform-specific marketing copy + follow-up scripts.
// ═══════════════════════════════════════════════════════════════════════════

type Mode = "post" | "followup";

type Platform =
  | "google-business"
  | "facebook-group"
  | "facebook-marketplace"
  | "facebook-page"
  | "instagram"
  | "nextdoor"
  | "craigslist"
  | "tiktok-reels"
  | "general";

type Tone =
  | "professional"
  | "casual"
  | "urgent"
  | "storytelling"
  | "humorous"
  | "direct"
  | "reverse-psychology";

type FollowUpHook =
  | "just-sold"
  | "last-spots"
  | "price-change"
  | "season"
  | "circle-back";

type FollowUpOffer = "10-off" | "20-off" | "priority" | "none";

// ── Service / product categories ─────────────────────────────────────────
// serviceKey matches the future profile.enabled_services field values.
// When enabledServices prop is provided, only categories whose serviceKey
// is included will be shown. null serviceKey = always visible.
// TODO: When profile service fields are added to DB, wire up enabledServices
//       in the marketing page by passing profile.enabled_services here.

type ProductCategory =
  | "tote-racks"
  | "overhead"
  | "open-shelving"
  | "full-garage"
  | "raised-beds"
  | "string-light"
  | "adirondack";

interface ServiceCategory {
  value: ProductCategory;
  label: string;
  desc: string;
  icon: typeof Box;
  prompt: string;
  serviceKey: string | null;
}

const SERVICE_CATEGORIES: ServiceCategory[] = [
  {
    value: "tote-racks",
    label: "Tote Racks",
    desc: "Wall-mounted",
    icon: Box,
    prompt:
      "Focus on tote racks — the core product. Wall-mounted, 2x4 framing, 27-gallon HDX bins in rows and columns. Pull any bin out without moving the others. 1,000+ lbs, bolted to studs. Call them 'tote racks' or 'racks' — not 'sliding tote racks' or 'wall racks.' The bins pull out, there are no drawer tracks.",
    serviceKey: "tote_racks",
  },
  {
    value: "overhead",
    label: "Overhead",
    desc: "Ceiling storage",
    icon: Layers,
    prompt:
      "Focus on overhead storage. Hook: all that dead space above your head in the garage that most people walk past every day. Same 27-gallon HDX bins mounted to the ceiling joists — out of the way but easy to pull down. Seasonal stuff, camping gear, holiday decorations. Call it 'overhead storage' — not 'overhead ceiling storage.'",
    serviceKey: "overhead_storage",
  },
  {
    value: "open-shelving",
    label: "Shelving",
    desc: "Open add-on",
    icon: LayoutGrid,
    prompt:
      "Focus on open shelving as a bonus add-on. For things that don't fit in totes — toolboxes, paint cans, coolers, sports gear. Same 2x4 build quality. Wall-mounted or freestanding. Call it 'shelving' or 'open shelving' — not 'open shelving add-on system.'",
    serviceKey: "open_shelving",
  },
  {
    value: "full-garage",
    label: "Full Garage",
    desc: "Wall + ceiling + shelves",
    icon: LayoutGrid,
    prompt:
      "Pitch the full garage setup — tote racks on the walls, overhead storage on the ceiling, open shelving for everything else. Top to bottom. One installer, one visit, done. Natural hook: most people start with the walls, see the ceiling space, and end up doing both.",
    serviceKey: null,
  },
  {
    value: "raised-beds",
    label: "Raised Beds",
    desc: "Cedar garden beds",
    icon: Flower2,
    prompt:
      "Focus on raised beds — handmade cedar garden beds. Two styles: elevated on legs or ground-level. Sizes from small to 48x48. Cedar, stained, or painted white. Call them 'raised beds' or 'garden beds' — not 'handmade cedar raised bed planters.'",
    serviceKey: "cedar_planters",
  },
  {
    value: "string-light",
    label: "String Lights",
    desc: "Patio planter post",
    icon: Lightbulb,
    prompt:
      "Focus on the cedar planter base with a center post for outdoor string lights. 24x24 cedar base, 7-foot post. Perfect for patios, backyard entertaining, outdoor dining. Natural cedar, stained, or painted white.",
    serviceKey: "cedar_planters",
  },
  {
    value: "adirondack",
    label: "Adirondack",
    desc: "Patio chair",
    icon: Armchair,
    prompt:
      "Focus on the handmade Adirondack chair — solid lumber, low-slung classic style. Not a box store chair. Great for patios, backyards. Natural upsell when someone is already getting storage work — they're fixing up the space anyway. Call it 'the chair' or 'Adirondack' — not 'Low Boy Adirondack Chair.'",
    serviceKey: "adirondack_chairs",
  },
];

// Additional-angle chips — shown below the tone picker in post mode. The
// seasons come from the seasonal calendar (lib/marketing-playbook): Spring
// Cleaning and Holiday Prep always, plus this month's season if it's another.
function anglePresets(now = new Date()): { label: string; prompt: string }[] {
  const pick = (id: string) => SEASONS.find((x) => x.id === id)!;
  const current = seasonFor(now);
  const seasons = [pick("spring"), pick("holiday")];
  if (!seasons.includes(current)) seasons.unshift(current);
  return [...seasons.map((x) => ({ label: x.label, prompt: x.prompt })), QUALITY_ANGLE];
}

// Recommended channels first. Marketplace is crowded with tote rack
// listings now: still there, marked optional.
const PLATFORMS: { value: Platform; label: string; icon: typeof Facebook; desc: string; badge?: "rec" | "crowded"; followUp?: false }[] = [
  { value: "nextdoor", label: "Nextdoor", icon: MapPin, desc: "Neighborhood app", badge: "rec" },
  { value: "google-business", label: "Google", icon: Search, desc: "Business Profile post", badge: "rec", followUp: false },
  { value: "facebook-group", label: "FB Group", icon: Facebook, desc: "Local community groups", badge: "rec" },
  { value: "instagram", label: "Instagram", icon: Instagram, desc: "Reels & feed posts", badge: "rec" },
  { value: "tiktok-reels", label: "TikTok", icon: Video, desc: "A/V script format", badge: "rec" },
  { value: "facebook-page", label: "FB Page", icon: Facebook, desc: "Your business page" },
  { value: "facebook-marketplace", label: "FB Market", icon: ShoppingBag, desc: "Optional", badge: "crowded" },
  { value: "craigslist", label: "Craigslist", icon: List, desc: "Keyword-rich listing" },
  { value: "general", label: "General", icon: Globe, desc: "Any platform" },
];

// One line under the platform picker: what works on that channel
const PLATFORM_TIPS: Record<Platform, string> = {
  nextdoor: "Write like a neighbor, not an ad. Name your neighborhood and ask for a photo of their garage wall.",
  "google-business": "Post weekly with a real install photo. Add your booking link to the post's Book button, not the text.",
  "facebook-group": "Read the group rules first. No links in the post; let people comment or message you.",
  instagram: "Lead with the finished wall. Put your link in your bio and point to it.",
  "tiktok-reels": "Film every install. The bin pulling out without moving the others is your money shot.",
  "facebook-page": "Your page is your portfolio: post every finished job with real photos.",
  "facebook-marketplace":
    "Crowded with cheap kits. Lead with what makes yours different: real install photos, installed not flat-packed, bolted to studs, built for HDX totes, a local installer.",
  craigslist: "Use a keyword-rich title with your city. Repost weekly.",
  general: "Use a real photo of your own work, and end by asking for a photo of their wall.",
};

const TONES: { value: Tone; label: string; desc: string }[] = [
  { value: "professional", label: "Professional", desc: "Confident craftsperson" },
  { value: "casual", label: "Casual", desc: "Friendly neighbor vibe" },
  { value: "urgent", label: "Urgent", desc: "Real scarcity, real timing" },
  { value: "storytelling", label: "Story", desc: "A job I just wrapped up" },
  { value: "humorous", label: "Funny", desc: "Dry wit, tote avalanche" },
  { value: "direct", label: "Hard Sell", desc: "Zero fluff, all facts" },
  { value: "reverse-psychology", label: "Reverse Psych", desc: "\"Don't buy this...\"" },
];

const FOLLOW_UP_HOOKS: { value: FollowUpHook; label: string; desc: string; detail: string }[] = [
  {
    value: "just-sold",
    label: "Just Sold One",
    desc: "Heading to store — limited offer",
    detail:
      "Reach out to people who showed interest. Tell them you just sold one and you're heading to pick up materials — offer to grab theirs too at a discount.",
  },
  {
    value: "last-spots",
    label: "Last Spots",
    desc: "Running out of openings",
    detail:
      "You're booked up or taking a break soon. Give warm leads a heads-up before your schedule fills completely.",
  },
  {
    value: "price-change",
    label: "Price Lock",
    desc: "Rates going up soon",
    detail:
      "Lumber costs went up. You're adjusting pricing soon. Anyone who deposits before [date] locks in current rates.",
  },
  {
    value: "season",
    label: "Seasonal",
    desc: "Spring, fall, holiday timing",
    detail:
      "Connect your service to whatever season is here — spring garage cleanup, holiday storage, winter prep.",
  },
  {
    value: "circle-back",
    label: "Circle Back",
    desc: "Low-pressure warm check-in",
    detail:
      "No specific event — just reconnecting with someone you talked to a while back who never committed.",
  },
];

const FOLLOW_UP_OFFERS: { value: FollowUpOffer; label: string; desc: string }[] = [
  { value: "10-off", label: "10% Off", desc: "If they deposit today/this week" },
  { value: "20-off", label: "15–20% Off", desc: "One-time deal, this batch only" },
  { value: "priority", label: "Priority Queue", desc: "Jump to front of schedule" },
  { value: "none", label: "No Offer", desc: "Urgency alone — no discount" },
];

// ── Parse follow-up output into named sections for individual copy ───────
function parseFollowUpSections(text: string): Array<{ title: string; content: string }> {
  const sections: Array<{ title: string; content: string }> = [];
  // Strip any bold wrappers the model may have added around ## headers
  const normalized = text.replace(/^\*\*(##\s)/gm, "$1").replace(/\*\*\s*$/gm, "");
  const parts = normalized.split(/^##\s+/m);
  for (const part of parts) {
    if (!part.trim()) continue;
    const newlineIdx = part.indexOf("\n");
    if (newlineIdx === -1) continue;
    const title = part.slice(0, newlineIdx).trim().replace(/\*\*/g, "");
    const content = part.slice(newlineIdx).trim();
    if (title && content) sections.push({ title, content });
  }
  return sections;
}

// ── Shared category filter chip component ────────────────────────────────
function CategoryFilter({
  categories,
  selected,
  onSelect,
}: {
  categories: ServiceCategory[];
  selected: ProductCategory | null;
  onSelect: (v: ProductCategory | null) => void;
}) {
  return (
    <div>
      <label className="mb-2 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
        Service Focus <span className="font-normal text-stone-600">(optional)</span>
      </label>
      <div className="flex flex-wrap gap-1.5">
        {categories.map((cat) => {
          const Icon = cat.icon;
          const active = selected === cat.value;
          return (
            <button
              key={cat.value}
              type="button"
              onClick={() => onSelect(active ? null : cat.value)}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-all ${
                active
                  ? "border-yellow-400 bg-yellow-400/10 text-yellow-400"
                  : "border-slate-700 bg-slate-800/50 text-stone-400 hover:border-slate-600 hover:text-stone-300"
              }`}
            >
              <Icon className="h-3 w-3" />
              {cat.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Component ───────────────────────────────────────────────────────────

interface AIScriptGeneratorProps {
  bookingLink: string;
  city: string | null;
  state: string | null;
  zip: string | null;
  businessName: string | null;
  userId: string;
  // TODO: wire to profile.enabled_services once that DB column exists.
  // Pass string[] of service keys to filter visible categories.
  // null / undefined = show all categories.
  enabledServices?: string[] | null;
  onActiveTextChange?: (text: string | null) => void;
  /** The installer's recent finished jobs — a post can feature one (true facts only) */
  recentJobs?: { id: string; label: string }[];
  /** Service-area cities, for the Marketplace refresh listing */
  areas?: string[];
  /** Set from outside (the "This month" card): a new key picks the angle and generates a post */
  preset?: { key: number; topic: string; platform?: Platform } | null;
}

export type { Platform as ScriptPlatform };

export default function AIScriptGenerator({
  bookingLink,
  city,
  state,
  zip,
  businessName,
  userId,
  enabledServices,
  onActiveTextChange,
  recentJobs = [],
  areas = [],
  preset = null,
}: AIScriptGeneratorProps) {
  const [mode, setMode] = useState<Mode>("post");

  // Post generator state
  const [platform, setPlatform] = useState<Platform>("nextdoor");
  const [tone, setTone] = useState<Tone>("casual");
  const [customTopic, setCustomTopic] = useState("");
  const [realJobId, setRealJobId] = useState<string | null>(null);

  // Follow-up state
  const [followUpHook, setFollowUpHook] = useState<FollowUpHook>("just-sold");
  const [followUpOffer, setFollowUpOffer] = useState<FollowUpOffer>("10-off");
  const [followUpPlatform, setFollowUpPlatform] = useState<Platform>("facebook-group");

  // Shared state
  const [productCategory, setProductCategory] = useState<ProductCategory | null>(null);
  const [script, setScript] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [sectionCopied, setSectionCopied] = useState<string | null>(null);
  const [showDiscountPanel, setShowDiscountPanel] = useState(false);

  // Filter visible categories by enabled services.
  // TODO: when profile.enabled_services is wired up, this filtering becomes active automatically.
  const visibleCategories = enabledServices
    ? SERVICE_CATEGORIES.filter(
        (c) => c.serviceKey === null || enabledServices.includes(c.serviceKey)
      )
    : SERVICE_CATEGORIES;

  // Reset output when switching modes
  function switchMode(next: Mode) {
    setMode(next);
    setScript("");
    setError("");
  }

  // ── AI generation ──────────────────────────────────────────────────

  async function generate(override?: { topic?: string; platform?: Platform }) {
    setLoading(true);
    setError("");
    setScript("");
    try {
      const categoryPrompt =
        productCategory
          ? SERVICE_CATEGORIES.find((c) => c.value === productCategory)?.prompt
          : undefined;

      const payload =
        mode === "followup"
          ? {
              mode: "followup",
              platform: followUpPlatform,
              followUpHook,
              followUpOffer,
              productCategory: categoryPrompt,
              city,
              state,
              zip,
              bookingLink,
              businessName,
            }
          : {
              mode: "post",
              platform: override?.platform ?? platform,
              tone,
              city,
              state,
              zip,
              bookingLink,
              businessName,
              // Category prompt feeds the custom topic slot; freetext overrides if provided
              customTopic: (override?.topic ?? customTopic).trim() || categoryPrompt || undefined,
              // The server loads this job's facts itself — only the id travels.
              realJobId: realJobId || undefined,
            };

      const res = await fetch("/api/marketing/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Generation failed");
      setScript(data.script);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setLoading(false);
    }
  }

  // ── Text processing ────────────────────────────────────────────────

  function stripMarkdown(text: string): string {
    return text
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/^---+\s*$/gm, "")
      .replace(/^\*\s+/gm, "• ")
      .replace(/^-\s+/gm, "• ")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1\n$2")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function getActiveText(): string | null {
    if (!script) return null;
    if (mode === "followup") return stripMarkdown(script);
    const parts = script.split(/\n---\s*\n/);
    let cleaned: string;
    if (parts.length <= 1) {
      cleaned = script;
    } else {
      const postParts = [parts[0]];
      for (let i = 1; i < parts.length; i++) {
        if (/^#{1,3}\s*Pro[- ]?Tips/im.test(parts[i])) continue;
        postParts.push(parts[i]);
      }
      cleaned = postParts.join("\n\n").trim();
    }
    return stripMarkdown(cleaned);
  }

  // ── Sharing helpers ────────────────────────────────────────────────

  function copyText(text: string) {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  function handleCopy() {
    const text = getActiveText();
    if (text) {
      copyText(text);
      logActivityClient({ action: "social_generate", pagePath: "/dashboard/marketing" });
    }
  }

  function handleCopySection(title: string, content: string) {
    // Copy only the message content — no section title (e.g. "Version A") in the paste
    navigator.clipboard.writeText(stripMarkdown(content));
    setSectionCopied(title);
    setTimeout(() => setSectionCopied(null), 2500);
  }

  function handleCopyLink() {
    navigator.clipboard.writeText(bookingLink);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
    logActivityClient({ action: "copy_link", pagePath: "/dashboard/marketing" });
  }

  function handleShareFacebook() {
    const text = getActiveText();
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
    logActivityClient({ action: "social_share", detail: { platform: "facebook" } });
    const sharerUrl =
      `https://www.facebook.com/sharer/sharer.php` +
      `?u=${encodeURIComponent(bookingLink)}` +
      `&quote=${encodeURIComponent(text)}`;
    window.open(sharerUrl, "_blank", "width=600,height=500");
  }

  function handleShareNative() {
    const text = getActiveText();
    if (!text) return;
    if (navigator.share) {
      navigator.share({ text }).catch(() => {});
    } else {
      copyText(text);
    }
  }

  const activeText = getActiveText();
  const hasOutput = !!activeText;
  const isFacebook = (mode === "post" ? platform : followUpPlatform).startsWith("facebook-");
  const followUpSections = mode === "followup" && script ? parseFollowUpSections(script) : [];

  useEffect(() => {
    onActiveTextChange?.(activeText);
  }, [activeText, onActiveTextChange]);

  // "Generate this week's post" from the This-month card
  useEffect(() => {
    if (!preset) return;
    setMode("post");
    setCustomTopic(preset.topic);
    if (preset.platform) setPlatform(preset.platform);
    generate({ topic: preset.topic, platform: preset.platform });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per new preset
  }, [preset?.key]);

  return (
    <div className="space-y-4">
      {/* ── Mode tab switcher ────────────────────────────────────── */}
      <div className="flex gap-1 rounded-xl border border-slate-700 bg-slate-900 p-1">
        <button
          onClick={() => switchMode("post")}
          className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-bold uppercase tracking-wider transition-all ${
            mode === "post"
              ? "bg-yellow-400 text-gray-950"
              : "text-stone-400 hover:text-stone-300"
          }`}
        >
          <PenLine className="h-3.5 w-3.5" />
          Post Generator
        </button>
        <button
          onClick={() => switchMode("followup")}
          className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-bold uppercase tracking-wider transition-all ${
            mode === "followup"
              ? "bg-yellow-400 text-gray-950"
              : "text-stone-400 hover:text-stone-300"
          }`}
        >
          <Reply className="h-3.5 w-3.5" />
          Follow-Up Scripts
        </button>
      </div>

      {/* ══════════════════════════════════════════════════════════════
          POST GENERATOR MODE
      ══════════════════════════════════════════════════════════════ */}
      {mode === "post" && (
        <>
          {/* ── Feature a real finished job (true story, real details) ── */}
          {recentJobs.length > 0 && (
            <div>
              <label className="mb-2 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
                Feature a job you finished <span className="font-normal text-stone-600">(optional — real posts win)</span>
              </label>
              <div className="flex flex-col gap-1.5">
                {recentJobs.map((job) => {
                  const active = realJobId === job.id;
                  return (
                    <button
                      key={job.id}
                      type="button"
                      onClick={() => setRealJobId(active ? null : job.id)}
                      className={`truncate rounded-lg border px-3 py-2 text-left text-[11px] font-semibold transition-all ${
                        active
                          ? "border-yellow-400 bg-yellow-400/10 text-yellow-400"
                          : "border-slate-700 bg-slate-800/50 text-stone-400 hover:border-slate-600 hover:text-stone-300"
                      }`}
                    >
                      {job.label}
                    </button>
                  );
                })}
              </div>
              {realJobId && (
                <p className="mt-1.5 text-[10px] text-stone-500">
                  Attach a photo of this build when you post — real install photos get the most replies.
                </p>
              )}
            </div>
          )}

          {/* ── Service focus filter ─────────────────────────────── */}
          <CategoryFilter
            categories={visibleCategories}
            selected={productCategory}
            onSelect={setProductCategory}
          />

          {/* ── Platform selector ────────────────────────────────── */}
          <div>
            <label className="mb-2 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
              Platform
            </label>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5 lg:grid-cols-9">
              {PLATFORMS.map((p) => {
                const Icon = p.icon;
                const active = platform === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setPlatform(p.value)}
                    aria-pressed={active}
                    className={`flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-center transition-all ${
                      active
                        ? "border-yellow-400 bg-yellow-400/10 text-yellow-400"
                        : "border-slate-700 bg-slate-800/50 text-stone-400 hover:border-slate-600 hover:text-stone-300"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="text-[11px] font-bold leading-tight">{p.label}</span>
                    {p.badge === "rec" && <span className="rounded-full bg-emerald-400/10 px-1.5 text-[9px] font-black uppercase tracking-wider text-emerald-400">Recommended</span>}
                    {p.badge === "crowded" && <span className="rounded-full bg-slate-800 px-1.5 text-[9px] font-black uppercase tracking-wider text-slate-400">Optional</span>}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-stone-400">
              <span className="font-bold text-stone-300">{platform === "facebook-marketplace" ? "Crowded channel: " : "Tip: "}</span>
              {PLATFORM_TIPS[platform]}
            </p>

            {/* Marketplace refresh: small and collapsed, for installers who still post there */}
            <details className="group mt-2 rounded-lg border border-slate-800 bg-slate-900/40">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-[11px] font-bold text-stone-400 hover:text-stone-300">
                Still posting on Marketplace? Refresh your listing
                <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
              </summary>
              <div className="px-3 pb-3">
                <ul className="space-y-1 text-[12px] text-stone-300">
                  {MARKETPLACE_CHECKLIST.map((c) => (
                    <li key={c} className="flex gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-yellow-400" />
                      {c}
                    </li>
                  ))}
                </ul>
                <CopyText title="Stand-out listing" text={marketplaceListing({ name: businessName || "me", firstName: null, city, state, link: bookingLink, areas })} />
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setPlatform("facebook-marketplace");
                    setCustomTopic(QUALITY_ANGLE.prompt);
                    generate({ platform: "facebook-marketplace", topic: QUALITY_ANGLE.prompt });
                  }}
                  className="mt-2 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Write a fresh listing that leads with quality
                </button>
              </div>
            </details>
          </div>

          {/* ── Tone selector ────────────────────────────────────── */}
          <div>
            <label className="mb-2 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
              Tone
            </label>
            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
              {TONES.map((t) => {
                const active = tone === t.value;
                return (
                  <button
                    key={t.value}
                    onClick={() => setTone(t.value)}
                    className={`rounded-lg border px-3 py-2 text-center transition-all ${
                      active
                        ? "border-yellow-400 bg-yellow-400/10 text-yellow-400"
                        : "border-slate-700 bg-slate-800/50 text-stone-400 hover:border-slate-600 hover:text-stone-300"
                    }`}
                  >
                    <span className="text-xs font-bold">{t.label}</span>
                    <p className="mt-0.5 text-[9px] text-stone-600">{t.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── Custom topic / seasonal chips ────────────────────── */}
          <div>
            <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
              Additional Angle <span className="font-normal text-stone-600">(optional)</span>
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {anglePresets().map((preset) => {
                const active = customTopic === preset.prompt;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setCustomTopic(active ? "" : preset.prompt)}
                    className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-all ${
                      active
                        ? "border-yellow-400 bg-yellow-400/10 text-yellow-400"
                        : "border-slate-700 bg-slate-800/50 text-stone-400 hover:border-slate-600 hover:text-stone-300"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={customTopic}
              onChange={(e) => setCustomTopic(e.target.value)}
              placeholder="e.g. Spring cleaning season, recent install I did, new product highlight..."
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder:text-stone-600 outline-none focus:border-yellow-400"
            />
          </div>
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════
          FOLLOW-UP MODE
      ══════════════════════════════════════════════════════════════ */}
      {mode === "followup" && (
        <>
          {/* ── Context callout ──────────────────────────────────── */}
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3">
            <p className="text-[11px] leading-relaxed text-amber-300/80">
              <span className="font-bold text-amber-300">Pro technique:</span> When you sell a unit, reach out to 10–20 people who showed interest but never committed. Tell them you just sold one and you&apos;re heading to the store — offer to bring materials for theirs too at a discount. These scripts use that same psychology.
            </p>
          </div>

          {/* ── Service focus filter ─────────────────────────────── */}
          <CategoryFilter
            categories={visibleCategories}
            selected={productCategory}
            onSelect={setProductCategory}
          />

          {/* ── Hook selector ────────────────────────────────────── */}
          <div>
            <label className="mb-2 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
              Your Hook — What&apos;s Happening Right Now
            </label>
            <div className="space-y-1.5">
              {FOLLOW_UP_HOOKS.map((h) => {
                const active = followUpHook === h.value;
                return (
                  <button
                    key={h.value}
                    onClick={() => setFollowUpHook(h.value)}
                    className={`w-full rounded-lg border px-4 py-3 text-left transition-all ${
                      active
                        ? "border-yellow-400 bg-yellow-400/10"
                        : "border-slate-700 bg-slate-800/50 hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <ArrowRight className={`h-3.5 w-3.5 shrink-0 ${active ? "text-yellow-400" : "text-stone-600"}`} />
                      <div>
                        <span className={`text-xs font-bold ${active ? "text-yellow-400" : "text-stone-300"}`}>
                          {h.label}
                        </span>
                        <p className={`text-[10px] mt-0.5 ${active ? "text-yellow-400/70" : "text-stone-600"}`}>
                          {h.detail}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── Offer selector ───────────────────────────────────── */}
          <div>
            <label className="mb-2 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
              The Offer
            </label>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {FOLLOW_UP_OFFERS.map((o) => {
                const active = followUpOffer === o.value;
                return (
                  <button
                    key={o.value}
                    onClick={() => setFollowUpOffer(o.value)}
                    className={`rounded-lg border px-3 py-2.5 text-center transition-all ${
                      active
                        ? "border-yellow-400 bg-yellow-400/10 text-yellow-400"
                        : "border-slate-700 bg-slate-800/50 text-stone-400 hover:border-slate-600 hover:text-stone-300"
                    }`}
                  >
                    <span className="text-xs font-bold">{o.label}</span>
                    <p className="mt-0.5 text-[9px] text-stone-600">{o.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── Discount reminder ───────────────────────────────── */}
          {(followUpOffer === "10-off" || followUpOffer === "20-off") && (
            <div className="flex items-start gap-3 rounded-xl border border-yellow-500/30 bg-yellow-500/5 px-4 py-3">
              <Tag className="mt-0.5 h-4 w-4 shrink-0 text-yellow-400" />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-bold text-yellow-300">Discount code required before you offer this</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-yellow-400/70">
                  When a customer asks for the code you mentioned in your script, you need one ready. Make sure it&apos;s created and active before you start sending.
                </p>
                <button
                  onClick={() => setShowDiscountPanel(true)}
                  className="mt-2 flex items-center gap-1.5 rounded-lg bg-yellow-400/15 px-3 py-1.5 text-[11px] font-bold text-yellow-300 transition-colors hover:bg-yellow-400/25"
                >
                  <Tag className="h-3 w-3" />
                  Check Discount Codes
                </button>
              </div>
            </div>
          )}

          {/* ── Platform (follow-up) ─────────────────────────────── */}
          <div>
            <label className="mb-2 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
              Sending Via
            </label>
            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
              {PLATFORMS.filter((p) => p.followUp !== false).map((p) => {
                const Icon = p.icon;
                const active = followUpPlatform === p.value;
                return (
                  <button
                    key={p.value}
                    onClick={() => setFollowUpPlatform(p.value)}
                    className={`flex flex-col items-center gap-1 rounded-lg border px-2 py-2.5 text-center transition-all ${
                      active
                        ? "border-yellow-400 bg-yellow-400/10 text-yellow-400"
                        : "border-slate-700 bg-slate-800/50 text-stone-400 hover:border-slate-600 hover:text-stone-300"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="text-[10px] font-bold leading-tight">{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* ── Generate button (shared) ─────────────────────────────── */}
      <button
        onClick={() => generate()}
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-yellow-400 to-amber-500 py-3.5 text-sm font-black uppercase tracking-wider text-gray-950 transition-all hover:from-yellow-300 hover:to-amber-400 disabled:opacity-50"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            {mode === "followup" ? "Generating Scripts..." : "Generating..."}
          </>
        ) : script ? (
          <>
            <RefreshCw className="h-4 w-4" />
            {mode === "followup" ? "Regenerate Scripts" : "Regenerate Script"}
          </>
        ) : (
          <>
            {mode === "followup" ? <MessageCircle className="h-4 w-4" /> : <PenLine className="h-4 w-4" />}
            {mode === "followup" ? "Generate Follow-Up Scripts" : "Generate Script"}
          </>
        )}
      </button>

      {/* ── Error ────────────────────────────────────────────────── */}
      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3">
          <p className="text-xs font-medium text-red-400">{error}</p>
        </div>
      )}

      {/* ── OUTPUT: Follow-up mode — sectioned with individual copy ─ */}
      {mode === "followup" && script && (
        <div className="space-y-3">
          {followUpSections.length > 0 ? (
            followUpSections.map((section) => {
              const isSendingTips = /sending tip/i.test(section.title);
              return (
                <div
                  key={section.title}
                  className={`rounded-xl border ${
                    isSendingTips
                      ? "border-slate-700/50 bg-slate-900/50"
                      : "border-slate-700 bg-slate-800"
                  } overflow-hidden`}
                >
                  <div className={`flex items-center justify-between px-4 py-2.5 ${
                    isSendingTips ? "border-b border-slate-700/50" : "border-b border-slate-700"
                  }`}>
                    <span className={`text-xs font-bold uppercase tracking-wider ${
                      isSendingTips ? "text-stone-500" : "text-yellow-400"
                    }`}>
                      {section.title}
                    </span>
                    {!isSendingTips && (
                      <button
                        onClick={() => handleCopySection(section.title, section.content)}
                        className="flex items-center gap-1.5 rounded-md bg-slate-700 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-stone-300 transition-colors hover:bg-slate-600"
                      >
                        {sectionCopied === section.title ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" />
                            <span className="text-emerald-400">Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copy
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <div className="prose prose-invert prose-sm prose-yellow max-w-none p-4 prose-headings:text-yellow-400 prose-headings:font-bold prose-h2:text-sm prose-h3:text-xs prose-strong:text-white prose-li:text-stone-300 prose-p:text-stone-300 prose-p:leading-relaxed">
                    <ReactMarkdown>{section.content}</ReactMarkdown>
                  </div>
                </div>
              );
            })
          ) : (
            // Fallback if parsing fails
            <div className="prose prose-invert prose-sm prose-yellow max-w-none rounded-xl border border-slate-700 bg-slate-800 p-4 prose-headings:text-yellow-400 prose-headings:font-black prose-h2:text-base prose-h3:text-sm prose-strong:text-white prose-li:text-stone-300 prose-p:text-stone-300 prose-p:leading-relaxed">
              <ReactMarkdown>{script}</ReactMarkdown>
            </div>
          )}

          {/* Regenerate bar */}
          <div className="flex justify-end">
            <button
              onClick={() => generate()}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Regenerate
            </button>
          </div>

          {/* Send the link as follow-up */}
          <div className="rounded-lg border border-purple-500/20 bg-purple-500/5 px-3 py-2.5">
            <div className="mb-2 flex items-start gap-2">
              <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-purple-400" />
              <p className="text-[11px] leading-relaxed text-purple-300">
                Once they reply, send your configurator link so they can design their rack and see pricing. Keep it in Messenger — it&apos;s fully clickable there.
              </p>
            </div>
            <button
              onClick={handleCopyLink}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-purple-500/20 px-3 py-2 text-xs font-bold text-purple-300 transition-colors hover:bg-purple-500/30"
            >
              {linkCopied ? (
                <><Check className="h-3.5 w-3.5 text-emerald-400" /><span className="text-emerald-400">Link Copied!</span></>
              ) : (
                <><Copy className="h-3.5 w-3.5" /> Copy Configurator Link</>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ── OUTPUT: Post generator mode ──────────────────────────── */}
      {mode === "post" && script && (
        <>
          <div className="prose prose-invert prose-sm prose-yellow max-w-none rounded-xl border border-slate-700 bg-slate-800 p-4 prose-headings:text-yellow-400 prose-headings:font-black prose-h2:text-base prose-h3:text-sm prose-strong:text-white prose-li:text-stone-300 prose-p:text-stone-300 prose-p:leading-relaxed">
            <ReactMarkdown>{script}</ReactMarkdown>
          </div>

          {/* ── Shared Action Bar ─────────────────────────────────── */}
          {hasOutput && (
            <div className="space-y-3 rounded-xl border border-slate-700 bg-slate-800/50 p-4">
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleCopy}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-yellow-400 py-2.5 text-xs font-bold uppercase tracking-wider text-gray-950 transition-colors hover:bg-yellow-300"
                >
                  {copied ? (
                    <><Check className="h-3.5 w-3.5" /> Copied!</>
                  ) : (
                    <><Copy className="h-3.5 w-3.5" /> Copy Post</>
                  )}
                </button>

                <button
                  onClick={handleShareFacebook}
                  className="flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-2.5 text-xs font-bold text-blue-400 transition-colors hover:bg-blue-500/20"
                >
                  <Facebook className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Post to Facebook</span>
                  <span className="sm:hidden">Facebook</span>
                </button>

                <button
                  onClick={handleShareNative}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-700 sm:hidden"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  More
                </button>

                <button
                  onClick={() => generate()}
                  disabled={loading}
                  className="hidden items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-700 disabled:opacity-50 sm:flex"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                  New
                </button>
              </div>

              <div className="hidden items-start gap-2 rounded-lg border border-slate-700/50 bg-slate-900/50 px-3 py-2.5 sm:flex">
                <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-500" />
                <p className="text-[11px] leading-relaxed text-stone-500">
                  <span className="font-bold text-stone-400">Desktop tip:</span>{" "}
                  Click &quot;Post to Facebook&quot; — a share dialog opens with your link card. Your post text is also copied to clipboard.
                </p>
              </div>

              <div className={`rounded-lg border px-3 py-2.5 ${
                isFacebook
                  ? "border-purple-500/20 bg-purple-500/5"
                  : "border-blue-500/20 bg-blue-500/5"
              }`}>
                <div className="mb-2 flex items-start gap-2">
                  <Link2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                    isFacebook ? "text-purple-400" : "text-blue-400"
                  }`} />
                  {platform === "google-business" ? (
                    <p className="text-[11px] leading-relaxed text-blue-300">
                      On Google, add a <span className="font-bold text-blue-200">Book</span> button to the post and paste your link there. Attach a real photo of the job.
                    </p>
                  ) : isFacebook ? (
                    <p className="text-[11px] leading-relaxed text-purple-300">
                      When someone <span className="font-bold text-purple-200">DMs you or comments</span>, paste your configurator link in the reply — links are fully clickable inside Messenger.
                    </p>
                  ) : (
                    <p className="text-[11px] leading-relaxed text-blue-300">
                      After posting, paste your link as the <span className="font-bold text-blue-200">first comment</span> — it&apos;s the only place links are clickable on most platforms.
                    </p>
                  )}
                </div>
                <button
                  onClick={handleCopyLink}
                  className={`flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                    isFacebook
                      ? "bg-purple-500/20 text-purple-300 hover:bg-purple-500/30"
                      : "bg-blue-500/20 text-blue-300 hover:bg-blue-500/30"
                  }`}
                >
                  {linkCopied ? (
                    <><Check className="h-3.5 w-3.5 text-emerald-400" /><span className="text-emerald-400">Link Copied!</span></>
                  ) : (
                    <><Copy className="h-3.5 w-3.5" />{isFacebook ? "Copy Link for DM Replies" : platform === "google-business" ? "Copy Link for the Book Button" : "Copy Link for First Comment"}</>
                  )}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* ── Discount Codes Modal ─────────────────────────────── */}
      {showDiscountPanel && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
          onClick={(e) => { if (e.target === e.currentTarget) setShowDiscountPanel(false); }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-700 px-5 py-4">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-yellow-400" />
                <span className="text-sm font-bold text-white">Discount Codes</span>
              </div>
              <button
                onClick={() => setShowDiscountPanel(false)}
                className="rounded-lg p-1.5 text-stone-500 transition-colors hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto p-4">
              <DiscountCodesCard userId={userId} embedded />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
