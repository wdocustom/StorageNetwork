"use client";

import { useCallback, useRef, useState } from "react";

/** Asks the server for a post or a set of messages. A newer request wins. */
export function useWriter() {
  const [script, setScript] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const write = useCallback(async (body: Record<string, unknown>) => {
    const mine = ++latest.current;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/marketing/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => null);
      if (mine !== latest.current) return;
      if (res.ok && data?.script) setScript(data.script);
      else setError(res.status === 401 ? "Please sign in again." : "That didn't work this time. Please try again.");
    } catch {
      if (mine === latest.current) setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      if (mine === latest.current) setBusy(false);
    }
  }, []);

  return { script, busy, error, write, clear: useCallback(() => setScript(null), []) };
}
