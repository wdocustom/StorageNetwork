"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Customer view — lets an admin see the DIY plan pages the way a paying owner
// does (no "Admin access" badges or notes), e.g. for screen recordings.
//
// Turn it on:  add ?view=customer to any plans URL, or tap "View as a customer".
// Turn it off: add ?view=admin to any plans URL.
// The choice sticks in this browser (localStorage) until switched back.
// It only changes wording and badges; access is still checked server-side.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from "react";

const KEY = "sn_customer_view";

export function readCustomerView(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const param = new URLSearchParams(window.location.search).get("view");
    if (param === "customer") {
      window.localStorage.setItem(KEY, "1");
      return true;
    }
    if (param === "admin") {
      window.localStorage.removeItem(KEY);
      return false;
    }
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function writeCustomerView(on: boolean) {
  try {
    if (on) window.localStorage.setItem(KEY, "1");
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: the toggle just won't persist.
  }
}

/** [customerView, setCustomerView]. False on the server and the first render. */
export function useCustomerView(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(readCustomerView());
  }, []);
  const set = useCallback((next: boolean) => {
    writeCustomerView(next);
    setOn(next);
  }, []);
  return [on, set];
}
