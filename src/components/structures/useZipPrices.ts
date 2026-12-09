"use client";

// Home Depot prices looked up for the buyer's ZIP, laid over the baseline
// list. The ZIP is remembered on this device. A ZIP nobody has asked about
// this week takes a minute or two (a web search per few items), so the
// baseline shows until the answers arrive.

import { useEffect, useMemo, useRef, useState } from "react";
import type { ZipPricesResponse } from "@/app/api/structures/prices/route";
import { baselineBook, withLocalPrices, type PriceBook } from "@/lib/structures/pricing/pricing";
import { BASELINE_ZIP } from "@/lib/structures/pricing/home-depot-baseline";
import type { PriceItem } from "@/lib/structures/pricing/types";

const ZIP_KEY = "structures:zip";

export type ZipStatus = { state: "idle" } | { state: "loading"; zip: string } | { state: "done"; zip: string; paused?: boolean } | { state: "error"; zip: string; message: string };

export function useZipPrices(keys: string[]) {
  const [zip, setZipState] = useState("");
  /** Everything fetched for the current ZIP, merged across requests */
  const [local, setLocal] = useState<{ zip: string; source: ZipPricesResponse["source"]; items: PriceItem[]; asked: Set<string> } | null>(null);
  const [status, setStatus] = useState<ZipStatus>({ state: "idle" });
  const pending = useRef(new Set<string>());
  /** The ZIP on screen: an answer for an older ZIP is dropped */
  const zipNow = useRef("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(ZIP_KEY);
      if (saved && /^\d{5}$/.test(saved)) setZipState(saved);
    } catch {
      // Storage off: start without a ZIP
    }
  }, []);

  const setZip = (next: string) => {
    setZipState(next);
    try {
      if (/^\d{5}$/.test(next)) localStorage.setItem(ZIP_KEY, next);
    } catch {
      // Not remembered; still used
    }
  };

  const wanted = useMemo(() => [...new Set(keys.filter((k) => !k.startsWith("midco:")))].sort(), [keys]);
  const active = /^\d{5}$/.test(zip) && zip !== BASELINE_ZIP;

  // A new ZIP starts over
  useEffect(() => {
    zipNow.current = zip;
    setLocal(null);
    pending.current = new Set();
    setStatus({ state: "idle" });
  }, [zip]);

  useEffect(() => {
    if (!active) return;
    // Ask only for what this ZIP hasn't been asked: design edits that add an item fetch that item alone
    const todo = wanted.filter((k) => !local?.asked.has(k) && !pending.current.has(k));
    if (!todo.length) return;
    // Wait for typing and quick design edits to settle
    const timer = setTimeout(async () => {
      todo.forEach((k) => pending.current.add(k));
      setStatus({ state: "loading", zip });
      try {
        const res = await fetch(`/api/structures/prices?zip=${zip}&keys=${encodeURIComponent(todo.join(","))}`);
        const body = await res.json();
        if (!res.ok) throw new Error(body?.error ?? "Couldn't look up prices.");
        const data = body as ZipPricesResponse;
        if (zipNow.current !== zip) return;
        setLocal((prev) => {
          const base = prev && prev.zip === zip ? prev : { zip, source: data.source, items: [], asked: new Set<string>() };
          const items = [...base.items.filter((i) => !data.items.some((d) => d.key === i.key)), ...data.items];
          return { zip, source: data.source, items, asked: new Set([...base.asked, ...todo]) };
        });
        setStatus({ state: "done", zip, paused: data.paused === true });
      } catch (err) {
        if (zipNow.current !== zip) return;
        setStatus({ state: "error", zip, message: err instanceof Error ? err.message : "Couldn't look up prices." });
      } finally {
        todo.forEach((k) => pending.current.delete(k));
      }
    }, 600);
    // A request already sent finishes and is kept (other edits don't throw it away)
    return () => clearTimeout(timer);
  }, [active, zip, wanted, local]);

  const book: PriceBook = useMemo(
    () => (active && local && local.zip === zip ? withLocalPrices({ source: local.source, items: local.items }) : baselineBook()),
    [active, local, zip],
  );
  return { zip, setZip, book, status };
}
