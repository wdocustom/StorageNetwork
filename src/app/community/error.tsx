"use client";

import { useEffect } from "react";
import { isMissingCode, useNewVersionReload } from "@/lib/new-version";

export default function CommunityError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const reloading = useNewVersionReload(error);
  useEffect(() => {
    console.error("[Community] Page error:", error);
  }, [error]);

  if (reloading) return <p className="px-4 py-20 text-center text-sm text-stone-400" role="status">Opening the latest version</p>;

  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <h2 className="text-lg font-bold text-white">Something went wrong</h2>
      <p className="mt-2 text-sm text-stone-400">
        An error occurred while loading this page. Please try again.
      </p>
      <div className="mt-6 flex items-center justify-center gap-3">
        <button
          onClick={() => (isMissingCode(error) ? window.location.reload() : reset())}
          className="rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-gray-950 transition-colors hover:bg-yellow-300"
        >
          Try Again
        </button>
        <a
          href="/dashboard"
          className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-stone-400 transition-colors hover:bg-slate-800 hover:text-white"
        >
          Back to Dashboard
        </a>
      </div>
    </div>
  );
}
