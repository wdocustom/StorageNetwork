"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import SiteMock from "@/components/sites/SiteMock";
import { makeMySiteLook, saveMySiteLook } from "@/app/actions/site-look";
import type { ToteBusiness, ToteBusinessPackage } from "@/app/actions/tote-business";
import { hasOwnLook, lookFor, readLook } from "@/lib/site-look";
import { formatCents } from "@/lib/tote-business";
import { useUnsaved, type OnUnsaved } from "./settings-ui";

// The owner's site design: see it, reword the headline, ask for another, or go plain.

/** Makes a new business's design on its first visit, so it's there when they look */
export function useFirstLook(biz: ToteBusiness, setBiz: (f: (b: ToteBusiness) => ToteBusiness) => void) {
  const asked = useRef(false);
  const [making, setMaking] = useState(false);
  const wanted = hasOwnLook(biz) && !biz.max_only && !readLook(biz.look);
  useEffect(() => {
    if (!wanted || asked.current) return;
    asked.current = true;
    setMaking(true);
    makeMySiteLook(false)
      .then((r) => r.ok && setBiz((b) => ({ ...b, look: r.look })))
      .catch(() => {})
      .finally(() => setMaking(false));
  }, [wanted, setBiz]);
  return making;
}

export default function SiteLookCard({ biz, setBiz, packages, making, url, onUnsaved }: { biz: ToteBusiness; setBiz: (b: ToteBusiness) => void; packages: ToteBusinessPackage[]; making: boolean; url: string; onUnsaved: OnUnsaved }) {
  const saved = readLook(biz.look);
  const { look, color } = lookFor(biz);
  const [headline, setHeadline] = useState<string | null>(null);
  useUnsaved(headline !== null && headline !== look.headline, onUnsaved);
  const [busy, setBusy] = useState<"new" | "save" | null>(null);
  const [error, setError] = useState("");

  const run = async (kind: "new" | "save", p: Promise<{ ok: true; look: unknown } | { ok: false; error: string }>) => {
    setBusy(kind);
    setError("");
    const r = await p.catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    setBusy(null);
    if (!r.ok) return setError(r.error);
    setHeadline(null);
    setBiz({ ...biz, look: r.look });
  };
  const drawing = making || busy === "new";
  const button = "inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-bold disabled:opacity-60";

  return (
    <div className="grid gap-6 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 md:grid-cols-[250px_1fr] md:items-center">
      <div className="relative mx-auto">
        <SiteMock
          look={{ ...look, headline: headline?.trim() || look.headline }}
          brand={color}
          name={biz.name}
          logoUrl={biz.logo_url}
          address={url.replace(/^https?:\/\//, "").split("?")[0]}
          packages={packages.filter((p) => p.active).map((p) => ({ name: p.name, what: `${p.tote_count} totes`, price: formatCents(Math.min(...p.pricing_tiers.map((t) => t.price_cents))) }))}
          className={`w-[250px] ${drawing ? "opacity-40" : ""}`}
        />
        {drawing && (
          <p className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center font-bold text-white" role="status">
            <Loader2 className="h-8 w-8 animate-spin text-yellow-400" aria-hidden />
            Drawing your site.
            <br />
            About 20 seconds.
          </p>
        )}
      </div>
      <div className="space-y-4">
        <p className="text-slate-300">Made from your name, logo and brand color. After you change your logo or color, ask for a new design.</p>
        {saved && !saved.off && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (headline !== null) run("save", saveMySiteLook({ headline }));
            }}
          >
            <label className="block text-sm font-bold text-slate-300" htmlFor="site-headline">
              Headline
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="site-headline"
                className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
                maxLength={60}
                value={headline ?? look.headline}
                onChange={(e) => setHeadline(e.target.value)}
              />
              <button className={`${button} bg-slate-800 text-white hover:bg-slate-700`} disabled={!!busy || headline === null}>
                {busy === "save" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Save
              </button>
            </div>
          </form>
        )}
        <div className="flex flex-wrap gap-2">
          {!saved?.off && (
            <button type="button" className={`${button} bg-yellow-400 text-slate-950 hover:bg-yellow-300`} disabled={!!busy || making} onClick={() => run("new", makeMySiteLook(true))}>
              {saved ? "Try another design" : "Make my design"}
            </button>
          )}
          {saved && (
            <button type="button" className={`${button} bg-slate-800 text-white hover:bg-slate-700`} disabled={!!busy || making} onClick={() => run("save", saveMySiteLook({ off: !saved.off }))}>
              {saved.off ? "Use my design" : "Use the plain site"}
            </button>
          )}
          <a href={url} target="_blank" rel="noopener" className={`${button} text-slate-200 underline underline-offset-4`}>
            Open my site
          </a>
        </div>
        {saved && !saved.off && <p className="text-sm text-slate-400">A new design replaces this one.</p>}
        {error && (
          <p className="text-sm font-semibold text-red-400" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
