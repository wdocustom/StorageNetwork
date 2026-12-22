"use client";

import { useState } from "react";
import { createOwnerClaimLink } from "@/app/actions/tote-owner-claim";

/** A business we set up with no owner yet: make the one-time link that hands it over. */
export default function OwnerLinkButton({ businessId }: { businessId: string }) {
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const make = async () => {
    setBusy(true);
    setError("");
    const r = await createOwnerClaimLink(businessId).catch(() => ({ ok: false as const, error: "Couldn't make the link." }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setLink({ url: r.url, expiresAt: r.expiresAt });
  };

  if (link) {
    return (
      <div className="mt-2 space-y-1 text-sm">
        <input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white" aria-label="Owner link" />
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(link.url).then(() => setCopied(true))}
            className="rounded-lg bg-yellow-400 px-3 py-1 text-xs font-bold text-slate-950"
          >
            {copied ? "Copied" : "Copy"}
          </button>
          <span className="text-xs text-slate-500">
            Works once, until {new Date(link.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}. Send it to the owner.
          </span>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-2">
      <button type="button" onClick={make} disabled={busy} className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-yellow-300 hover:bg-slate-700 disabled:opacity-60">
        {busy ? "Making link…" : "Make owner link"}
      </button>
      {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
    </div>
  );
}
