"use client";

import { setClientHandoffStatus } from "@/app/actions/max-leads";
import HandoffCard from "@/components/max/HandoffCard";
import type { HandoffView } from "@/lib/server/max-handoffs";

export default function ClientHandoffs({ token, handoffs }: { token: string; handoffs: HandoffView[] }) {
  if (!handoffs.length) {
    return (
      <p className="mt-4 rounded-2xl border border-dashed border-slate-700 p-6 text-center text-slate-400">
        No one yet. When we talk with someone near you who wants totes, they show up here and in your email.
      </p>
    );
  }
  return (
    <ul className="mt-4 space-y-2">
      {handoffs.map((h) => (
        <HandoffCard key={h.id} handoff={h} onStatus={async (s) => (await setClientHandoffStatus(token, h.id, s)).ok} />
      ))}
    </ul>
  );
}
