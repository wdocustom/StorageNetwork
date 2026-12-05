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

export function signStorefrontPreview(businessId: string): string {
  return createHmac("sha256", secret()).update(`storefront-preview:${businessId}`).digest("base64url").slice(0, 24);
}

export function isStorefrontPreview(businessId: string, key: unknown): boolean {
  if (typeof key !== "string" || !key) return false;
  const expected = Buffer.from(signStorefrontPreview(businessId));
  const given = Buffer.from(key);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
