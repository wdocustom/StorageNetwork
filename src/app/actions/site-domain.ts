"use server";

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { RateLimitError, enforceActionRateLimit } from "@/lib/server/action-rate-limit";
import { checkDomain, domainFor, domainSignIn, domainsOn, lookUpDomain, mayUseDomain, startDomain, stopDomain, type DomainLookup, type DomainSignIn } from "@/lib/server/site-domains";
import type { SiteDomain } from "@/lib/site-domain";
import type { ToteBusinessPlan } from "@/lib/tote-business";

// The owner's side of their own domain (src/lib/site-domain.ts).

type Fail = { ok: false; error: string };
type DomainResult = { ok: true; domain: SiteDomain } | Fail;

const NOT_YOURS: Fail = { ok: false, error: "Sign in to your rental business account." };

async function mine(): Promise<{ id: string; slug: string } | null> {
  if (!domainsOn()) return null;
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data } = await getServiceClient().from("tote_businesses").select("id, slug, plan, max_marketing_status, max_only").eq("owner_id", user.id).maybeSingle();
  if (!data || !mayUseDomain(data as { plan: ToteBusinessPlan; max_marketing_status: string | null; max_only: boolean | null })) return null;
  return { id: data.id as string, slug: data.slug as string };
}

async function tooMany(action: string, limit: number): Promise<Fail | null> {
  try {
    await enforceActionRateLimit({ action, limit, window: "1 h", identify: "user-or-ip" });
    return null;
  } catch (err) {
    if (err instanceof RateLimitError) return { ok: false, error: err.message };
    throw err;
  }
}

/** Null when it isn't offered: not turned on yet, or not on their plan */
export async function getMySiteDomain(): Promise<{ domain: SiteDomain | null } | null> {
  const b = await mine();
  return b && { domain: await domainFor(b.id) };
}

export async function findMySiteDomain(input: string): Promise<{ ok: true; found: DomainLookup } | Fail> {
  if (!(await mine())) return NOT_YOURS;
  return (await tooMany("site-domain-find", 30)) ?? lookUpDomain(String(input ?? "").slice(0, 200));
}

export async function connectMySiteDomain(input: string, use: "main" | "book"): Promise<DomainResult> {
  const b = await mine();
  if (!b) return NOT_YOURS;
  return (await tooMany("site-domain-connect", 10)) ?? startDomain(b, String(input ?? "").slice(0, 200), use === "book" ? "book" : "main");
}

/** The sign-in link (or settings page) at the company that manages their domain */
export async function getMyDomainSignIn(): Promise<DomainSignIn | null> {
  const b = await mine();
  return b && !(await tooMany("site-domain-sign-in", 60)) ? domainSignIn(b.id) : null;
}

export async function checkMySiteDomain(): Promise<DomainResult> {
  const b = await mine();
  if (!b) return NOT_YOURS;
  const limited = await tooMany("site-domain-check", 240);
  if (limited) return limited;
  const domain = await checkDomain(b.id);
  return domain ? { ok: true, domain } : { ok: false, error: "Add your domain first." };
}

export async function removeMySiteDomain(): Promise<{ ok: true } | Fail> {
  const b = await mine();
  if (!b) return NOT_YOURS;
  await stopDomain(b.id);
  return { ok: true };
}
