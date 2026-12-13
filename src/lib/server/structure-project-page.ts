import "server-only";

import { cache } from "react";
import { getServiceClient } from "@/lib/supabase-server";
import { getDepositAmount } from "@/app/actions/fee-engine";
import { parseSpec, type StructureSpec } from "@/lib/structures/spec";
import { settledSpec } from "@/lib/structures/settle";
import { buildProgress, readBuildDone, type BuildProgress } from "@/lib/structures/build-progress";
import { progressSteps } from "@/lib/server/structure-guide";

// ═══════════════════════════════════════════════════════════════════════════
// The customer's project page (/projects/<token>): what it may show.
// Only the customer-facing fields leave the server; the installer's private
// notes, the materials and their cost stay behind.
// ═══════════════════════════════════════════════════════════════════════════

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CustomerProject {
  token: string;
  name: string;
  spec: StructureSpec;
  price: number | null;
  deposit: number | null;
  note: string | null;
  booked: boolean;
  /** How far the build is, once the builder has marked a step done in the guide */
  progress: BuildProgress | null;
  /** Prefilled on the booking form. Only the name: the link can be forwarded */
  customerName: string;
  installer: {
    id: string;
    name: string;
    slug: string | null;
    avatarUrl: string | null;
    phone: string | null;
    location: string | null;
    leadTimeDays: number;
    workingDays: string[];
    schedulingEnabled: boolean;
  };
}

export const loadCustomerProject = cache(async (token: string): Promise<CustomerProject | null> => {
  if (!UUID_RE.test(token)) return null;
  const db = getServiceClient();
  const { data: p } = await db
    .from("structure_projects")
    .select("name, spec, price, customer_note, customer_name, installer_id, build_done, leads(deposit_paid)")
    .eq("share_token", token)
    .is("archived_at", null)
    .maybeSingle();
  if (!p) return null;
  // Projects saved before the run's clash checks are put right the same way
  const read = parseSpec(p.spec);
  const spec = read ? settledSpec(read) : null;
  if (!spec) return null;
  const { data: i } = await db
    .from("profiles")
    .select("id, business_name, trade_name, first_name, last_name, slug, avatar_url, phone, city, state, lead_time_days, working_days, scheduling_enabled, is_suspended")
    .eq("id", p.installer_id)
    .maybeSingle();
  if (!i || i.is_suspended === true) return null;

  const price = p.price === null ? null : Number(p.price);
  const leads = p.leads as { deposit_paid: boolean | null } | { deposit_paid: boolean | null }[] | null;
  const booked = (Array.isArray(leads) ? leads[0]?.deposit_paid : leads?.deposit_paid) === true;
  // Against the steps the builder's guide shows (the spec as saved)
  const done = readBuildDone(p.build_done);
  const progress = Object.keys(done).length > 0 && read ? buildProgress(progressSteps(read), done) : null;
  return {
    token,
    name: p.name as string,
    spec,
    price,
    deposit: price ? await getDepositAmount(price, i.id as string) : null,
    note: (p.customer_note as string | null) ?? null,
    booked,
    progress: progress && progress.done > 0 ? progress : null,
    customerName: (p.customer_name as string | null) ?? "",
    installer: {
      id: i.id as string,
      name: (i.business_name || i.trade_name || [i.first_name, i.last_name].filter(Boolean).join(" ") || "Your installer") as string,
      slug: (i.slug as string | null) ?? null,
      avatarUrl: (i.avatar_url as string | null) ?? null,
      phone: (i.phone as string | null) ?? null,
      location: [i.city, i.state].filter(Boolean).join(", ") || null,
      leadTimeDays: (i.lead_time_days as number | null) ?? 5,
      workingDays: (i.working_days as string[] | null) ?? ["Mon", "Tue", "Wed", "Thu", "Fri"],
      schedulingEnabled: (i.scheduling_enabled as boolean | null) ?? true,
    },
  };
});
