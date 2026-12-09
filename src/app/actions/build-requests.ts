"use server";

import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { createBuildRequest, findBuilders, loadBuildInvite } from "@/lib/server/build-requests";
import { loadDesign } from "@/lib/server/design-unlock";
import { BuildRequestSchema, sentNote, type BuildRequestInput, type BuilderCard } from "@/lib/structures/build-requests";
import { parseSpec } from "@/lib/structures/spec";
import { RUN_CONFLICT_ERROR, settledSpec } from "@/lib/structures/settle";
import { getServiceClient } from "@/lib/supabase-server";

// ═══════════════════════════════════════════════════════════════════════════
// Getting a shed or coop design built: the homeowner's side
//
//   findBuildersNear     builders on the network near a ZIP
//   sendBuildRequest     send the design to one of them, or to someone the
//                        homeowner knows (who is invited to join)
//   buildInvitePrefill   the join page, opened from an invitation
//
// Public (no account): rate-limited by IP, a honeypot field, and caps in
// lib/server/build-requests on how often one person sends or is invited.
// ═══════════════════════════════════════════════════════════════════════════

type Fail = { ok: false; error: string };

async function limited(action: string, limit: number, window: "60 s" | "1 h"): Promise<Fail | null> {
  try {
    await enforceActionRateLimit({ action, limit, window, identify: "ip" });
    return null;
  } catch (err) {
    if (err instanceof RateLimitError) return { ok: false, error: err.message };
    throw err;
  }
}

export async function findBuildersNear(zip: string): Promise<{ ok: true; builders: BuilderCard[] } | Fail> {
  const stop = await limited("build-search", 20, "60 s");
  if (stop) return stop;
  const builders = await findBuilders(String(zip ?? "").slice(0, 10));
  return builders ? { ok: true, builders } : { ok: false, error: "Enter a 5-digit ZIP code." };
}

export async function sendBuildRequest(
  input: BuildRequestInput & {
    /** The design as it is in the designer (before the $29 unlock) */
    spec?: unknown;
    /** Or the unlocked design's token (after it) */
    designToken?: string | null;
    /** Honeypot: people never fill it */
    website?: string;
  },
): Promise<{ ok: true; note: string } | Fail> {
  // A bot filled the hidden field: say it went, send nothing
  if (input.website) return { ok: true, note: "Sent." };
  const stop = await limited("build-request", 6, "1 h");
  if (stop) return stop;

  const parsed = BuildRequestSchema.safeParse({ homeowner: input.homeowner, to: input.to, message: input.message });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };

  let design: { id: string; token: string } | null = null;
  let spec;
  if (input.designToken) {
    const unlocked = await loadDesign(input.designToken);
    if (!unlocked?.paid) return { ok: false, error: "That design wasn't found." };
    const { data } = await getServiceClient().from("structure_designs").select("id").eq("token", unlocked.token).maybeSingle();
    design = data ? { id: data.id as string, token: unlocked.token } : null;
    spec = unlocked.spec;
  } else {
    const read = parseSpec(input.spec);
    if (!read) return { ok: false, error: "The design couldn't be read. Reload the page and try again." };
    spec = settledSpec(read);
    if (!spec) return { ok: false, error: RUN_CONFLICT_ERROR };
  }

  const r = await createBuildRequest({ spec, design, homeowner: parsed.data.homeowner, to: parsed.data.to, message: parsed.data.message });
  return r.ok ? { ok: true, note: sentNote({ kind: r.to }, r.builderName) } : r;
}

/** For the join page opened from an invitation: who's invited, and whose design */
export async function buildInvitePrefill(token: string): Promise<{
  builderName: string | null;
  builderEmail: string | null;
  homeownerName: string;
  designName: string;
  kind: "shed" | "coop";
} | null> {
  const invite = await loadBuildInvite(String(token ?? ""));
  if (!invite || invite.joined) return null;
  return {
    builderName: invite.builderName,
    builderEmail: invite.builderEmail,
    homeownerName: invite.homeownerName.split(/\s+/)[0] ?? invite.homeownerName,
    designName: invite.name,
    kind: invite.spec.kind === "coop" ? "coop" : "shed",
  };
}
