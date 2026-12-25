import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getAppUrl } from "@/lib/url-helper";
import { optedOutEmails } from "@/lib/server/marketing-optouts";
import { sendDesignSaleEmail, type DesignSaleEmail } from "@/lib/emails/designSaleTemplates";
import {
  TOTE_PLAN_FLASH_SALE,
  TOTE_PLAN_ID,
  TOTE_PLAN_MINI,
  decodeTotePlanDesign,
  planFlashSaleOn,
  totePlanDesignHref,
} from "@/lib/tote-plans";

// ═══════════════════════════════════════════════════════════════════════════
// Flash-sale email to design leads: everyone who used "email me my design"
// (plan_design_leads) and hasn't bought tote rack plans (27-gal or Mini).
// Their newest saved design at the sale price. One email per person per
// sale (plan_buyer_campaigns), and only while the sale runs: after it ends
// the job sends nothing. Run hourly by /api/cron/design-lead-sale.
// ═══════════════════════════════════════════════════════════════════════════

/** One campaign per sale: a later sale with a new `code` emails again. */
export const DESIGN_SALE_CAMPAIGN = `design_lead_sale_${TOTE_PLAN_FLASH_SALE.code}_${TOTE_PLAN_FLASH_SALE.endsAt.slice(0, 10)}`;

export interface DesignSaleRecipient {
  email: string;
  email_data: Omit<DesignSaleEmail, "sendId">;
}

interface LeadRow {
  email: string;
  design: string;
  design_name: string | null;
  created_at: string;
}

/** Who gets the email now, and what it says. Nothing is sent. */
export async function designSaleRecipients(db: SupabaseClient): Promise<DesignSaleRecipient[]> {
  const [leads, buyers, already] = await Promise.all([
    db.from("plan_design_leads").select("email, design, design_name, created_at").order("created_at", { ascending: false }).limit(5000),
    db.from("public_plan_purchases").select("email").in("plan_id", [TOTE_PLAN_ID, TOTE_PLAN_MINI.id]).limit(20000),
    db.from("plan_buyer_campaigns").select("email").eq("campaign", DESIGN_SALE_CAMPAIGN).limit(20000),
  ]);
  for (const r of [leads, buyers, already]) if (r.error) throw new Error(r.error.message);

  const skip = new Set<string>([...(buyers.data ?? []), ...(already.data ?? [])].map((r) => String(r.email).toLowerCase()));
  for (const e of await optedOutEmails(db, (leads.data ?? []).map((l) => l.email))) skip.add(e);
  const out = new Map<string, DesignSaleRecipient>();
  // Newest first: the first design that still opens is the one they get.
  for (const l of (leads.data ?? []) as LeadRow[]) {
    const email = String(l.email ?? "").trim().toLowerCase();
    if (!email || skip.has(email) || out.has(email)) continue;
    const design = decodeTotePlanDesign(l.design, l.design_name);
    if (!design) continue;
    out.set(email, {
      email,
      email_data: { design, link: `${getAppUrl()}${totePlanDesignHref(design, "design_sale")}` },
    });
  }
  return [...out.values()];
}

export interface DesignSaleResult {
  saleOn: boolean;
  eligible: number;
  sent: number;
  errors: string[];
}

export async function processDesignLeadSale(
  db: SupabaseClient,
  send: typeof sendDesignSaleEmail = sendDesignSaleEmail,
  now = Date.now(),
  pause = 600,
): Promise<DesignSaleResult> {
  if (!planFlashSaleOn(now)) return { saleOn: false, eligible: 0, sent: 0, errors: [] };
  const recipients = await designSaleRecipients(db);
  const result: DesignSaleResult = { saleOn: true, eligible: recipients.length, sent: 0, errors: [] };
  for (const r of recipients) {
    // Claim first: a concurrent run can't email the same person twice.
    const sendId = crypto.randomUUID();
    const { error: claimError } = await db.from("plan_buyer_campaigns").insert({ id: sendId, email: r.email, campaign: DESIGN_SALE_CAMPAIGN });
    if (claimError) continue;
    const sent = await send(r.email, { ...r.email_data, sendId }).catch((err) => ({ success: false, error: err instanceof Error ? err.message : String(err) }));
    if (sent.success) result.sent++;
    else {
      // Release the claim so the next run retries (while the sale lasts).
      await db.from("plan_buyer_campaigns").delete().eq("email", r.email).eq("campaign", DESIGN_SALE_CAMPAIGN);
      result.errors.push(`${r.email}: ${sent.error ?? "send failed"}`);
    }
    if (pause) await new Promise((res) => setTimeout(res, pause)); // stay under the email rate limit
  }
  console.log("[DesignLeadSale]", { eligible: result.eligible, sent: result.sent, errors: result.errors.length });
  return result;
}
