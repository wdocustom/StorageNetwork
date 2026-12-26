import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/auth";
import { loadSales } from "@/lib/server/sales";
import SalesView from "./SalesView";

export default async function SalesPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login?redirect=/dashboard/sales");
  const data = await loadSales(user.id);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  return <SalesView data={data} today={today} />;
}
