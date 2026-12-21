"use client";

import { useEffect } from "react";

// Counts a visit to this booking site's home page (unique per visitor per
// day, server side). A random id in this browser; nothing personal.

export default function VisitBeacon({ slug }: { slug: string }) {
  useEffect(() => {
    try {
      let id = localStorage.getItem("sn_tvid");
      if (!id) {
        id = crypto.randomUUID();
        localStorage.setItem("sn_tvid", id);
      }
      const body = JSON.stringify({
        slug,
        visitorId: id,
        referrer: document.referrer || null,
        utm: new URLSearchParams(window.location.search).get("utm_source"),
        automated: navigator.webdriver === true,
      });
      if (navigator.sendBeacon) navigator.sendBeacon("/api/tote-visit", new Blob([body], { type: "application/json" }));
      else fetch("/api/tote-visit", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    } catch {
      /* storage blocked: not counted */
    }
  }, [slug]);
  return null;
}
