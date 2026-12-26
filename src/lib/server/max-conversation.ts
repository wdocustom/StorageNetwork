import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { fingerprint, readMessage, visibleThread, type ConversationMessage, type ThreadMessage } from "@/lib/max-conversation";

const db = () => getServiceClient();

/** Saves Grokbot's messages for a lead; resends are ignored */
export async function saveConversation(leadId: string, raw: unknown[]): Promise<{ saved: number; skipped: number } | null> {
  const { data: lead } = await db().from("max_leads").select("id").eq("id", leadId).maybeSingle();
  if (!lead) return null;
  const now = Date.now();
  const rows = raw
    .slice(0, 100)
    .map((m) => readMessage(m, now))
    .filter((m): m is ConversationMessage => !!m)
    .map((m) => ({ lead_id: leadId, at: m.at, from_us: m.fromUs, channel: m.channel, body: m.text, fingerprint: fingerprint(m) }));
  if (!rows.length) return { saved: 0, skipped: raw.length };
  const { data, error } = await db().from("max_lead_messages").upsert(rows, { onConflict: "lead_id,fingerprint", ignoreDuplicates: true }).select("id");
  if (error) throw new Error(error.message);
  return { saved: data?.length ?? 0, skipped: raw.length - (data?.length ?? 0) };
}

export interface LeadThread {
  messages: ThreadMessage[];
  /** They've agreed to be put in touch with the business */
  handedOff: boolean;
}

/** Each lead's conversation as the business sees it. business: a mover, realtor or the like (isBusinessLead) */
export async function threadsFor(leads: { id: string; business: boolean }[]): Promise<Map<string, LeadThread>> {
  const out = new Map<string, LeadThread>();
  if (!leads.length) return out;
  const leadIds = leads.map((l) => l.id);
  const open = new Set(leads.filter((l) => l.business).map((l) => l.id));
  const [{ data: msgs }, { data: handoffs }] = await Promise.all([
    db().from("max_lead_messages").select("lead_id, at, from_us, channel, body").in("lead_id", leadIds).order("at", { ascending: true }).limit(3000),
    db().from("max_handoffs").select("max_lead_id").in("max_lead_id", leadIds),
  ]);
  const handedOff = new Set((handoffs ?? []).map((h) => h.max_lead_id as string));
  const byLead = new Map<string, ConversationMessage[]>();
  for (const m of (msgs ?? []) as { lead_id: string; at: string; from_us: boolean; channel: "comment" | "dm"; body: string }[]) {
    const list = byLead.get(m.lead_id) ?? [];
    list.push({ at: m.at, fromUs: m.from_us, channel: m.channel, text: m.body });
    byLead.set(m.lead_id, list);
  }
  for (const [id, list] of byLead) out.set(id, { messages: visibleThread(list, open.has(id) || handedOff.has(id)), handedOff: handedOff.has(id) });
  return out;
}
