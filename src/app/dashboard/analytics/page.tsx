import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/auth";
import { loadAnalytics } from "@/lib/server/visits";
import { getServiceClient } from "@/lib/supabase-server";
import { getInstallerLink } from "@/lib/utils";
import AnalyticsView from "./AnalyticsView";

export const metadata = { title: "Analytics" };

export default async function AnalyticsPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login?redirect=/dashboard/analytics");
  const { data: profile } = await getServiceClient().from("profiles").select("id, slug, is_pro").eq("id", user.id).maybeSingle();
  const data = await loadAnalytics(user.id, profile?.slug ?? null).catch((err) => {
    console.error("[Analytics]", err);
    return null;
  });
  return <AnalyticsView data={data} link={getInstallerLink(profile ?? { id: user.id })} />;
}
