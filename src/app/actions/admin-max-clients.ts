"use server";

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { MAX_CLIENT_PRICE_LABEL, clientBillingState, maxClientSlug, parsePrice, zipsWithin, type ClientBilling } from "@/lib/max-clients";
import { escapeHtml } from "@/lib/emails/giftTemplates";
import { clientLink } from "@/lib/server/max-handoffs";
import zipcodes from "zipcodes";

// Admin: outside MAX Marketing clients (/dashboard/admin/max-clients).
// A client is a tote_businesses row with max_only on, no owner and status
// 'draft' (so it never shows as a storefront or on city pages).
// Billing: paid clients ($179/month) start on their private page and then
// follow their Stripe subscription; free (comped) clients are switched on
// and off here (max_marketing_status 'active' / 'canceled').

const db = () => getServiceClient();
const DAY = 86400000;
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function requireAdmin(): Promise<void> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Not authenticated");
  const { data } = await db().from("profiles").select("is_admin").eq("id", user.id).single();
  if (!data?.is_admin) throw new Error("Admin access required");
}

export async function isMaxClientsAdmin(): Promise<boolean> {
  try {
    await requireAdmin();
    return true;
  } catch {
    return false;
  }
}

export interface MaxClient {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  website: string | null;
  homeZip: string | null;
  city: string | null;
  state: string | null;
  zipCount: number;
  radiusMiles: number;
  fromPrice: string;
  billing: ClientBilling;
  /** Free clients only: switched off here */
  paused: boolean;
  active: boolean;
  billingLabel: string;
  notes: string;
  link: string;
  week: { found: number; reached: number; handedOff: number; booked: number };
}

type Row = {
  id: string;
  name: string;
  contact_email: string | null;
  contact_phone: string | null;
  external_url: string | null;
  home_zip: string | null;
  city: string | null;
  state: string | null;
  service_zips: string[] | null;
  max_from_cents: number | null;
  max_radius_miles: number | null;
  max_marketing_status: string | null;
  max_comped: boolean;
  max_client_notes: string | null;
  max_link_token: string;
};

export async function listMaxClients(): Promise<MaxClient[]> {
  await requireAdmin();
  const { data } = await db()
    .from("tote_businesses")
    .select("id, name, contact_email, contact_phone, external_url, home_zip, city, state, service_zips, max_from_cents, max_radius_miles, max_marketing_status, max_comped, max_client_notes, max_link_token")
    .eq("max_only", true)
    .order("created_at", { ascending: false });
  const rows = (data ?? []) as Row[];
  const weekAgo = new Date(Date.now() - 7 * DAY).toISOString();
  const ids = rows.map((r) => r.id);
  const [found, handoffs] = ids.length
    ? await Promise.all([
        db().from("max_leads").select("business_id, replied_at").in("business_id", ids).gte("created_at", weekAgo).limit(20000),
        db().from("max_handoffs").select("business_id, status, created_at").in("business_id", ids).gte("created_at", weekAgo).limit(20000),
      ])
    : [{ data: [] }, { data: [] }];
  const count = <T extends { business_id: string }>(list: T[] | null, id: string, f: (x: T) => boolean = () => true) => (list ?? []).filter((x) => x.business_id === id && f(x)).length;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.contact_email,
    phone: r.contact_phone,
    website: r.external_url,
    homeZip: r.home_zip,
    city: r.city,
    state: r.state,
    zipCount: (r.service_zips ?? []).length,
    radiusMiles: r.max_radius_miles ?? 15,
    fromPrice: r.max_from_cents ? `${(r.max_from_cents / 100).toFixed(r.max_from_cents % 100 ? 2 : 0)}` : "",
    billing: r.max_comped ? "free" : "paid",
    paused: r.max_comped && !["active", "trialing"].includes(r.max_marketing_status ?? ""),
    active: clientBillingState(r.max_marketing_status, r.max_comped).on,
    billingLabel: clientBillingState(r.max_marketing_status, r.max_comped).label,
    notes: r.max_client_notes ?? "",
    link: clientLink(r.max_link_token),
    week: {
      found: count(found.data as { business_id: string }[] | null, r.id),
      reached: count(found.data as { business_id: string; replied_at: string | null }[] | null, r.id, (x) => !!x.replied_at),
      handedOff: count(handoffs.data as { business_id: string }[] | null, r.id),
      booked: count(handoffs.data as { business_id: string; status: string }[] | null, r.id, (x) => x.status === "booked"),
    },
  }));
}

export interface MaxClientInput {
  id?: string;
  name: string;
  email: string;
  phone: string;
  website: string;
  homeZip: string;
  radiusMiles: number;
  fromPrice: string;
  billing: ClientBilling;
  /** Free clients: off for now */
  paused: boolean;
  notes: string;
}

/** Add or update an outside client. The service area is the home ZIP plus a radius. */
export async function saveMaxClient(input: MaxClientInput): Promise<Result<{ id: string }>> {
  await requireAdmin();
  const name = (input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (name.length < 2) return { ok: false, error: "Enter the business name." };
  const email = (input.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, error: "Enter the email where they should get leads." };
  const website = (input.website ?? "").trim();
  const url = website ? (/^https?:\/\//i.test(website) ? website : `https://${website}`) : "";
  if (url && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url)) return { ok: false, error: "Enter a valid website, or leave it blank." };
  const homeZip = (input.homeZip ?? "").trim();
  const place = zipcodes.lookup(homeZip);
  if (!place) return { ok: false, error: "Enter their home ZIP." };
  const radius = Math.max(1, Math.min(100, Math.round(Number(input.radiusMiles) || 15)));
  const zips = zipsWithin(homeZip, radius);
  const priceRaw = (input.fromPrice ?? "").trim();
  const fromCents = priceRaw ? parsePrice(priceRaw) : null;
  if (priceRaw && fromCents === null) return { ok: false, error: "Enter a starting price like 99, or leave it blank." };

  const fields = {
    name,
    contact_email: email,
    contact_phone: (input.phone ?? "").trim().slice(0, 30) || null,
    external_url: url || null,
    home_zip: homeZip,
    city: place.city,
    state: place.state,
    service_zips: zips,
    max_from_cents: fromCents,
    max_radius_miles: radius,
    max_comped: input.billing === "free",
    max_client_notes: (input.notes ?? "").trim().slice(0, 2000) || null,
  };

  // Free: on or paused here. Paid: whatever their subscription says; until
  // they've paid, off (Grokbot only works for clients who are on).
  const { data: cur } = input.id
    ? await db().from("tote_businesses").select("max_marketing_status, max_marketing_subscription_id").eq("id", input.id).eq("max_only", true).maybeSingle()
    : { data: null };
  const subscribed = !!cur?.max_marketing_subscription_id && ["active", "trialing", "past_due"].includes(cur.max_marketing_status as string);
  if (input.billing === "free" && subscribed) return { ok: false, error: "They have a paid subscription. Cancel it in Stripe first, then switch them to free." };
  const status = input.billing === "free" ? (input.paused ? "canceled" : "active") : subscribed ? (cur!.max_marketing_status as string) : "none";
  const row = { ...fields, max_marketing_status: status };

  if (input.id) {
    const { data, error } = await db().from("tote_businesses").update(row).eq("id", input.id).eq("max_only", true).select("id");
    if (error || !data?.length) return { ok: false, error: "Couldn't save. Please try again." };
    return { ok: true, id: input.id };
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const slug = maxClientSlug(name, attempt ? Math.random().toString(36).slice(2, 6) : "");
    const { data, error } = await db()
      .from("tote_businesses")
      .insert({ ...row, slug, owner_id: null, status: "draft", max_only: true })
      .select("id")
      .single();
    if (data) return { ok: true, id: data.id as string };
    if (error?.code !== "23505") {
      console.error("[admin-max-clients] insert failed:", error);
      return { ok: false, error: "Couldn't add them. Please try again." };
    }
  }
  return { ok: false, error: "Couldn't pick a unique name for them. Try a slightly different name." };
}

/** Email the client their private page (and, if they pay, how to start). */
export async function emailMaxClientLink(id: string): Promise<Result> {
  await requireAdmin();
  const { data: c } = await db()
    .from("tote_businesses")
    .select("name, contact_email, max_link_token, max_marketing_status, max_comped")
    .eq("id", id)
    .eq("max_only", true)
    .maybeSingle();
  if (!c?.contact_email) return { ok: false, error: "Add their email first." };
  const state = clientBillingState(c.max_marketing_status as string, c.max_comped as boolean);
  const link = clientLink(c.max_link_token as string);
  const { sendTransactionalEmail, emailShell } = await import("@/lib/email");
  const r = await sendTransactionalEmail({
    to: c.contact_email as string,
    subject: state.needsPayment ? `Start MAX Marketing for ${c.name}` : "Your MAX Marketing leads page",
    replyTo: "support@storage-network.app",
    html: emailShell(
      "MAX Marketing",
      `<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">We find people near you who are about to need moving totes, talk with them, and send you the ones who are ready to book: their contact info, move date, how many totes, and what they care about.</p>
<p style="margin:0 0 16px;color:#e2e8f0;font-size:15px;">${
        state.needsPayment
          ? `It's ${MAX_CLIENT_PRICE_LABEL}, cancel anytime. Start on your page below and we'll begin looking in your area right away.`
          : "Every lead comes to this email, and they're all on your page below. Bookmark it."
      }</p>
<p style="margin:24px 0;"><a href="${escapeHtml(link)}" style="display:inline-block;background:#FFC42E;color:#0E1A2B;font-weight:800;padding:12px 20px;border-radius:10px;text-decoration:none;">${state.needsPayment ? "Start MAX Marketing" : "See your leads"}</a></p>
<p style="margin:0;color:#94a3b8;font-size:13px;">Keep this link private: anyone with it can see your leads. Questions? Reply to this email.</p>`,
    ),
  });
  return r.success ? { ok: true } : { ok: false, error: "The email didn't go through. Try again." };
}
