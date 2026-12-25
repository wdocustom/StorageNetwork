// Where the last 90 days of leads came from, by how they reached the installer.

import { Card } from "@/components/dashboard/ui";

const NAMES: Record<string, string> = {
  installer_manual: "Quotes you made",
  partner_link: "Your booking link",
  platform: "Booked online",
  platform_campaign: "Storage Network ads",
  network: "Sent by the network",
  facebook_referral: "Facebook referrals",
};

export default function LeadSources({ sources }: { sources: { source: string; count: number }[] }) {
  const total = sources.reduce((n, s) => n + s.count, 0);
  if (!total) return null;
  return (
    <Card title="Where your leads came from">
      <p className="mb-3 text-slate-300">
        {total} {total === 1 ? "lead" : "leads"} in the last 90 days
      </p>
      <ul className="space-y-3">
        {sources.map((s) => (
          <li key={s.source}>
            <div className="flex justify-between gap-4">
              <span className="font-semibold text-white">{NAMES[s.source] ?? s.source.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}</span>
              <span className="font-bold tabular-nums text-white">{s.count}</span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-slate-800" aria-hidden>
              <div className="h-2 rounded-full bg-yellow-400" style={{ width: `${Math.max((s.count / total) * 100, 2)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
