import type { Metadata } from "next";
import Link from "next/link";
import { legible } from "@/app/fonts/legible";
import { PlansFooter, PlansHeader, ui } from "@/components/plans/catalog/chrome";
import { CONTACT_EMAIL } from "@/lib/plan-library";
import { TOTE_RACKS_PATH } from "@/lib/tote-plans";

// ═══════════════════════════════════════════════════════════════════════════
// /legal/refunds — what the footer's "Refunds" link opens. Says only what's
// already policy: the plans FAQ (lib/schema/plans) and terms section 4.
// ═══════════════════════════════════════════════════════════════════════════

const TITLE = "Refunds | Storage Network";
const DESCRIPTION = "Refunds on Storage Network: DIY plans are digital with instant access, so all sales are final. How booking deposits are refunded, and who to email with a problem.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/legal/refunds" },
};

export default function RefundsPage() {
  const link = "font-semibold text-[#FFC42E] underline underline-offset-4";
  return (
    <div className={`${legible.className} ${ui.page}`}>
      <PlansHeader />
      <main className={ui.wrap}>
        <div className="max-w-[62ch] pt-4">
          <h1 className={ui.h1}>Refunds</h1>
          <h2 className={`${ui.h2} mt-10`}>DIY plans</h2>
          <p className={`mt-3 ${ui.muted}`}>
            Plans are digital with instant access: you can download the PDF the moment payment is confirmed, so all sales are final.
          </p>
          <p className={`mt-3 ${ui.muted}`}>
            You can see what you&apos;re getting first. Designing is free, and the{" "}
            <Link href={TOTE_RACKS_PATH} className={link}>
              tote rack page
            </Link>{" "}
            has a sample 3D guide and PDF to open before you pay.
          </p>
          <h2 className={`${ui.h2} mt-10`}>Can&apos;t open your plans, or something&apos;s wrong?</h2>
          <p className={`mt-3 ${ui.muted}`}>
            <Link href="/plans/library" className={link}>
              Get your plan link again
            </Link>
            , or email{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className={link}>
              {CONTACT_EMAIL}
            </a>{" "}
            and we&apos;ll help.
          </p>
          <h2 className={`${ui.h2} mt-10`}>Booked an installer?</h2>
          <p className={`mt-3 ${ui.muted}`}>
            Cancel at least 24 hours before the scheduled installation and your deposit is refunded in full. The details are in section 4 of the{" "}
            <Link href="/legal/terms" className={link}>
              terms
            </Link>
            .
          </p>
        </div>
      </main>
      <PlansFooter />
    </div>
  );
}
