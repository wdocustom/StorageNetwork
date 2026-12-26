"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { retryPlanSplit } from "@/app/actions/plan-split-earnings";
import { smallBtn } from "@/components/admin/ui";

export default function RetryPayout({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const r = await retryPlanSplit(id).catch(() => ({ ok: false, error: "We lost the connection. Refresh to see if it went through." }));
          setBusy(false);
          if (r.ok) router.refresh();
          else setError(r.error === "no_connected_stripe_account" ? "They still haven't connected Stripe." : (r.error ?? "It didn't go through again."));
        }}
        className={smallBtn}
      >
        {busy ? "Sending" : "Send it again"}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-300">
          {error}
        </p>
      )}
    </>
  );
}
