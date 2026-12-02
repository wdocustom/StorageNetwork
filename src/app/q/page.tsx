// /q — the customer's move: every tote they've scanned in, searchable.
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { getMyMove } from "@/app/actions/tote-moves";
import ToteBrandBar from "./ToteBrandBar";
import MoveSearch from "./MoveSearch";

export const metadata: Metadata = { title: "My move | Storage Network", robots: { index: false, follow: false } };

export default async function MyMovePage() {
  const move = await getMyMove();
  return (
    <div className="min-h-screen bg-stone-50 text-slate-900">
      <ToteBrandBar brand={null} />
      <main className="mx-auto max-w-xl px-4 pb-16 pt-6">
        {move ? (
          <MoveSearch totes={move.totes} />
        ) : (
          <>
            <h1 className="text-3xl font-black">Your move inventory</h1>
            <p className="mt-2 text-lg text-stone-600">
              Scan the QR code on any of your rental totes to start, or open the private link from your move inventory email on this device.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
