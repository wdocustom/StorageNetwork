// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — download the building plans (browser)
//
// One way to make the plans PDF, for the homeowner's unlocked design page
// and the installer's project panel alike: the frame and materials worked
// out here from the design, the steps' checked wording from the server
// when it comes back in time, and the PDF built and saved in the browser.
// ═══════════════════════════════════════════════════════════════════════════

import { writePlanSteps, type GuideSource } from "@/app/actions/structure-plans";
import { GROUPS } from "@/components/structures/StructureMaterials";
import { frameStructure } from "@/lib/structures/framing";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { projectHeadline } from "@/lib/structures/projects";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import type { StructureSpec } from "@/lib/structures/spec";
import type { StepWritings } from "@/lib/structures/step-writer";
import { validateStructure } from "@/lib/structures/validate";

export interface PlansDownload {
  name: string;
  spec: StructureSpec;
  /** Whose build: the server rewords the steps only for a paid design or the installer's own project */
  source: GuideSource;
  /** The design's page, printed on the cover */
  link: string;
  /** The 3D build guide (the cover and each step page link to it) */
  guideLink: string;
  /** A picture of the 3D view for the cover, if there's one */
  image?: string | null;
  imageRatio?: number;
}

/** The 3D view's canvas inside `root` as a JPEG, for the cover */
export function viewImage(root: HTMLElement | null): { image: string | null; imageRatio?: number } {
  const canvas = root?.querySelector("canvas");
  if (!canvas || canvas.width === 0) return { image: null };
  return { image: canvas.toDataURL("image/jpeg", 0.88), imageRatio: canvas.height / canvas.width };
}

export const plansFileName = (name: string) => `${name.replace(/[^\w -]+/g, "").trim() || "design"} plans.pdf`;

/** Build the plans and save them as a PDF */
export async function downloadPlans(input: PlansDownload): Promise<void> {
  const { spec } = input;
  const framing = frameStructure(spec);
  const lines = takeoff(spec, framing, buildSurfaces(spec, framing)).lines;
  // The steps' wording, checked on the server; the engine's own words if it's slow or fails
  const writing = await Promise.race<StepWritings>([
    writePlanSteps(input.source).catch(() => ({})),
    new Promise((done) => setTimeout(() => done({}), 30_000)),
  ]);
  const { generatePlansPdf } = await import("@/lib/structures/plans-pdf");
  const unverified = validateStructure(spec, framing)
    .errors.filter((e) => e.code === "unsourced-rule")
    .map((e) => e.message.replace(/^Not yet sourced: /, ""));
  const doc = generatePlansPdf({
    name: input.name,
    headline: projectHeadline(spec),
    spec,
    framing,
    image: input.image ?? null,
    imageRatio: input.imageRatio,
    materials: lines,
    groupLabels: Object.fromEntries(GROUPS.map((g) => [g.id, g.label])),
    unverified,
    link: input.link,
    guideLink: input.guideLink,
    writing,
    date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
  });
  doc.save(plansFileName(input.name));
}
