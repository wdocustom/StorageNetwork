// Where the last 90 days of leads came from, by how they reached the installer.

import { BarChart3 } from "lucide-react";
import { card, CardHead } from "./ui";

const NAMES: Record<string, string> = {
  installer_manual: "Quotes you sent",
  partner_link: "Referral partners",
  platform: "Booked online",
  platform_campaign: "Storage Network ads",
  network: "Network referrals",
  facebook_referral: "Facebook referrals",
};

export default function LeadSources({ sources }: { sources: { source: string; count: number }[] }) {
  const total = sources.reduce((n, s) => n + s.count, 0);
  if (!total) return null;
  return (
    <section className={card} aria-label="Lead sources">
      <CardHead icon={<BarChart3 className="h-5 w-5" />} title="Where your leads came from" desc={`Last 90 days · ${total} lead${total === 1 ? "" : "s"}`} />
      <ul className="mt-4 space-y-3">
        {sources.map((s) => {
          const pct = Math.round((s.count / total) * 100);
          return (
            <li key={s.source}>
              <div className="flex justify-between text-sm">
                <span className="font-semibold text-white">{NAMES[s.source] ?? s.source.replace(/_/g, " ")}</span>
                <span className="tabular-nums text-slate-400">
                  {s.count} · {pct}%
                </span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-slate-800">
                <div className="h-2 rounded-full bg-yellow-400" style={{ width: `${Math.max(pct, 2)}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
