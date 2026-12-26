// A booking site's rental agreement, as customers sign it today:
// <slug>.storage-network.app/agreement

export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getStorefront } from "@/app/actions/tote-business";
import { isDemoSlug } from "@/lib/tote-business";
import AgreementView from "@/components/totes/AgreementView";
import PrintButton from "@/components/totes/PrintButton";
import CustomerShell from "../CustomerShell";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ preview?: string }> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const s = await getStorefront((await params).slug, (await searchParams).preview);
  return s ? { title: s.agreement.title, robots: s.preview || isDemoSlug(s.business.slug) ? { index: false, follow: false } : undefined } : { title: "Not found", robots: { index: false } };
}

export default async function AgreementPage({ params, searchParams }: Props) {
  const s = await getStorefront((await params).slug, (await searchParams).preview);
  if (!s) notFound();
  return (
    <CustomerShell business={{ ...s.business, look: s.look, color: s.brand }}>
      <div className="mb-4 flex justify-end print:hidden">
        <PrintButton />
      </div>
      <div className="rounded-[var(--r)] bg-white p-5 ring-1 ring-[var(--line)] sm:p-8 print:p-0 print:ring-0">
        <AgreementView doc={s.agreement} />
      </div>
    </CustomerShell>
  );
}
