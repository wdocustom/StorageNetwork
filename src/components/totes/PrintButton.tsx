"use client";

import { Printer } from "lucide-react";

export default function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 font-bold ring-1 ring-[#DCE2EA] hover:bg-[#F2F4F7] print:hidden"
    >
      <Printer className="h-4 w-4" aria-hidden /> {label}
    </button>
  );
}
