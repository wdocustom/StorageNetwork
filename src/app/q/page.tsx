// /q — the customer's moves. Signed in by email: every packing list
// they have, current and past (college, military: people who move often). On a
// device with a move's private link: that move. Search covers returned
// totes too: their lists are kept, read-only.
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Link from "next/link";
import { getMyMove, listMyMoves } from "@/app/actions/tote-moves";
import ToteBrandBar from "./ToteBrandBar";
import MoveSearch from "./MoveSearch";
import MoveSignIn, { SignOut } from "./MoveSignIn";

export const metadata: Metadata = { title: "My moves | Storage Network", robots: { index: false, follow: false } };

const when = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export default async function MyMovePage({ searchParams }: { searchParams: Promise<{ move?: string; signin?: string }> }) {
  const sp = await searchParams;
  const { signedIn, email, moves } = await listMyMoves();
  const chosen = sp.move && moves.some((m) => m.id === sp.move) ? sp.move : moves[0]?.id;
  const move = chosen ? await getMyMove(chosen) : null;

  return (
    <div className="min-h-screen bg-stone-50 text-slate-900">
      <ToteBrandBar brand={null} />
      <main className="mx-auto max-w-xl px-4 pb-16 pt-6">
        {sp.signin === "expired" && (
          <p className="mb-4 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900 ring-1 ring-amber-200">
            That sign-in link expired or was already used. Ask for a new one below.
          </p>
        )}

        {moves.length > 1 && (
          <nav className="mb-5 flex gap-2 overflow-x-auto pb-1" aria-label="Your moves">
            {moves.map((m) => (
              <Link
                key={m.id}
                href={`/q?move=${m.id}`}
                aria-current={m.id === chosen ? "page" : undefined}
                className={`shrink-0 rounded-xl px-3 py-2 text-sm ${m.id === chosen ? "bg-slate-900 text-white" : "bg-white ring-1 ring-stone-300"}`}
              >
                <span className="block font-bold">{m.active ? "Current move" : `Moved ${when(m.startedAt)}`}</span>
                <span className={m.id === chosen ? "text-stone-300" : "text-stone-500"}>
                  {m.totes} totes{m.active && m.active !== m.totes ? `, ${m.active} out` : ""}
                </span>
              </Link>
            ))}
          </nav>
        )}

        {move ? (
          <MoveSearch totes={move.totes} rentalUrl={move.rentalUrl} />
        ) : (
          <>
            <h1 className="text-3xl font-black">Your moves</h1>
            <p className="mt-2 text-lg text-stone-600">
              {signedIn
                ? "No moves on this email yet. Scan the QR code on a rental tote to start one."
                : "Scan the QR code on any of your rental totes to start, or sign in to see the lists you've already made."}
            </p>
          </>
        )}

        <div className="mt-10 border-t border-stone-200 pt-6">
          {signedIn ? (
            <p className="text-sm text-stone-500">
              Signed in as {email}. <SignOut />
            </p>
          ) : (
            <MoveSignIn />
          )}
        </div>
      </main>
    </div>
  );
}
