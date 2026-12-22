"use server";

import { randomBytes } from "node:crypto";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { getBlockedEmailDomain } from "@/lib/disposable-emails";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";

// Handing a business we set up (no owner yet) to its owner: an admin makes a
// one-time link (/rentals/claim/<token>); whoever opens it signed in, or
// creates an account from it, becomes the owner. The link then stops working.

const db = () => getServiceClient();
const BASE = "https://storage-network.app";
const LINK_DAYS = 14;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function requireAdmin(): Promise<void> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Not authenticated");
  const { data } = await db().from("profiles").select("is_admin").eq("id", user.id).single();
  if (!data?.is_admin) throw new Error("Admin access required");
}

/** Admin: a fresh owner link for a business with no owner (replaces any earlier link). */
export async function createOwnerClaimLink(businessId: string): Promise<Result<{ url: string; expiresAt: string }>> {
  await requireAdmin();
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString();
  const { data, error } = await db()
    .from("tote_businesses")
    .update({ owner_claim_token: token, owner_claim_expires_at: expiresAt })
    .eq("id", businessId)
    .is("owner_id", null)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "That business already has an owner, or couldn't be found." };
  return { ok: true, url: `${BASE}/rentals/claim/${token}`, expiresAt };
}

export interface OwnerClaim {
  name: string;
  slug: string;
  /** The business email we have, to fill in the account form */
  email: string | null;
  signedIn: boolean;
  /** Signed in and already running a business (one per account) */
  hasBusiness: boolean;
}

async function claimRow(token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token ?? "")) return null;
  const { data } = await db()
    .from("tote_businesses")
    .select("id, name, slug, contact_email, owner_id, owner_claim_expires_at")
    .eq("owner_claim_token", token)
    .maybeSingle();
  if (!data || data.owner_id || !data.owner_claim_expires_at || new Date(data.owner_claim_expires_at as string).getTime() < Date.now()) return null;
  return data;
}

/** The claim page: which business, and whether the visitor can take it as they are. */
export async function getOwnerClaim(token: string): Promise<OwnerClaim | null> {
  const row = await claimRow(token);
  if (!row) return null;
  const user = await getAuthenticatedUser().catch(() => null);
  const own = user ? (await db().from("tote_businesses").select("id").eq("owner_id", user.id).maybeSingle()).data : null;
  return { name: row.name as string, slug: row.slug as string, email: (row.contact_email as string | null) ?? null, signedIn: !!user, hasBusiness: !!own };
}

/**
 * Take the business. Signed in: it goes on this account. Signed out: an
 * account is made from the name, email and password (then the page signs
 * them in).
 */
export async function claimToteBusiness(token: string, input?: { ownerName?: string; email?: string; password?: string }): Promise<Result<{ email?: string }>> {
  try {
    await enforceActionRateLimit({ action: "tote-owner-claim", limit: 10, window: "1 h", identify: "ip" });
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, error: e.message };
    throw e;
  }
  const row = await claimRow(token);
  if (!row) return { ok: false, error: "This link has expired or was already used. Ask us for a new one." };

  let userId: string;
  let createdEmail: string | undefined;
  const user = await getAuthenticatedUser().catch(() => null);
  if (user) {
    const { data: own } = await db().from("tote_businesses").select("id").eq("owner_id", user.id).maybeSingle();
    if (own) return { ok: false, error: "This account already runs a rental business. Sign out and open the link again to make a new account for this one." };
    userId = user.id;
  } else {
    const ownerName = (input?.ownerName ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    const email = (input?.email ?? "").trim().toLowerCase();
    if (!ownerName) return { ok: false, error: "Enter your name." };
    if (!EMAIL_RE.test(email)) return { ok: false, error: "Enter a valid email." };
    if (!input?.password || input.password.length < 8) return { ok: false, error: "Use a password of at least 8 characters." };
    if (getBlockedEmailDomain(email)) return { ok: false, error: "Please use a real business or personal email address." };
    const { data: auth, error } = await db().auth.admin.createUser({ email, password: input.password, email_confirm: true });
    if (error || !auth.user) {
      if (error?.message?.includes("already been registered")) return { ok: false, error: "An account with this email already exists. Sign in, then open this link again." };
      return { ok: false, error: "We couldn't create your account. Please try again." };
    }
    userId = auth.user.id;
    createdEmail = email;
    const [first, ...rest] = ownerName.split(" ");
    const { error: pErr } = await db()
      .from("profiles")
      .upsert({ id: userId, first_name: first, last_name: rest.join(" "), business_name: row.name as string, is_tote_business: true });
    if (pErr) {
      await db().auth.admin.deleteUser(userId);
      return { ok: false, error: "We couldn't create your account. Please try again." };
    }
  }

  // Only if the link is still good and nobody took it first
  const { data, error } = await db()
    .from("tote_businesses")
    .update({ owner_id: userId, owner_claim_token: null, owner_claim_expires_at: null, updated_at: new Date().toISOString() })
    .eq("id", row.id as string)
    .eq("owner_claim_token", token)
    .is("owner_id", null)
    .select("id");
  if (error || !data?.length) {
    if (createdEmail) await db().auth.admin.deleteUser(userId);
    return { ok: false, error: "This link has expired or was already used. Ask us for a new one." };
  }
  if (user) await db().from("profiles").update({ is_tote_business: true }).eq("id", userId);
  return { ok: true, ...(createdEmail ? { email: createdEmail } : {}) };
}
