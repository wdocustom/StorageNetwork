"use client";

import { useEffect } from "react";

/** Opens the business named in the URL hash (links from Platform analytics). */
export default function OpenFromHash() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    const el = id ? document.getElementById(id) : null;
    if (el instanceof HTMLDetailsElement) {
      el.open = true;
      el.scrollIntoView({ block: "start" });
    }
  }, []);
  return null;
}
