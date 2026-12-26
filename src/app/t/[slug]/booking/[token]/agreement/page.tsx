// The rental agreement a customer signed for one booking, with the signature.
// Reached from their booking page and emails, and from the business's dashboard.

export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSignedAgreement } from "@/app/actions/tote-reviews";
import AgreementView from "@/components/totes/AgreementView";
import PrintButton from "@/components/totes/PrintButton";
import CustomerShell from "../../../CustomerShell";

type Props = { params: Promise<{ slug: string; token: string }> };

export const metadata: Metadata = { title: "Your signed rental agreement", robots: { index: false, follow: false } };

const stamp = (iso: string) =>
  // (dateStyle/timeStyle can't be combined with timeZoneName: that throws)
  new Date(iso).toLocaleString("en-US", { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" });

export default async function SignedAgreementPage({ params }: Props) {
  const { slug, token } = await params;
  const a = await getSignedAgreement(slug, token);
  if (!a) notFound();
  return (
    <CustomerShell business={a.business}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <a href={`../${token}`} className="font-semibold underline underline-offset-4">
          Back to your rental
        </a>
        <PrintButton />
      </div>
      <div className="rounded-[var(--r)] bg-white p-5 ring-1 ring-[var(--line)] sm:p-8 print:p-0 print:ring-0">
        <AgreementView doc={a.doc} />
        <section className="mt-8 border-t-2 border-[var(--deep)] pt-5" aria-label="Signature">
          <p className="text-sm font-bold text-[#56657B]">Signed electronically by the customer</p>
          <p className="mt-1 text-3xl italic" style={{ fontFamily: "'Brush Script MT', 'Segoe Script', 'Snell Roundhand', cursive" }}>
            {a.signedName}
          </p>
          <dl className="mt-3 grid gap-1 text-sm text-[#3F5068] sm:grid-cols-[auto_1fr] sm:gap-x-4">
            <dt className="font-bold">Name</dt>
            <dd>{a.signedName}</dd>
            <dt className="font-bold">Signed</dt>
            <dd>{stamp(a.signedAt)}</dd>
            <dt className="font-bold">Rental</dt>
            <dd>{a.rental}</dd>
          </dl>
        </section>
      </div>
    </CustomerShell>
  );
}
