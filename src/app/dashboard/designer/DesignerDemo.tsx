"use client";

import StructurePreview3D from "@/components/structures/StructurePreview3D";
import { SAMPLE_SPEC } from "@/lib/structures/sample-project";

/** The sample coop, live: turn it the way a customer will */
export default function DesignerDemo() {
  return <StructurePreview3D spec={SAMPLE_SPEC} className="h-[clamp(260px,42vh,420px)]" />;
}
