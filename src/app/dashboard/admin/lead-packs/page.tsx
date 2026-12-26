export const dynamic = "force-dynamic";

import { requireAdminPage } from "@/lib/server/admin-gate";
import { adminListLeadPacks, adminListProspects } from "@/app/actions/admin-lead-packs";
import { STEPS, type Step } from "@/lib/outreach-steps";
import OutreachClient from "./OutreachClient";

export default async function OutreachPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  await requireAdminPage("/dashboard/admin/lead-packs");
  const { step } = await searchParams;
  const [packs, prospects] = await Promise.all([adminListLeadPacks(), adminListProspects()]);
  return <OutreachClient packs={packs} prospects={prospects} firstStep={STEPS.includes(step as Step) ? (step as Step) : null} />;
}
