"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { findToteCity } from "@/app/actions/tote-directory";

export default function ZipSearch() {
  const router = useRouter();
  const [zip, setZip] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await findToteCity(zip).catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    if (!r.ok) {
      setBusy(false);
      return setError(r.error);
    }
    router.push(`/tote-rentals/${r.slug}`);
  };

  return (
    <form onSubmit={go} className="mt-8 max-w-md">
      <label htmlFor="zip" className="mb-2 block text-lg font-bold">
        Your ZIP code
      </label>
      <div className="flex gap-2">
        <input
          id="zip"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={5}
          value={zip}
          onChange={(e) => {
            setZip(e.target.value.replace(/\D/g, ""));
            setError("");
          }}
          placeholder="68102"
          className="min-h-14 w-0 flex-1 rounded-xl border-0 bg-white px-4 text-2xl font-extrabold tracking-wide text-[#0E1A2B] outline-none placeholder:text-[#A9B4C3] focus:ring-4 focus:ring-[#FFC42E]/60"
        />
        <button
          type="submit"
          disabled={busy || zip.length !== 5}
          className="flex min-h-14 shrink-0 items-center gap-2 rounded-xl bg-[#FFC42E] px-6 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-white/50 disabled:opacity-60"
        >
          {busy && <Loader2 className="h-5 w-5 animate-spin" />} Find totes
        </button>
      </div>
      {error && (
        <p className="mt-2 font-semibold text-[#FFB4A8]" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
