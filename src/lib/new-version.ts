"use client";

import { useEffect, useState } from "react";

// Each deploy replaces the site's code files. A tab opened before one still
// asks for the old files, gets a 404, and the page it was opening crashes.
// A reload gets the current version, at the address they were going to.

const KEY = "sn_reloaded_at";
/** Once a minute at most, so a file that's really missing can't loop */
const WAIT_MS = 60_000;

/** A code or style file that's no longer there, not a bug in the page */
export function isMissingCode(error: unknown): boolean {
  const e = error as { name?: unknown; message?: unknown } | null;
  return e?.name === "ChunkLoadError" || /^Loading (CSS )?chunk \S+ failed/i.test(String(e?.message ?? ""));
}

/** `last`: when this tab last reloaded for this, as saved */
export function mayReload(last: string | null, now: number): boolean {
  const t = Number(last);
  return !last || !Number.isFinite(t) || now - t > WAIT_MS;
}

/** For error screens: true while the page reloads itself, so nothing alarming shows */
export function useNewVersionReload(error: unknown): boolean {
  const [reloading] = useState(() => {
    if (typeof window === "undefined" || !isMissingCode(error)) return false;
    try {
      return mayReload(window.sessionStorage.getItem(KEY), Date.now());
    } catch {
      return false; // can't remember that we did, so leave it to the button
    }
  });
  useEffect(() => {
    if (!reloading) return;
    try {
      window.sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      return;
    }
    window.location.reload();
  }, [reloading]);
  return reloading;
}
