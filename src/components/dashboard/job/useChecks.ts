"use client";

import { useCallback, useEffect, useState } from "react";

/** Ticked-off shopping items and cut boards, kept on this device per job. */
export function useChecks(leadId: string) {
  const key = `cutlist-${leadId}`;
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try {
      setChecks(JSON.parse(localStorage.getItem(key) ?? "{}"));
    } catch {
      setChecks({});
    }
  }, [key]);
  const toggle = useCallback(
    (item: string) =>
      setChecks((prev) => {
        const next = { ...prev, [item]: !prev[item] };
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          // Private mode: the ticks last until the page closes
        }
        return next;
      }),
    [key],
  );
  const clear = useCallback(() => {
    setChecks({});
    try {
      localStorage.removeItem(key);
    } catch {
      // Private mode: nothing was saved
    }
  }, [key]);
  return { checks, toggle, clear };
}
