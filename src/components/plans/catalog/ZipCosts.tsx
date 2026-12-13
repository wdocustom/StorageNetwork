"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Material costs on plan cards: the national average, or near a ZIP
//
// Pages render the national figure (cacheable, same for everyone). The ZIP
// box asks the server for the shed and coop costs at that area's stored
// prices; every <MaterialCost> on the page switches over. The ZIP is the
// one the shed designer remembers on this device (useZipPrices), so either
// place sets it.
//
// Off for now (LOCAL_COSTS_ON): prices are stored for very few areas, so
// nearly every ZIP came back "no local prices yet". While off, cards show
// the US average, there's no ZIP box and a remembered ZIP isn't looked up.
// Turn it back on once the shed designer has priced enough areas.
// ═══════════════════════════════════════════════════════════════════════════

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { MapPin } from "lucide-react";
import { localMaterialCosts } from "@/app/actions/catalog-costs";
import { ZIP_KEY } from "@/components/structures/useZipPrices";

interface ZipCostsState {
  zip: string | null;
  costs: Record<string, number>;
  loading: boolean;
  error: string | null;
  lookUp: (zip: string) => void;
  useNational: () => void;
}

/** The ZIP box and local prices on plan cards and pages (see above) */
export const LOCAL_COSTS_ON = false;

const Ctx = createContext<ZipCostsState | null>(null);

function remember(zip: string | null) {
  try {
    if (zip) localStorage.setItem(ZIP_KEY, zip);
    else localStorage.setItem(ZIP_KEY, "");
  } catch {
    // Storage off: still used on this page
  }
}

export function ZipCostsProvider({ children }: { children: ReactNode }) {
  const [zip, setZip] = useState<string | null>(null);
  const [costs, setCosts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lookUp = (next: string) => {
    if (!/^\d{5}$/.test(next)) {
      setError("Enter a 5-digit ZIP code.");
      return;
    }
    setLoading(true);
    setError(null);
    localMaterialCosts(next)
      .then((res) => {
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setZip(res.zip);
        setCosts(res.costs);
        remember(res.zip);
      })
      .catch(() => setError("Couldn't look up prices for that ZIP right now."))
      .finally(() => setLoading(false));
  };

  const useNational = () => {
    setZip(null);
    setCosts({});
    setError(null);
    remember(null);
  };

  // A ZIP remembered on this device applies straight away
  useEffect(() => {
    if (!LOCAL_COSTS_ON) return;
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(ZIP_KEY);
    } catch {
      // Storage off: national figures
    }
    if (saved && /^\d{5}$/.test(saved)) lookUp(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <Ctx.Provider value={{ zip, costs, loading, error, lookUp, useNational }}>{children}</Ctx.Provider>;
}

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

/** "~$2,365 materials" — near the ZIP when there are prices for it, else our standard store prices ("est."; one store's list, not a US average). */
export function MaterialCost({ slug, national, className = "" }: { slug: string; national: number; className?: string }) {
  const ctx = useContext(Ctx);
  const local = ctx?.zip ? ctx.costs[slug] : undefined;
  return (
    <span className={className}>
      <b className="font-bold text-white">~{usd(local ?? national)}</b> in materials
      <span className="text-[#8FA0B8]">{local !== undefined ? ` near ${ctx!.zip}` : " (est.)"}</span>
    </span>
  );
}

/** The ZIP box above a grid of cards. */
export function ZipCostsControl() {
  const ctx = useContext(Ctx);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  if (!ctx || !LOCAL_COSTS_ON) return null;

  if (ctx.zip && !editing) {
    const priced = Object.keys(ctx.costs).length > 0;
    return (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-[#C3CEDD]">
        <MapPin className="h-5 w-5 flex-none text-[#FFC42E]" aria-hidden />
        {priced ? (
          <span>
            Shed and coop materials priced near <b className="text-white">{ctx.zip}</b>. Tote racks show the US average.
          </span>
        ) : (
          <span>
            No local prices stored near <b className="text-white">{ctx.zip}</b> yet, so these are US averages.
          </span>
        )}
        <button type="button" onClick={() => setEditing(true)} className="min-h-11 font-semibold text-[#FFC42E] underline underline-offset-2">
          Change ZIP
        </button>
        <button type="button" onClick={ctx.useNational} className="min-h-11 font-semibold text-[#C3CEDD] underline underline-offset-2">
          Use US average
        </button>
      </p>
    );
  }

  return (
    <form
      className="flex flex-wrap items-center gap-x-3 gap-y-2 text-base text-[#C3CEDD]"
      onSubmit={(e) => {
        e.preventDefault();
        ctx.lookUp(draft.trim());
        setEditing(false);
      }}
    >
      <label htmlFor="plans-zip" className="flex items-center gap-2">
        <MapPin className="h-5 w-5 flex-none text-[#FFC42E]" aria-hidden />
        Material costs are US averages. Price them near you:
      </label>
      <span className="flex gap-2">
        <input
          id="plans-zip"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={5}
          placeholder="ZIP"
          value={draft}
          onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
          className="h-11 w-24 rounded-lg border border-[#2A3D5E] bg-[#13233A] px-3 text-white placeholder:text-[#8FA0B8] focus:border-[#FFC42E] focus:outline-none"
        />
        <button type="submit" disabled={ctx.loading} className="h-11 rounded-lg bg-[#FFC42E] px-4 font-bold text-[#0E1A2B] hover:bg-[#FFD35C] disabled:opacity-60">
          {ctx.loading ? "Pricing…" : "Update"}
        </button>
      </span>
      {ctx.error && (
        <span role="alert" className="w-full text-[#FFB4A8]">
          {ctx.error}
        </span>
      )}
    </form>
  );
}
