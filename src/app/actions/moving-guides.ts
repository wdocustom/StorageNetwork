"use server";

import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { getBlockedEmailDomain } from "@/lib/disposable-emails";
import { captureLead, type LeadResult } from "@/lib/server/moving-guide-leads";
import { isHomeSize, toteEstimate } from "@/lib/moving-guides";

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** The lead form on a moving guide. */
export async function submitGuideLead(input: {
  email: string;
  zip: string;
  name?: string;
  phone?: string;
  moveDate?: string;
  homeSize?: string;
  garage?: boolean;
  heavy?: boolean;
  guideId?: string;
  path?: string;
  website?: string;
}): Promise<{ ok: true; result: LeadResult } | { ok: false; error: string }> {
  // Bots fill in the hidden field: pretend it worked
  if ((input.website ?? "").trim()) return { ok: true, result: { covered: false, city: null, nearest: null } };
  try {
    await enforceActionRateLimit({ action: "guide-lead", limit: 6, window: "1 h", identify: "ip" });
  } catch (err) {
    if (err instanceof RateLimitError) return { ok: false, error: err.message };
    throw err;
  }
  const email = (input.email ?? "").trim().toLowerCase();
  const zip = (input.zip ?? "").trim();
  if (!EMAIL_RE.test(email) || email.length > 200) return { ok: false, error: "Enter a valid email." };
  if (getBlockedEmailDomain(email)) return { ok: false, error: "Use a permanent email address." };
  if (!/^\d{5}$/.test(zip)) return { ok: false, error: "Enter your 5-digit ZIP code." };
  let moveDate: string | null = null;
  if (input.moveDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.moveDate)) return { ok: false, error: "Pick a valid move date." };
    const t = Date.parse(`${input.moveDate}T12:00:00Z`);
    if (!Number.isFinite(t) || t < Date.now() - 86400000 || t > Date.now() + 400 * 86400000) return { ok: false, error: "Pick a move date in the next year." };
    moveDate = input.moveDate;
  }
  const homeSize = isHomeSize(input.homeSize) ? input.homeSize : null;
  const guideId = input.guideId && /^[0-9a-f-]{36}$/.test(input.guideId) ? input.guideId : null;
  try {
    const result = await captureLead({
      email,
      zip,
      name: (input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || undefined,
      phone: (input.phone ?? "").trim().slice(0, 30) || undefined,
      moveDate,
      homeSize,
      totes: homeSize ? toteEstimate(homeSize, { garage: !!input.garage, heavy: !!input.heavy }) : null,
      guideId,
      path: typeof input.path === "string" && input.path.startsWith("/") ? input.path : null,
    });
    return { ok: true, result };
  } catch (err) {
    console.error("[guide-leads] capture failed:", err);
    return { ok: false, error: "Couldn't send that. Please try again." };
  }
}
