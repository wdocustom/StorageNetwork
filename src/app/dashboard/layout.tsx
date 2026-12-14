// Force dynamic rendering for all dashboard pages
// These pages require authentication and runtime data
export const dynamic = "force-dynamic";

import InstallerActivityTracker from "@/components/tracking/InstallerActivityTracker";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { CurrencyProvider } from "@/components/currency/CurrencyContext";
import { getAuthenticatedUser } from "@/lib/auth";
import { currencyForInstaller } from "@/lib/server/currency-lookup";
import { shouldAutoStartDashboardTour } from "@/lib/server/dashboard-tour";
import { redirect } from "next/navigation";
import { getServiceClient } from "@/lib/supabase-server";
import { ACCOUNT_ROLE_COLUMNS, homeFor, isStructureBuilder } from "@/lib/account-home";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Everything on an installer's dashboard is in their own currency — CA$
  // for Canadian installers, plain "$" (unchanged) for everyone else.
  const user = await getAuthenticatedUser().catch(() => null);

  // A tote rental business that doesn't build racks has nothing here: its
  // dashboard is the tote rental one.
  // A shed and coop builder gets the builder dashboard: same pages, their nav.
  let builder = false;
  if (user) {
    const { data: roles } = await getServiceClient().from("profiles").select(ACCOUNT_ROLE_COLUMNS).eq("id", user.id).maybeSingle();
    if (roles && homeFor(roles) === "/rentals/dashboard") redirect("/rentals/dashboard");
    builder = isStructureBuilder(roles);
  }
  const [currency, autoStartTour] = await Promise.all([
    currencyForInstaller(user?.id),
    // The dashboard tour starts on its own once per installer (components/dashboard/tour).
    shouldAutoStartDashboardTour(user?.id),
  ]);

  return (
    <CurrencyProvider currency={currency}>
      <InstallerActivityTracker />
      <DashboardShell autoStartTour={autoStartTour && !builder} builder={builder}>{children}</DashboardShell>
    </CurrencyProvider>
  );
}
