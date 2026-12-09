// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — /plans/structures
//
// The shed and coop designer. The page is only a shell: state is in
// useStructureDesigner, the frame in @/lib/structures.
//
// Installers with designer access (and admins) get the full designer with
// projects; ?project=<id> opens one of theirs. Everyone else sees the
// "coming soon" page until the public version is ready.
// ═══════════════════════════════════════════════════════════════════════════

import StructureDesigner from "@/components/structures/StructureDesigner";
import DesignerComingSoon from "@/components/structures/DesignerComingSoon";
import { designerAccount, designerOpenToAll } from "@/lib/server/designer-access";
import { getStructureProject } from "@/app/actions/structure-projects";

export const dynamic = "force-dynamic";

export default async function StructuresPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const account = await designerAccount();
  if (!account && !designerOpenToAll()) return <DesignerComingSoon />;
  const { project: projectId } = await searchParams;
  const got = account && typeof projectId === "string" ? await getStructureProject(projectId) : null;
  return <StructureDesigner account={account ? { id: account.id, name: account.name } : null} project={got?.ok ? got.project : null} />;
}
