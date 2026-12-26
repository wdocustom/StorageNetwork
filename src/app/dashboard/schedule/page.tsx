import { redirect } from "next/navigation";
import PageHeader from "@/components/dashboard/PageHeader";
import { getAuthenticatedUser } from "@/lib/auth";
import { loadSchedule } from "@/lib/server/schedule";
import ScheduleView from "./ScheduleView";

export default async function SchedulePage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login?redirect=/dashboard/schedule");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  const data = await loadSchedule(user.id, today);
  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader title="Schedule" back="/dashboard/more" />
      <main className="mx-auto max-w-2xl space-y-3 p-4">
        {data ? (
          <ScheduleView data={data} today={today} />
        ) : (
          <p role="alert" className="rounded-xl bg-red-500/15 px-3.5 py-3 text-sm font-medium text-red-300">
            Couldn&apos;t load your schedule. Refresh the page to try again.
          </p>
        )}
      </main>
    </div>
  );
}
