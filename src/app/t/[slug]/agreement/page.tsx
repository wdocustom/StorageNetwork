// A booking site's rental agreement, as customers sign it today:
// <slug>.storage-network.app/agreement

export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getStorefront } from "@/app/actions/tote-business";
import AgreementView from "@/components/totes/AgreementView";
import PrintButton from "@/components/totes/PrintButton";
import CustomerShell from "../CustomerShell";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = await getStorefront((await params).slug);
  return s ? { title: s.agreement.title, robots: s.preview ? { index: false } : undefined } : { title: "Not found", robots: { index: false } };
}

export default async function AgreementPage({ params }: Props) {
  const s = await getStorefront((await params).slug);
  if (!s) notFound();
  return (
    <CustomerShell business={{ ...s.business, slug: s.business.slug }}>
      <div className="mb-4 flex justify-end print:hidden">
        <PrintButton />
      </div>
      <div className="rounded-2xl bg-white p-5 ring-1 ring-[#DCE2EA] sm:p-8 print:p-0 print:ring-0">
        <AgreementView doc={s.agreement} />
      </div>
    </CustomerShell>
  );
}
