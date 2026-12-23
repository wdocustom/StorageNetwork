import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { CLIENT_FUNNEL_EVENTS, FUNNEL_LABEL, SERVER_FUNNEL_EVENTS, type ServerFunnelEvent } from "@/lib/rentals-funnel";

/** A business's first time at a step. Later times are ignored; never throws. */
export async function recordBusinessStep(businessId: string, event: ServerFunnelEvent, extra: { source?: string; detail?: string } = {}): Promise<void> {
  try {
    const { error } = await getServiceClient()
      .from("rentals_funnel_events")
      .upsert({ business_id: businessId, event, source: extra.source ?? "", detail: extra.detail ?? "" }, { onConflict: "business_id,event", ignoreDuplicates: true });
    if (error) console.error("[RentalsFunnel]", event, error.message);
  } catch (err) {
    console.error("[RentalsFunnel]", event, err);
  }
}

export interface FunnelStep {
  event: string;
  label: string;
  total: number;
  fromLeads: number;
}

/** People (or businesses) at each step over the last `days` days. */
export async function funnelSteps(days = 30): Promise<FunnelStep[]> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const db = getServiceClient();
  const seen = new Map<string, { all: Set<string>; leads: Set<string> }>();
  const PAGE = 1000;
  for (let from = 0; from < 50 * PAGE; from += PAGE) {
    const { data, error } = await db
      .from("rentals_funnel_events")
      .select("event, source, visitor_id, business_id")
      .gte("day", since)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) {
      const who = (r.visitor_id ?? r.business_id) as string | null;
      if (!who) continue;
      const s = seen.get(r.event as string) ?? { all: new Set<string>(), leads: new Set<string>() };
      s.all.add(who);
      if (r.source === "leads") s.leads.add(who);
      seen.set(r.event as string, s);
    }
    if ((data ?? []).length < PAGE) break;
  }
  return [...CLIENT_FUNNEL_EVENTS, ...SERVER_FUNNEL_EVENTS].map((event) => ({
    event,
    label: FUNNEL_LABEL[event],
    total: seen.get(event)?.all.size ?? 0,
    fromLeads: seen.get(event)?.leads.size ?? 0,
  }));
}
