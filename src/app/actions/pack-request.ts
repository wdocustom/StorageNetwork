"use server";

import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { publicSite, type PackOutcome } from "@/lib/pack-entry";
import { askForPack, readSiteFacts, type PackAsk } from "@/lib/server/pack-requests";
import { readSnapshots, type SnapshotImage } from "@/lib/server/lead-research";
import type { SnapshotFacts } from "@/lib/lead-research";

// The free lead pack form on /rentals. Open to anyone, so both steps are
// limited per visitor, and requests are capped per day (lib/server/pack-requests).

type Read = { ok: true; facts: SnapshotFacts } | { ok: false; error: string };

async function limited(action: string, limit: number, window: "1 h" | "1 d"): Promise<string | null> {
  try {
    await enforceActionRateLimit({ action, limit, window, identify: "ip" });
    return null;
  } catch (err) {
    if (err instanceof RateLimitError) return err.message;
    throw err;
  }
}

/** Step 1: their name and area, off their website */
export async function readPackSite(website: string): Promise<Read> {
  const url = publicSite(String(website ?? ""));
  if (!url) return { ok: false, error: "That doesn't look like a website. Try it like yourtotes.com." };
  const limit = await limited("pack-read", 15, "1 h");
  if (limit) return { ok: false, error: limit };
  try {
    return { ok: true, facts: await readSiteFacts(url) };
  } catch (err) {
    console.error("[pack-request] read:", err instanceof Error ? err.message : err);
    // They can type the rest
    return { ok: true, facts: { name: "", website: url, area: "", instagram: null, phone: null, color: null, packages: [], highlights: [] } };
  }
}

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

/** Step 1, the other way: off 1 to 3 screenshots */
export async function readPackShots(images: SnapshotImage[]): Promise<Read> {
  const clean = (Array.isArray(images) ? images : []).filter((i) => i && IMAGE_TYPES.has(i.mime) && typeof i.data === "string" && i.data.length > 100 && i.data.length < 3_000_000).slice(0, 3);
  if (!clean.length) return { ok: false, error: "Add a screenshot (PNG, JPG or WebP)." };
  const limit = await limited("pack-read", 15, "1 h");
  if (limit) return { ok: false, error: limit };
  try {
    const facts = await readSnapshots(clean);
    if (facts) return { ok: true, facts };
    return { ok: false, error: "We couldn't find a business name in that. Try one that shows the top of your profile or website." };
  } catch (err) {
    console.error("[pack-request] shots:", err instanceof Error ? err.message : err);
    return { ok: false, error: "We couldn't read that screenshot. Try again, or type your details." };
  }
}

/** Step 2: build it and email the link */
export async function requestLeadPack(ask: PackAsk): Promise<PackOutcome> {
  const limit = await limited("pack-request", 6, "1 d");
  if (limit) return { state: "error", error: limit };
  try {
    return await askForPack({
      name: String(ask?.name ?? ""),
      area: String(ask?.area ?? ""),
      email: String(ask?.email ?? ""),
      website: ask?.website ? publicSite(String(ask.website)) : null,
      instagram: ask?.instagram ? String(ask.instagram) : null,
      shown: ask?.shown,
    });
  } catch (err) {
    console.error("[pack-request]", err instanceof Error ? err.message : err);
    return { state: "error", error: "That didn't go through. Try again in a minute." };
  }
}
