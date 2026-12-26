export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/server/admin-gate";
import { AdminPage, Intro } from "@/components/admin/ui";
import { getAdminProfileForReferrals } from "@/app/actions/admin-installer-referrals";
import InstallerReferralClient from "./InstallerReferralClient";

export default async function InstallerReferralsAdminPage() {
  await requireAdminPage("/dashboard/admin/installer-referrals");
  const result = await getAdminProfileForReferrals();
  if (!result.success || !result.profile) redirect("/dashboard/admin");
  return (
    <AdminPage title="Installer referral links">
      <Intro>Make a booking link for an installer who sends you jobs. When a customer books with it, that installer earns the standard network bounty: 30% of the deposit, at least $15.</Intro>
      <InstallerReferralClient adminProfile={result.profile} />
    </AdminPage>
  );
}
