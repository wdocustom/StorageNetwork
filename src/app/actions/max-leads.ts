"use server";

// The owner's MAX Marketing leads (listing agents, people asking about
// moving, hand-offs from our finder): list, change status, send the drafted
// email, auto-send setting.
// Owner-only: every query is scoped to the signed-in owner's business.

import { ownAudienceDraft, type Approach, type Audience } from "@/lib/max-audiences";
import { liveAudienceMap } from "@/lib/server/max-playbook";
import { isBusinessLead } from "@/lib/max-conversation";
import { threadsFor } from "@/lib/server/max-conversation";
import { awaitingOutreach, ownPostReply } from "@/lib/max-leads";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { MAX_LEAD_STATUSES, type MaxLead, type MaxLeadStatus } from "@/lib/max-leads";
import { sendAgentEmail } from "@/lib/server/max-leads/engine";
import { clientBusiness, handoffsFor, setHandoffStatus, type HandoffView } from "@/lib/server/max-handoffs";
import { HANDOFF_STATUSES, type HandoffStatus } from "@/lib/max-handoffs";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const db = () => getServiceClient();
const SIGN_IN = "Sign in to your rental business account.";

const LEAD_COLUMNS =
  "id, kind, status, source, source_url, agent_name, agent_email, agent_phone, agent_url, brokerage, listing_address, listed_on, title, snippet, author, posted_at, matched_zip, matched_city, draft_subject, draft_email, draft_social, draft_reply, sent_at, created_at, audience, approach, org_name, replied_at, reply_url, reply_via, reply_text";

type Biz = { id: string; name: string; city: string | null; state: string | null; contact_email: string | null; max_marketing_status: string; max_leads_auto_send: boolean };

async function myBusiness(): Promise<Biz | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data } = await db().from("tote_businesses").select("id, name, city, state, contact_email, max_marketing_status, max_leads_auto_send").eq("owner_id", user.id).maybeSingle();
  return (data as Biz | null) ?? null;
}

export interface MyMaxLeads {
  enabled: boolean;
  autoSend: boolean;
  leads: MaxLead[];
  /** People our finder warmed up and handed to you */
  handoffs: HandoffView[];
  /** Found, and Storage Network hasn't reached out yet (not shown until it has) */
  reachingOut: number;
}

/** The lead in the owner's own voice, for reaching out themselves (listing agents have their email) */
function ownDraftFor(l: MaxLead, biz: Biz, audiences: Map<string, Audience>): string | null {
  if (l.kind === "moving_post") return ownPostReply({ businessName: biz.name, city: l.matched_city ?? biz.city });
  if (l.kind === "audience") {
    const a = l.audience ? audiences.get(l.audience) : undefined;
    if (!a) return null;
    const approach = (l.approach as Approach | null) ?? a.approach;
    const partnerish = a.group === "partner" || approach === "dm";
    return ownAudienceDraft(a, { businessName: biz.name, city: l.matched_city ?? biz.city, name: partnerish ? (l.org_name ?? l.author) : undefined, org: !!l.org_name }, approach);
  }
  return null;
}

export async function getMyMaxLeads(): Promise<MyMaxLeads> {
  const biz = await myBusiness();
  if (!biz) return { enabled: false, autoSend: false, leads: [], handoffs: [], reachingOut: 0 };
  const { data } = await db()
    .from("max_leads")
    .select(`${LEAD_COLUMNS}, outreach_blocked_at`)
    .eq("business_id", biz.id)
    .order("created_at", { ascending: false })
    .limit(300);
  const rows = (data ?? []) as (MaxLead & { outreach_blocked_at: string | null })[];
  // Storage Network does the outreach: a lead shows once we've reached out
  // (or handed it off). One we couldn't reach never shows.
  const visible = rows.filter((l) => !(l.status === "new" && l.outreach_blocked_at) && !awaitingOutreach(l));
  // The live playbook, so audiences Grokbot added have their label and draft
  const audiences = await liveAudienceMap();
  const threads = await threadsFor(visible.map((l) => ({ id: l.id, business: isBusinessLead({ ...l, group: l.audience ? audiences.get(l.audience)?.group : null }) })));
  return {
    enabled: biz.max_marketing_status === "active" || biz.max_marketing_status === "trialing",
    autoSend: biz.max_leads_auto_send,
    leads: visible.map(({ outreach_blocked_at: _b, ...l }) => ({ ...l, own_draft: ownDraftFor(l, biz, audiences), audience_label: l.audience ? (audiences.get(l.audience)?.label ?? null) : null, conversation: threads.get(l.id)?.messages ?? [], handed_off: threads.get(l.id)?.handedOff ?? false })),
    handoffs: await handoffsFor(biz.id),
    reachingOut: rows.filter((l) => !l.outreach_blocked_at && awaitingOutreach(l)).length,
  };
}

/** What happened with someone handed to you: contacted, booked, not a fit */
export async function setMyHandoffStatus(id: string, status: HandoffStatus): Promise<Result> {
  const biz = await myBusiness();
  if (!biz) return { ok: false, error: SIGN_IN };
  if (!HANDOFF_STATUSES.includes(status)) return { ok: false, error: "Pick a status." };
  return (await setHandoffStatus(biz.id, id, status)) ? { ok: true } : { ok: false, error: "Couldn't save. Please try again." };
}

/** The same, for an outside client on their private page (their link is the key) */
export async function setClientHandoffStatus(token: string, id: string, status: HandoffStatus): Promise<Result> {
  if (!HANDOFF_STATUSES.includes(status)) return { ok: false, error: "Pick a status." };
  const biz = await clientBusiness(String(token ?? ""));
  if (!biz) return { ok: false, error: "This link isn't valid." };
  return (await setHandoffStatus(biz.id, String(id ?? ""), status)) ? { ok: true } : { ok: false, error: "Couldn't save. Please try again." };
}

export async function setMyMaxLeadStatus(leadId: string, status: MaxLeadStatus): Promise<Result> {
  const biz = await myBusiness();
  if (!biz) return { ok: false, error: SIGN_IN };
  if (!MAX_LEAD_STATUSES.includes(status)) return { ok: false, error: "Pick a status." };
  const { data, error } = await db()
    .from("max_leads")
    .update({ status, status_at: new Date().toISOString() })
    .eq("id", leadId)
    .eq("business_id", biz.id)
    .select("contact_id")
    .maybeSingle();
  if (error || !data) return { ok: false, error: "Couldn't update that lead. Please try again." };
  // Keep the agent's Sales contact in step
  const stage = status === "contacted" ? "contacted" : status === "converted" ? "partner" : null;
  if (stage && data.contact_id) {
    await db()
      .from("tote_business_contacts")
      .update({ stage, updated_at: new Date().toISOString() })
      .eq("id", data.contact_id)
      .eq("business_id", biz.id)
      .in("stage", stage === "contacted" ? ["lead"] : ["lead", "contacted", "talking"]);
  }
  return { ok: true };
}

/** Send the drafted (or edited) email to the listing agent */
export async function sendMyMaxLeadEmail(leadId: string, edited?: { subject: string; body: string }): Promise<Result> {
  const biz = await myBusiness();
  if (!biz) return { ok: false, error: SIGN_IN };
  if (!biz.contact_email) return { ok: false, error: "Add a contact email in Settings first, so the agent can reply to you." };
  const { data: lead } = await db()
    .from("max_leads")
    .select("id, token, agent_email, agent_name, draft_subject, draft_email, contact_id, sent_at")
    .eq("id", leadId)
    .eq("business_id", biz.id)
    .eq("kind", "listing_agent")
    .maybeSingle();
  if (!lead) return { ok: false, error: "That lead is gone." };
  if (lead.sent_at) return { ok: false, error: "You already emailed this agent." };
  return sendAgentEmail(biz, lead as Parameters<typeof sendAgentEmail>[1], edited);
}

export async function setMyMaxLeadsAutoSend(on: boolean): Promise<Result> {
  const biz = await myBusiness();
  if (!biz) return { ok: false, error: SIGN_IN };
  if (on && !biz.contact_email) return { ok: false, error: "Add a contact email in Settings first, so agents can reply to you." };
  const { error } = await db().from("tote_businesses").update({ max_leads_auto_send: on === true, updated_at: new Date().toISOString() }).eq("id", biz.id);
  if (error) return { ok: false, error: "Couldn't save. Please try again." };
  return { ok: true };
}
