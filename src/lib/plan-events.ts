// ═══════════════════════════════════════════════════════════════════════════
// Plans designer events — what visitors do between opening the designer and
// paying (plan_events). Sent once per event+detail per page load, with the
// same anonymous ids as page views. Best effort: never throws, never blocks.
// ═══════════════════════════════════════════════════════════════════════════

import { detectInAppBrowser } from "@/lib/in-app-browser";
import { META_PLAN_CUSTOM_DATA, type MetaPlanProduct } from "@/lib/meta-events";
import { metaBrowserContext, metaTrack, newMetaEventId } from "@/lib/meta-pixel";

/** Plan events Meta should optimize ads for (no-ops without a pixel). */
// The funnel Meta sees: ViewContent on landing (PlansDesigner), AddToCart
// once the rack is sized, InitiateCheckout when the payment form opens (or
// they leave for Apple / Google Pay), Purchase on /plans/build.
const META_EVENTS: Partial<Record<string, string>> = {
  size_done: "AddToCart",
  checkout_open: "InitiateCheckout",
  wallet_escape: "InitiateCheckout",
  exit_offer_email: "Lead",
  email_design: "Lead",
};

/** Every event the designer may send; the API drops anything else. */
export const PLAN_EVENTS = {
  // The hub and the plan pages, before any designer
  hub_choice: "Tapped a tile on the plans hub (detail: which)",
  hub_search: "Searched the plans hub (detail: how many plans matched)",
  hub_card: "Opened a plan from the hub",
  category_card: "Opened a plan from a category page",
  item_design_click: "Tapped “Design it” on a plan's page",
  built_for_me_hub: "Tapped “ask for a price” on the hub",
  return_banner_shown: "Came back: saw their saved rack",
  return_banner_click: "Used the welcome-back sheet (detail: which button)",
  edit_size: "Changed the size",
  edit_option: "Changed an option",
  add_unit: "Added a unit",
  bestsellers: "Opened bestsellers",
  wall_fit: "Used fit-to-wall",
  materials: "Opened material costs",
  tools: "Opened the tools list",
  step: "Moved to a designer step",
  layout: "Saw the tote designer (detail: which layout)",
  size_done: "Finished sizing (went on from the size step)",
  tote_link: "Tapped the tote store link",
  sample: "Opened a sample",
  offer_seen: "Saw the $19 offer",
  bundle_on: "Added the Mini Tote Rack Plans (bundle)",
  bundle_off: "Removed the Mini Tote Rack Plans (bundle)",
  buy_click: "Tapped buy",
  checkout_open: "Payment form opened",
  checkout_closed: "Closed payment without paying",
  wallet_escape: "Tapped Apple / Google Pay (left the app)",
  wallet_fallback: "Needed the manual open-in-browser steps",
  autopay: "Arrived in Safari / Chrome to pay",
  build_for_me: "Opened “have a pro build it”",
  exit_offer_shown: "Saw the retention offer ($3 off)",
  exit_offer_buy: "Tapped buy on the retention offer",
  exit_offer_email: "Emailed themselves their design",
  exit_offer_dismiss: "Said no thanks to the offer",
  email_design: "Emailed their design to themselves (under the price)",
  inventory_info: "Buyer opened the Smart Inventory explainer",
  inventory_buy_tap: "Buyer tapped buy on Smart Inventory",
  inventory_bought: "Buyer bought Smart Inventory",
  inventory_rack_added: "Buyer added a rack to Smart Inventory",
  buyer_next_click: "Buyer tapped a next step (detail: jig, mini or gift)",
  save_home: "Buyer tapped save to home screen / bookmark",
  save_home_added: "Buyer added plans to home screen",
  units: "Switched inches / millimetres",
  last_chance_shown: "Saw the last-chance offer ($3 off + Smart Inventory)",
  last_chance_buy: "Tapped buy on the last-chance offer",
  last_chance_dismiss: "Said no thanks to the last-chance offer",
  promo_applied: "Applied a promo code (FRIDAY)",
  promo_rejected: "Entered a promo code that didn't apply",
} as const;

export type PlanEvent = keyof typeof PLAN_EVENTS;

export function isPlanEvent(value: unknown): value is PlanEvent {
  return typeof value === "string" && value in PLAN_EVENTS;
}

const sent = new Set<string>();


/**
 * Record a plan event; mapped ones also go to the Meta pixel with an event id.
 * AddToCart is copied to the server (/api/meta/events) with that same id.
 * InitiateCheckout after a checkout session passes `metaEventId`: the server
 * already sent its copy with that id while creating the session.
 */
export function trackPlanEvent(event: PlanEvent, detail?: string, opts?: { metaEventId?: string; product?: MetaPlanProduct }): void {
  if (typeof window === "undefined") return;
  const key = `${event}:${detail ?? ""}`;
  if (sent.has(key)) return;
  sent.add(key);
  const metaEvent = META_EVENTS[event];
  if (metaEvent && !sent.has(`meta:${metaEvent}`)) {
    sent.add(`meta:${metaEvent}`);
    const eventId = opts?.metaEventId ?? newMetaEventId(metaEvent === "AddToCart" ? "atc" : metaEvent === "InitiateCheckout" ? "ic" : "lead");
    // The product they're on (a mini rack is a cheaper plan), else the 27-gallon defaults
    const data = opts?.product ? { ...META_PLAN_CUSTOM_DATA, value: opts.product.value, content_name: opts.product.contentName } : { ...META_PLAN_CUSTOM_DATA };
    metaTrack(metaEvent, data, eventId);
    if (metaEvent === "AddToCart") sendServerCopy(eventId, opts?.product);
  }
  try {
    let visitorId: string | null = null;
    let sessionId: string | null = null;
    try {
      visitorId = localStorage.getItem("sn_vid");
      sessionId = sessionStorage.getItem("sn_sid");
    } catch {
      /* storage blocked */
    }
    const inApp = detectInAppBrowser(navigator.userAgent);
    const body = JSON.stringify({
      event,
      detail: detail?.slice(0, 80),
      visitorId,
      sessionId,
      inApp: inApp ? `${inApp.app}-${inApp.os}` : null,
      automated: navigator.webdriver === true,
    });
    if (navigator.sendBeacon) {
      navigator.sendBeacon("/api/analytics/plan-event", new Blob([body], { type: "application/json" }));
    } else {
      fetch("/api/analytics/plan-event", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {
    /* best effort */
  }
}

/** The server copy of AddToCart (Conversions API), same event id. Best effort. */
function sendServerCopy(eventId: string, product?: MetaPlanProduct): void {
  try {
    let visitorId: string | null = null;
    try {
      visitorId = localStorage.getItem("sn_vid");
    } catch {
      /* storage blocked */
    }
    const body = JSON.stringify({
      event: "AddToCart",
      ...metaBrowserContext(eventId),
      visitorId,
      ...(product ? { value: product.value, contentName: product.contentName } : {}),
      automated: navigator.webdriver === true,
    });
    fetch("/api/meta/events", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
  } catch {
    /* best effort */
  }
}
