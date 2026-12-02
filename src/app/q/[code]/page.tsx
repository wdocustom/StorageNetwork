// /q/<code> — what a tote's QR label opens. Unclaimed: what move inventory
// does and how to start ($5 per move). In someone's move: its contents, but
// only on that customer's devices; everyone else sees that it's private.

export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { getToteScan } from "@/app/actions/tote-moves";
import ToteScanView from "./ToteScanView";

export const metadata: Metadata = { title: "Tote | Storage Network", robots: { index: false, follow: false } };

export default async function ToteScanPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <ToteScanView scan={await getToteScan(code)} />;
}
