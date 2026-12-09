// The sample project installers see on the designer offer: a walk-in coop
// with its run, priced the way an installer might. Not a real customer.

import { addRun } from "@/lib/structures/designer/edits";
import { PRESETS } from "@/lib/structures/presets";
import type { StructureSpec } from "@/lib/structures/spec";

export const SAMPLE_SPEC: StructureSpec = addRun(structuredClone(PRESETS["coop-8x8"]) as StructureSpec);

export const SAMPLE_PROJECT = {
  token: "sample",
  name: "Garcia family coop",
  spec: SAMPLE_SPEC,
  price: 4200,
  deposit: 630,
  note: "Includes delivery, a gravel pad, and hauling away the old coop. We can start the week after you book.",
  booked: false,
  progress: null,
  customerName: "",
  installer: {
    id: "sample",
    name: "Your business",
    slug: null,
    avatarUrl: null,
    phone: null,
    location: "Your town",
    leadTimeDays: 5,
    workingDays: ["Mon", "Tue", "Wed", "Thu", "Fri"],
    schedulingEnabled: true,
  },
};
