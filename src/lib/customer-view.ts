"use client";

// ═══════════════════════════════════════════════════════════════════════════
// View mode — lets an admin see the site the way a customer or an installer
// does (no "Admin" badges, tools, notes or menu items), e.g. for screen
// recordings. Display only: access is still checked server-side.
//
//   ?view=installer   the dashboard and plan pages as an installer sees them
//   ?view=customer    the plan pages as a paying owner sees them (plans only;
//                     the dashboard keeps its admin items); the tote and shed
//                     designers as a visitor who hasn't bought sees them
//   ?view=admin       back to normal
//
// Works on any page. The choice is a cookie (sn_view) so server-rendered
// pages can read it too (lib/server/view-mode.ts), and it sticks in this
// browser for 30 days or until switched back.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from "react";

export type ViewMode = "admin" | "customer" | "installer";

export const VIEW_COOKIE = "sn_view";
const OLD_KEY = "sn_customer_view";
const MAX_AGE = 60 * 60 * 24 * 30;

export function parseViewMode(raw: string | null | undefined): ViewMode {
  return raw === "customer" || raw === "installer" ? raw : "admin";
}

function readCookie(): ViewMode {
  const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${VIEW_COOKIE}=([^;]+)`));
  return parseViewMode(m ? decodeURIComponent(m[1]) : null);
}

export function writeViewMode(mode: ViewMode) {
  try {
    document.cookie =
      mode === "admin"
        ? `${VIEW_COOKIE}=; path=/; max-age=0; samesite=lax`
        : `${VIEW_COOKIE}=${mode}; path=/; max-age=${MAX_AGE}; samesite=lax`;
    window.localStorage.removeItem(OLD_KEY);
  } catch {
    // Cookies blocked: the switch just won't stick.
  }
}

/** The current mode, applying ?view=… from the URL first. */
export function readViewMode(): ViewMode {
  if (typeof window === "undefined") return "admin";
  try {
    const param = new URLSearchParams(window.location.search).get("view");
    if (param === "customer" || param === "installer" || param === "admin") {
      writeViewMode(param);
      return param;
    }
    // Carry over the earlier per-browser customer-view flag.
    if (window.localStorage.getItem(OLD_KEY) === "1") {
      writeViewMode("customer");
      return "customer";
    }
    return readCookie();
  } catch {
    return "admin";
  }
}

/** [mode, setMode]. "admin" on the server and the first render. */
export function useViewMode(): [ViewMode, (mode: ViewMode) => void] {
  const [mode, setMode] = useState<ViewMode>("admin");
  useEffect(() => {
    setMode(readViewMode());
  }, []);
  const set = useCallback((next: ViewMode) => {
    writeViewMode(next);
    setMode(next);
  }, []);
  return [mode, set];
}

/**
 * True when an admin is in installer view: hide the dashboard's admin-only UI.
 * Customer view only changes the plan pages (useCustomerView), not the dashboard.
 */
export function useHideAdmin(): boolean {
  return useViewMode()[0] === "installer";
}

/**
 * The plan pages' switch: [viewing as non-admin, turn customer view on/off].
 * Installer view counts too, since an installer sees plans like an owner.
 */
export function useCustomerView(): [boolean, (on: boolean) => void] {
  const [mode, setMode] = useViewMode();
  const set = useCallback((on: boolean) => setMode(on ? "customer" : "admin"), [setMode]);
  return [mode !== "admin", set];
}
