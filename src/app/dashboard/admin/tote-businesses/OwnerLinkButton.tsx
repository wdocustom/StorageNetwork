"use client";

import { useState } from "react";
import { smallPrimary } from "@/components/admin/ui";
import { inputCls } from "@/components/dashboard/ui";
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
        <input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} className={inputCls} aria-label="Owner link" />
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(link.url).then(() => setCopied(true))}
            className={`${smallPrimary} shrink-0`}
          >
            {copied ? "Copied" : "Copy"}
          </button>
          <span className="text-sm text-slate-400">
            Works once, until {new Date(link.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}. Send it to the owner.
          </span>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-2">
      <button type="button" onClick={make} disabled={busy} className={`${smallPrimary} w-full`}>
        {busy ? "Making the link" : "Make a link for the owner"}
      </button>
      {error && <p className="mt-1 text-sm text-red-300">{error}</p>}
    </div>
  );
}
