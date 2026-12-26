"use client";

import { useState } from "react";
import { CheckCircle, Package } from "lucide-react";
import { createChairTemplateCheckout } from "@/app/actions/chair-plans";
import { UsdSymbol } from "@/components/currency/CurrencyContext";
import { Busy, Card, ErrorNote, primaryBtn, secondaryBtn } from "@/components/dashboard/ui";
import { CHAIR_BUILD_PATH } from "@/lib/chair/paths";

export default function ChairPlansView({ bought, hasTemplate }: { bought: string | null; hasTemplate: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function buyTemplate() {
    setBusy(true);
    setError(null);
    try {
      const r = await createChairTemplateCheckout();
      if (r.success && r.url) return window.location.assign(r.url);
      setError(r.error || "Couldn't open checkout. Please try again.");
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    }
    setBusy(false);
  }

  return (
    <main className="mx-auto max-w-2xl space-y-3 p-4">
      {bought && (
        <p role="status" className="flex items-center gap-3 rounded-2xl bg-emerald-500/15 px-4 py-3 font-bold text-emerald-300">
          <CheckCircle className="h-5 w-5 shrink-0" aria-hidden />
          {bought === "bundle"
            ? "You have the plans, and the template ships to the address you entered."
            : bought === "template"
              ? "The template is ordered. It ships to the address you entered."
              : "The plans are yours. Open them below."}
        </p>
      )}

      <Card>
        <p className="mb-4 text-slate-300">
          The 3D guide goes through every cut and screw. The printable plans have the shopping list, the cut list, every cut drawn out and a picture of each step.
        </p>
        <a href={CHAIR_BUILD_PATH} className={primaryBtn}>
          Open the 3D guide
        </a>
        <a href={`${CHAIR_BUILD_PATH}?tab=plans`} className={`mt-2 ${secondaryBtn}`}>
          Printable plans
        </a>
        <a href="/api/chair-plans" className="mt-1 flex min-h-11 items-center justify-center text-sm text-slate-400 underline underline-offset-2 hover:text-white">
          See the original plans
        </a>
      </Card>

      {hasTemplate ? (
        <p className="flex items-center gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-slate-300">
          <Package className="h-5 w-5 shrink-0 text-yellow-400" aria-hidden />
          Your MDF template set is ordered. It ships separately.
        </p>
      ) : (
        <Card title="Building several?">
          <p className="mb-3 text-slate-300">The 1/2&quot; MDF template set ships to you, so you can trace every piece instead of marking it out.</p>
          <button type="button" onClick={buyTemplate} disabled={busy} className={secondaryBtn}>
            <Busy on={busy}>
              <span>
                Buy the template, <UsdSymbol />72
              </span>
            </Busy>
          </button>
          {error && (
            <div className="mt-3">
              <ErrorNote>{error}</ErrorNote>
            </div>
          )}
        </Card>
      )}
    </main>
  );
}
