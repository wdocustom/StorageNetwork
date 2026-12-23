import { funnelSource, type ClientFunnelEvent } from "@/lib/rentals-funnel";

/** Count a step (once per visitor per day, server side). A random id in this browser; nothing personal. */
export function trackFunnel(event: ClientFunnelEvent, detail = ""): void {
  try {
    let id = localStorage.getItem("sn_rfid");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("sn_rfid", id);
    }
    // Remembered for the visit, so signup knows a visitor came from their pack
    let source = funnelSource(window.location.search, document.referrer);
    if (source === "cold") source = (sessionStorage.getItem("sn_rfsrc") as typeof source | null) ?? "cold";
    else sessionStorage.setItem("sn_rfsrc", source);
    const body = JSON.stringify({ event, detail, source, visitorId: id, automated: navigator.webdriver === true });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/rentals-funnel", new Blob([body], { type: "application/json" }));
    else fetch("/api/rentals-funnel", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
  } catch {
    /* storage blocked: not counted */
  }
}
