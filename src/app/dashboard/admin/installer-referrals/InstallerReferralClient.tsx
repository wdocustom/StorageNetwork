"use client";

import { useState, useTransition } from "react";
import { searchInstallersForReferral, type InstallerReferralProfile, type AdminProfileInfo } from "@/app/actions/admin-installer-referrals";
import { CopyButton, inputCls } from "@/components/dashboard/ui";
import { smallBtn, smallPrimary } from "@/components/admin/ui";

function referralLink(admin: AdminProfileInfo, installerId: string): string {
  const mine = admin.ref_slug ? `ref=${encodeURIComponent(admin.ref_slug)}` : `installer_id=${admin.id}`;
  return `${window.location.origin}/design?${mine}&ref_installer=${installerId}`;
}

export default function InstallerReferralClient({ adminProfile }: { adminProfile: AdminProfileInfo }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<InstallerReferralProfile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    start(async () => {
      const r = await searchInstallersForReferral(query).catch(() => null);
      setError(!r || r.error ? "The search didn't go through. Try again." : null);
      setResults(r?.installers ?? null);
    });
  };

  return (
    <>
      <form onSubmit={search} className="flex gap-2">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, email or ZIP" aria-label="Find an installer" className={`${inputCls} min-w-0 flex-1`} />
        <button type="submit" disabled={pending || !query.trim()} className={smallPrimary}>
          {pending ? "Looking" : "Find"}
        </button>
      </form>
      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
      {results?.length === 0 && <p className="text-slate-400">Nobody matches. Try part of their name or their ZIP.</p>}
      {!!results?.length && (
        <ul className="divide-y divide-slate-800 rounded-2xl bg-slate-900">
          {results.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{r.business_name || [r.first_name, r.last_name].filter(Boolean).join(" ") || "No name"}</span>
                <span className="block break-words text-sm text-slate-400">{[r.email, r.service_zip].filter(Boolean).join(", ")}</span>
              </span>
              <CopyButton text={referralLink(adminProfile, r.id)} label="Copy link" className={smallBtn} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
