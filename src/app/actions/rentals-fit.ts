"use server";

import { getServiceClient } from "@/lib/supabase-server";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { cleanAnswers, parseStage, STAGE_CHOICES } from "@/lib/rentals-fit";
import { escapeHtml } from "@/lib/emails/giftTemplates";

// /rentals/fit: record each completed check, and the Stage 3B "talk to us
// about partnering" form (saved and emailed to support).

type Result = { ok: true } | { ok: false; error: string };
type Utm = { source?: string; medium?: string; campaign?: string };

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "") || null;
const utmCols = (u: Utm | undefined) => ({
  utm_source: clip(u?.source, 100),
  utm_medium: clip(u?.medium, 100),
  utm_campaign: clip(u?.campaign, 100),
});

async function limited(action: string, limit: number): Promise<string | null> {
  try {
    await enforceActionRateLimit({ action, limit, window: "1 h", identify: "ip" });
    return null;
  } catch (err) {
    if (err instanceof RateLimitError) return err.message;
    throw err;
  }
}

/** The answers and the stage they landed in. Best effort: never blocks the result. */
export async function recordFitCheck(stage: string, answers: unknown, utm?: Utm): Promise<void> {
  const s = parseStage(stage);
  if (!s || (await limited("rentals-fit-check", 30))) return;
  const { error } = await getServiceClient()
    .from("rentals_fit_responses")
    .insert({ stage: s, answers: cleanAnswers(answers), kind: "check", ...utmCols(utm) });
  if (error) console.error("[RentalsFit] record failed:", error.message);
}

export interface PartnerInquiry {
  name: string;
  email: string;
  phone?: string;
  business?: string;
  website?: string;
  locations?: string;
  message?: string;
}

export async function sendPartnerInquiry(stage: string, answers: unknown, input: PartnerInquiry, utm?: Utm): Promise<Result> {
  const limit = await limited("rentals-fit-partner", 5);
  if (limit) return { ok: false, error: limit };
  const name = clip(input?.name, 120);
  const email = clip(input?.email, 200)?.toLowerCase() ?? null;
  if (!name) return { ok: false, error: "Add your name." };
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Add an email we can reply to." };
  const s = parseStage(stage) ?? "3-network";
  const clean = cleanAnswers(answers);
  const row = {
    stage: s,
    answers: clean,
    kind: "partner",
    name,
    email,
    phone: clip(input.phone, 40),
    business: clip(input.business, 160),
    website: clip(input.website, 300),
    locations: clip(input.locations, 120),
    message: clip(input.message, 2000),
    ...utmCols(utm),
  };
  const { error } = await getServiceClient().from("rentals_fit_responses").insert(row);
  if (error) {
    console.error("[RentalsFit] partner inquiry failed:", error.message);
    return { ok: false, error: "That didn't go through. Please try again." };
  }
  const { sendTransactionalEmail } = await import("@/lib/email");
  const line = (k: string, v: string | null) => (v ? `<tr><td style="padding:4px 12px 4px 0;color:#64748b;">${k}</td><td>${escapeHtml(v)}</td></tr>` : "");
  await sendTransactionalEmail({
    to: "support@storage-network.app",
    replyTo: email,
    subject: `Partnering inquiry: ${row.business ?? name}`,
    html: `<p><strong>${escapeHtml(name)}</strong> asked to talk about partnering, from the operator page (${escapeHtml(STAGE_CHOICES.find((c) => c.stage === s)?.title ?? s)}).</p>
<table>${line("Email", email)}${line("Phone", row.phone)}${line("Business", row.business)}${line("Website", row.website)}${line("Locations or buyers", row.locations)}${line("Message", row.message)}${line("Answers", Object.entries(clean).map(([k, v]) => `${k}: ${v}`).join(", ") || null)}${line("Source", row.utm_source)}</table>
<p>Reply to this email to reach them.</p>`,
  }).catch((e) => console.error("[RentalsFit] partner email failed:", e));
  return { ok: true };
}
