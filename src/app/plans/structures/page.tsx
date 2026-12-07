// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — /plans/structures
//
// The shed designer. The page is only a shell: state is in
// useStructureDesigner, the frame in @/lib/structures. The route name is
// the brief's suggestion (§8 question 1 is still open), so it may move.
// ═══════════════════════════════════════════════════════════════════════════

import StructureDesigner from "@/components/structures/StructureDesigner";

export default function StructuresPage() {
  return <StructureDesigner />;
}
