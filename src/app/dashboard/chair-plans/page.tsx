export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import {
  checkChairPlanAccess,
  verifyChairPlanPurchase,
  verifyChairBundlePurchase,
  verifyChairTemplatePurchase,
} from "@/app/actions/chair-plans";
import ChairPlansView from "./ChairPlansView";
import PageHeader from "@/components/dashboard/PageHeader";

export default async function ChairPlansPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const query = await searchParams;
  const sessionId = typeof query.session_id === "string" ? query.session_id : null;
  const purchaseType = typeof query.type === "string" ? query.type : null;

  // Verify Stripe purchase if redirected back from checkout
  if (sessionId) {
    if (purchaseType === "bundle") {
      await verifyChairBundlePurchase(sessionId);
    } else if (purchaseType === "template") {
      await verifyChairTemplatePurchase(sessionId);
    } else {
      await verifyChairPlanPurchase(sessionId);
    }
  }

  const { hasAccess, hasTemplate } = await checkChairPlanAccess();
  if (!hasAccess) redirect("/dashboard/guides");

  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader title="Adirondack chair plans" back="/dashboard/guides" />

      <ChairPlansView bought={sessionId ? (purchaseType ?? "plans") : null} hasTemplate={hasTemplate} />
    </div>
  );
}
