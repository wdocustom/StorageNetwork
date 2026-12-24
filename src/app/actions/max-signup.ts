"use server";

import { claimServiceZips } from "@/lib/server/tote-zip-claims";

import { getServiceClient } from "@/lib/supabase-server";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { maxClientFields, maxClientSlug, type MaxClientFieldsInput } from "@/lib/max-clients";
import { maxClientCheckoutUrl } from "@/lib/server/max-client-checkout";

// /max: a tote rental business with its own website signs up for MAX
// Marketing on its own ($179/month). Creates (or, for a returning email that
// never finished paying, updates) the outside-client row, then opens Stripe
// Checkout. Nothing runs until they pay: the webhook turns them on, sends
// their leads page and tells support (src/lib/server/tote-business-billing.ts).

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type Utm = { source?: string; medium?: string; campaign?: string };
const db = () => getServiceClient();

export async function startMaxSignup(input: MaxClientFieldsInput, utm?: Utm, packToken?: string | null): Promise<Result<{ url: string }>> {
  try {
    await enforceActionRateLimit({ action: "max-signup", limit: 6, window: "1 h", identify: "ip" });
  } catch (err) {
    if (err instanceof RateLimitError) return { ok: false, error: err.message };
    throw err;
  }
  const clean = maxClientFields(input, { requireWebsite: true });
  if (!clean.ok) return clean;
  const f = clean.fields;
  const source = [utm?.source, utm?.medium, utm?.campaign].map((x) => (x ?? "").trim().slice(0, 60)).filter(Boolean).join(" / ");
  const note = `Signed up at storage-network.app/max${source ? ` (from ${source})` : ""}.`;

  // One client per email: finish an earlier sign-up instead of starting another.
  const { data: existing } = await db()
    .from("tote_businesses")
    .select("id, max_marketing_status, max_comped, stripe_customer_id, max_link_token, max_client_notes")
    .eq("max_only", true)
    .ilike("contact_email", f.contact_email as string)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let row: { id: string; stripe_customer_id: string | null; max_link_token: string; max_marketing_status: string | null } | null = null;
  if (existing) {
    const s = existing.max_marketing_status as string;
    if (existing.max_comped || s === "active" || s === "trialing") {
      return { ok: false, error: "You're already signed up. Your leads page link is in your email; reply to it if you can't find it." };
    }
    if (s === "past_due") return { ok: false, error: "Your last payment didn't go through. Open your leads page from our email and use Update card." };
    const { error } = await db()
      .from("tote_businesses")
      .update({ ...f, max_client_notes: existing.max_client_notes ?? note, updated_at: new Date().toISOString() })
      .eq("id", existing.id as string)
      .eq("max_only", true);
    if (error) {
      console.error("[max-signup] update failed:", error.message);
      return { ok: false, error: "That didn't go through. Please try again." };
    }
    row = {
      id: existing.id as string,
      stripe_customer_id: (existing.stripe_customer_id as string) ?? null,
      max_link_token: existing.max_link_token as string,
      max_marketing_status: (existing.max_marketing_status as string) ?? null,
    };
  } else {
    for (let attempt = 0; attempt < 4 && !row; attempt++) {
      const slug = maxClientSlug(f.name as string, attempt ? Math.random().toString(36).slice(2, 6) : "");
      const { data, error } = await db()
        .from("tote_businesses")
        .insert({ ...f, slug, owner_id: null, status: "draft", max_only: true, max_comped: false, max_marketing_status: "none", max_client_notes: note })
        .select("id, max_link_token")
        .single();
      if (data) row = { id: data.id as string, stripe_customer_id: null, max_link_token: data.max_link_token as string, max_marketing_status: "none" };
      else if (error?.code !== "23505") {
        console.error("[max-signup] insert failed:", error?.message);
        return { ok: false, error: "That didn't go through. Please try again." };
      }
    }
    if (!row) return { ok: false, error: "That didn't go through. Try a slightly different business name." };
  }

  // Their lead pack is tied to them once they pay (src/lib/server/tote-business-billing.ts)
  const pack = packToken && /^[A-Za-z0-9_-]{16,64}$/.test(packToken) ? packToken : null;
  if (pack) await db().from("tote_businesses").update({ prefilled: { packToken: pack } }).eq("id", row.id);

  // Their radius minus ZIPs another business already serves
  await claimServiceZips(row.id, "max", f.service_zips as string[]).catch((e) => console.error("[max-signup] zip claim failed:", e));

  const { getAppUrl } = await import("@/lib/url-helper");
  const url = await maxClientCheckoutUrl({ ...row, contact_email: f.contact_email as string }, `${getAppUrl()}/max?canceled=1${pack ? `&pack=${pack}` : ""}#start`).catch((e) => {
    console.error("[max-signup] checkout failed:", e);
    return null;
  });
  if (!url) return { ok: false, error: "Couldn't open checkout. Please try again." };
  return { ok: true, url };
}
