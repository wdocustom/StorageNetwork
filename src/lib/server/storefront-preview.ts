// ═══════════════════════════════════════════════════════════════════════════
// Storefront preview keys
//
// The dashboard's Preview button opens the business's own site with
// ?preview=<key>, where the key is an HMAC of the business id. With a valid
// key the storefront renders even while the site is a draft (or billing
// isn't set up yet), on any host or device, signed in or not: preview never
// depends on Go live. Only the dashboard (after its owner check) signs keys.
//
// Not a "use server" module: signing must never be callable from a browser.
// ═══════════════════════════════════════════════════════════════════════════

import "server-only";
import { createHmac, timingSafeEqual } from "crypto";

function secret(): string {
  const s = process.env.REQUEST_LINK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!s) throw new Error("No secret configured for preview links.");
  return s;
}

const sign = (purpose: string, businessId: string) => createHmac("sha256", secret()).update(`${purpose}:${businessId}`).digest("base64url").slice(0, 24);

function matches(expectedKey: string, key: unknown): boolean {
  if (typeof key !== "string" || !key) return false;
  const expected = Buffer.from(expectedKey);
  const given = Buffer.from(key);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export const signStorefrontPreview = (businessId: string): string => sign("storefront-preview", businessId);
export const isStorefrontPreview = (businessId: string, key: unknown): boolean => matches(signStorefrontPreview(businessId), key);

/** A link anyone can open to see the site, live or not (it stays good after going live). */
export const storefrontPreviewUrl = (appUrl: string, b: { id: string; slug: string }): string => `${appUrl}/t/${b.slug}?preview=${signStorefrontPreview(b.id)}`;

/** The unsubscribe link in setup emails (/api/unsubscribe-setup) */
export const signSetupUnsubscribe = (businessId: string): string => sign("setup-emails-off", businessId);
export const isSetupUnsubscribe = (businessId: string, key: unknown): boolean => matches(signSetupUnsubscribe(businessId), key);
