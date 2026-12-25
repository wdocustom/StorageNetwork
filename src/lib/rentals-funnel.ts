// The /rentals funnel, sales page to live (table rentals_funnel_events).
// Browser steps go through POST /api/rentals-funnel; the rest are recorded
// by the server where they happen. Shared by both, and by the admin table.

export const CLIENT_FUNNEL_EVENTS = ["rentals_view", "rentals_cta_click", "join_step_1", "join_step_2", "join_step_3_view", "installer_offer_view"] as const;
export type ClientFunnelEvent = (typeof CLIENT_FUNNEL_EVENTS)[number];

export const SERVER_FUNNEL_EVENTS = ["business_created", "preview_opened", "test_booking", "logo_added", "plan_checkout", "plan_started", "went_live", "max_checkout", "max_started"] as const;
export type ServerFunnelEvent = (typeof SERVER_FUNNEL_EVENTS)[number];

export const FUNNEL_LABEL: Record<ClientFunnelEvent | ServerFunnelEvent, string> = {
  rentals_view: "Viewed /rentals",
  rentals_cta_click: "Tapped a button to start",
  join_step_1: "Opened signup",
  join_step_2: "Reached plans",
  join_step_3_view: "Reached name and password",
  installer_offer_view: "Installers: opened the tote rental offer",
  business_created: "Signed up",
  preview_opened: "Preview opened",
  logo_added: "Added a logo",
  test_booking: "Placed a test booking",
  plan_started: "Started a plan",
  went_live: "Went live",
  plan_checkout: "Opened checkout for a plan",
  max_checkout: "Opened checkout for MAX",
  max_started: "Started MAX",
};

export const FUNNEL_SOURCES = ["cold", "leads", "fit"] as const;
export type FunnelSource = (typeof FUNNEL_SOURCES)[number];

/** Where a visit to /rentals or signup came from: a lead pack, the fit check, or neither. */
export function funnelSource(search: string, referrer: string): FunnelSource {
  const q = new URLSearchParams(search);
  if (q.get("pack") || q.get("from") === "leads") return "leads";
  if (q.get("from") === "fit") return "fit";
  try {
    if (new URL(referrer).pathname.startsWith("/rentals/fit")) return "fit";
  } catch {
    /* no referrer */
  }
  return "cold";
}

export interface ClientFunnelRow {
  event: ClientFunnelEvent;
  source: FunnelSource;
  detail: string;
  visitor_id: string;
}

/** A browser's event, checked. null: not one of ours. */
export function readFunnelEvent(raw: unknown): ClientFunnelRow | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!CLIENT_FUNNEL_EVENTS.includes(r.event as ClientFunnelEvent)) return null;
  if (typeof r.visitorId !== "string" || !/^[a-z0-9-]{16,64}$/i.test(r.visitorId)) return null;
  return {
    event: r.event as ClientFunnelEvent,
    source: FUNNEL_SOURCES.includes(r.source as FunnelSource) ? (r.source as FunnelSource) : "cold",
    detail: typeof r.detail === "string" ? r.detail.replace(/[^a-z0-9_-]/gi, "").slice(0, 60) : "",
    visitor_id: r.visitorId,
  };
}
