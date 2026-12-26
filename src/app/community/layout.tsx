// The installer community: same navigation and account rules as the dashboard.
export const dynamic = "force-dynamic";

import DashboardLayout from "@/app/dashboard/layout";

export const metadata = {
  title: "Community | Storage Network",
  description: "Where Storage Network installers ask questions and share their builds.",
  robots: { index: false },
};

export default function CommunityLayout({ children }: { children: React.ReactNode }) {
  return <DashboardLayout>{children}</DashboardLayout>;
}
