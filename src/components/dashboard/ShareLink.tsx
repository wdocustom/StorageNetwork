"use client";

// The installer's booking link, plainly labeled, with one idea for sharing it.

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, Copy } from "lucide-react";

export default function ShareLink({ link, idea }: { link: string; idea: { text: string; href: string } | null }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      window.prompt("Copy this link:", link);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <section aria-label="Your booking link" className="overflow-hidden rounded-2xl bg-slate-900">
      <div className="flex items-center gap-3 py-3 pl-4 pr-3">
        <a href={link} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1">
          <span className="block font-bold text-white">Your booking link</span>
          <span className="block truncate text-sm text-slate-400">{link.replace(/^https?:\/\//, "")}</span>
        </a>
        <button type="button" data-tour="share-link" onClick={copy} className="flex min-h-11 items-center gap-1.5 rounded-lg bg-slate-800 px-3.5 text-sm font-semibold text-white hover:bg-slate-700">
          {copied ? <Check className="h-4 w-4 text-emerald-300" aria-hidden /> : <Copy className="h-4 w-4 text-yellow-400" aria-hidden />} {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {idea && (
        <Link href={idea.href} className="flex min-h-12 items-center gap-2 border-t border-slate-800 px-4 text-sm text-slate-300 hover:bg-slate-800/60">
          <span className="min-w-0 flex-1 truncate">{idea.text}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
        </Link>
      )}
    </section>
  );
}
