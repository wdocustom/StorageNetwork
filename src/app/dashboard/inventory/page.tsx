import { redirect } from "next/navigation";
import PageHeader from "@/components/dashboard/PageHeader";
import { getAuthenticatedUser } from "@/lib/auth";
import { loadStock } from "@/lib/server/inventory";
import InventoryView from "./InventoryView";

export default async function InventoryPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login?redirect=/dashboard/inventory");
  const data = await loadStock(user.id);
  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader title="Inventory" back="/dashboard/more" />
      <main className="mx-auto max-w-2xl space-y-3 p-4">
        {data ? (
          <InventoryView data={data} />
        ) : (
          <p role="alert" className="rounded-xl bg-red-500/15 px-3.5 py-3 text-sm font-medium text-red-300">
            Couldn&apos;t load your inventory. Refresh the page to try again.
          </p>
        )}
      </main>
    </div>
  );
}
