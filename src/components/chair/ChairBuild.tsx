"use client";

// ═══════════════════════════════════════════════════════════════════════════
// LOW BOY CHAIR — the buyer's page: the 3D guide and the printable plans
// ═══════════════════════════════════════════════════════════════════════════

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Box, FileText, Loader2 } from "lucide-react";
import ChairPlans from "./ChairPlans";
import type { ChairModel } from "@/lib/chair/types";

const ChairGuide = dynamic(() => import("./ChairGuide"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center bg-[#d9dcdf]">
      <Loader2 className="h-8 w-8 animate-spin text-gray-500" aria-hidden />
    </div>
  ),
});

export default function ChairBuild({
  model,
  buyer,
  homeHref,
  initialTab = "guide",
  initialStep = 0,
}: {
  model: ChairModel;
  buyer?: string | null;
  homeHref: string;
  initialTab?: "guide" | "plans";
  initialStep?: number;
}) {
  const [tab, setTab] = useState<"guide" | "plans">(initialTab);
  return (
    <div className="flex h-[100dvh] flex-col bg-slate-950 print:block print:h-auto print:bg-white">
      <nav className="no-print flex shrink-0 items-center gap-2 border-b border-slate-800 bg-slate-950 px-3 py-2 print:hidden">
        <Link href={homeHref} className="mr-auto text-sm font-black tracking-tight text-white">
          Storage<span className="text-yellow-400">-</span>Network
        </Link>
        {(
          [
            ["guide", "3D guide", Box],
            ["plans", "Plans", FileText],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            aria-pressed={tab === id}
            className={`flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-bold transition ${
              tab === id ? "bg-yellow-400 text-gray-950" : "text-stone-300 hover:text-white"
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </button>
        ))}
      </nav>
      <div className={`min-h-0 flex-1 ${tab === "plans" ? "overflow-y-auto print:overflow-visible" : ""}`}>
        {tab === "guide" ? (
          <ChairGuide model={model} onOpenPlans={() => setTab("plans")} initialStep={initialStep} />
        ) : (
          <ChairPlans model={model} buyer={buyer} />
        )}
      </div>
    </div>
  );
}
