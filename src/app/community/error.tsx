"use client";

import { useEffect } from "react";
import { primaryBtn } from "@/components/dashboard/ui";
import PageHeader from "@/components/dashboard/PageHeader";
import { isMissingCode, useNewVersionReload } from "@/lib/new-version";

export default function CommunityError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const reloading = useNewVersionReload(error);
  useEffect(() => {
    console.error("[Community] Page error:", error);
  }, [error]);

  if (reloading) return <p className="px-4 py-20 text-center text-sm text-slate-400" role="status">Opening the latest version</p>;

  return (
    <>
      <PageHeader title="Community" back="/dashboard/more" />
      <main className="mx-auto max-w-2xl p-4">
        <section className="rounded-2xl bg-slate-900 p-4">
          <h2 className="text-lg font-extrabold text-white">The community didn&apos;t load</h2>
          <p className="mb-4 mt-1 text-slate-300">Check your connection and try again.</p>
          <button type="button" onClick={() => (isMissingCode(error) ? window.location.reload() : reset())} className={primaryBtn}>
            Try again
          </button>
        </section>
      </main>
    </>
  );
}
