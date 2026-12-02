"use server";

// ═══════════════════════════════════════════════════════════════════════════
// Partner inventory gifts — partners give a customer Smart Inventory for
// racks the customer already has (built themselves, bought elsewhere),
// free, with no job, quote or receipt.
//
// The racks are ordinary inventory_racks under the customer's email (so they
// link with any racks the customer gets later), tagged to the partner
// (installer_id, so the rack page shows them) with source 'partner'.
// Partners only (profiles.is_partner; admins too).
// ═══════════════════════════════════════════════════════════════════════════

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { DIY_RACK_LIMITS } from "@/lib/diy-inventory";
import { escapeHtml } from "@/lib/emails/giftTemplates";

export interface GiftRackInput {
  cols: number;
  rows: number;
  hasWheels?: boolean;
}

export interface GivenRack {
  token: string;
  label: string;
  cols: number;
  rows: number;
  customerName: string | null;
  customerEmail: string | null;
  createdAt: string;
}

/** Racks one gift can hold */
const MAX_RACKS_PER_GIFT = 10;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

type Giver = { id: string; email: string | null; name: string };

async function requirePartner(): Promise<Giver | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data: profile } = await getServiceClient()
    .from("profiles")
    .select("is_partner, is_admin, email, business_name, first_name, last_name")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile || (profile.is_partner !== true && profile.is_admin !== true)) return null;
  const name =
    (profile.business_name as string) ||
    [profile.first_name, profile.last_name].filter(Boolean).join(" ") ||
    "Storage Network";
  return { id: user.id, email: ((profile.email as string) || user.email || "").toLowerCase() || null, name };
}

/** Give a customer Smart Inventory for their existing racks, and email them the links. */
export async function giveRackInventory(input: {
  customerName: string;
  customerEmail: string;
  racks: GiftRackInput[];
}): Promise<{ ok: true; racks: GivenRack[]; emailed: boolean } | { ok: false; error: string }> {
  const giver = await requirePartner();
  if (!giver) return { ok: false, error: "Only partners can give inventory access." };

  try {
    await enforceActionRateLimit({ action: "partner-inventory-gift", limit: 20, window: "1 h", identify: "user-or-ip" });
  } catch (err) {
    if (err instanceof RateLimitError) return { ok: false, error: err.message };
    throw err;
  }

  const customerName = (input.customerName ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const customerEmail = (input.customerEmail ?? "").trim().toLowerCase();
  if (!customerName) return { ok: false, error: "Enter the customer's name." };
  if (!EMAIL_RE.test(customerEmail) || customerEmail.length > 200) return { ok: false, error: "Enter a valid email for the customer." };

  const racks = Array.isArray(input.racks) ? input.racks : [];
  if (racks.length < 1 || racks.length > MAX_RACKS_PER_GIFT) {
    return { ok: false, error: `Add between 1 and ${MAX_RACKS_PER_GIFT} racks.` };
  }
  const L = DIY_RACK_LIMITS;
  const sizes = racks.map((r) => ({ cols: Math.round(Number(r.cols)), rows: Math.round(Number(r.rows)), hasWheels: r.hasWheels === true }));
  if (sizes.some((s) => !(s.cols >= L.minCols && s.cols <= L.maxCols && s.rows >= L.minRows && s.rows <= L.maxRows))) {
    return { ok: false, error: `Racks can be ${L.minCols}–${L.maxCols} totes wide and ${L.minRows}–${L.maxRows} tall.` };
  }

  const db = getServiceClient();
  const { count } = await db
    .from("inventory_racks")
    .select("id", { count: "exact", head: true })
    .eq("customer_email", customerEmail);
  const existing = count ?? 0;
  // The per-customer cap doesn't apply to a partner's own email: partners
  // can already have racks of their own (demos, their shop) under it.
  const ownEmail = !!giver.email && customerEmail === giver.email;
  if (!ownEmail && existing + sizes.length > L.maxRacks) {
    return { ok: false, error: `This customer can have up to ${L.maxRacks} racks (they have ${existing}).` };
  }

  // Labels continue the customer's numbering: "My Storage Rack" for a first
  // and only rack, else "Rack 3", "Rack 4"…
  const label = (i: number) => (existing === 0 && sizes.length === 1 ? "My Storage Rack" : `Rack ${existing + i + 1}`);
  const { data, error } = await db
    .from("inventory_racks")
    .insert(
      sizes.map((s, i) => ({
        installer_id: giver.id,
        customer_name: customerName,
        customer_email: customerEmail,
        label: label(i),
        cols: s.cols,
        rows: s.rows,
        has_wheels: s.hasWheels,
        top_type: "none",
        layout: "standard",
        source: "partner",
      })),
    )
    .select("access_token, label, cols, rows, customer_name, customer_email, created_at");
  if (error || !data) {
    console.error("[PartnerInventoryGift] insert failed:", error?.message);
    return { ok: false, error: "We couldn't create the inventory. Please try again." };
  }

  const given = data.map(toGivenRack);
  const emailed = await emailGift(giver, customerName, customerEmail, given).catch((err: unknown) => {
    console.error("[PartnerInventoryGift] email failed:", err);
    return false;
  });
  return { ok: true, racks: given, emailed };
}

/** The partner's most recent gifts (newest first). */
export async function listGivenRackInventory(): Promise<GivenRack[]> {
  const giver = await requirePartner();
  if (!giver) return [];
  const { data } = await getServiceClient()
    .from("inventory_racks")
    .select("access_token, label, cols, rows, customer_name, customer_email, created_at")
    .eq("installer_id", giver.id)
    .eq("source", "partner")
    .order("created_at", { ascending: false })
    .limit(25);
  return (data ?? []).map(toGivenRack);
}

function toGivenRack(r: Record<string, unknown>): GivenRack {
  return {
    token: r.access_token as string,
    label: r.label as string,
    cols: r.cols as number,
    rows: r.rows as number,
    customerName: (r.customer_name as string | null) ?? null,
    customerEmail: (r.customer_email as string | null) ?? null,
    createdAt: r.created_at as string,
  };
}

async function emailGift(giver: Giver, customerName: string, customerEmail: string, racks: GivenRack[]): Promise<boolean> {
  const { getAppUrl } = await import("@/lib/url-helper");
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const app = getAppUrl();
  const from = escapeHtml(giver.name);
  const rackRows = racks
    .map(
      (r) => `
      <tr style="border-top:1px solid #1e293b;">
        <td style="padding:10px 0;color:#e2e8f0;font-weight:700;">${escapeHtml(r.label)} <span style="color:#94a3b8;font-weight:400;">(${r.cols}&times;${r.rows})</span></td>
        <td style="padding:10px 0;text-align:right;"><a href="${app}/rack/${r.token}" style="color:#facc15;font-weight:700;text-decoration:none;">Open &rarr;</a></td>
      </tr>`,
    )
    .join("");
  const html = emailShell(
    "Your Tote Inventory Is Ready",
    `
    <p style="margin:0 0 16px;color:#e2e8f0;font-size:16px;">Hi ${escapeHtml(customerName)},</p>
    <p style="margin:0 0 24px;color:#94a3b8;font-size:15px;">
      <strong style="color:#facc15;">${from}</strong> set up a free digital inventory for your storage ${racks.length === 1 ? "rack" : "racks"}.
      Snap a photo of a tote and our AI lists what&rsquo;s inside, then search to find anything in seconds.
    </p>
    <div style="background-color:#0f172a;border:1px solid #334155;border-radius:12px;padding:8px 20px;margin-bottom:24px;">
      <table style="width:100%;font-size:14px;">${rackRows}</table>
    </div>
    <div style="text-align:center;margin:24px 0;">
      <a href="${app}/rack/${racks[0].token}" style="display:inline-block;background-color:#facc15;color:#1e293b;padding:14px 36px;border-radius:10px;text-decoration:none;font-weight:700;font-size:14px;text-transform:uppercase;letter-spacing:0.5px;">
        Open My Inventory &rarr;
      </a>
    </div>
    <p style="margin:0;color:#475569;font-size:12px;text-align:center;font-style:italic;">
      Bookmark this email. Each link is your private access key &mdash; no account or payment needed.
    </p>
    `,
  );
  const result = await sendTransactionalEmail({
    to: customerEmail,
    toName: customerName,
    subject: `${giver.name} set up your tote inventory`,
    html,
  });
  return result.success === true;
}
