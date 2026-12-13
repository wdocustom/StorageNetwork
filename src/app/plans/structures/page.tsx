// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — /plans/structures
//
// The shed and coop designer. The page is only a shell: state is in
// useStructureDesigner, the frame in @/lib/structures.
//
// Installers with designer access (and admins) get the full designer with
// projects; ?project=<id> opens one of theirs. Everyone else designs for
// free and unlocks a design ($29) to share it or download its PDF.
// An installer's own material prices (set in the shopping list) price their materials list.
// An admin in customer view (?view=customer) gets the public designer, as a
// homeowner sees it: no projects, no exact cuts.
// ═══════════════════════════════════════════════════════════════════════════

import StructureDesigner from "@/components/structures/StructureDesigner";
import { designerAccount } from "@/lib/server/designer-access";
import { getStructureProject } from "@/app/actions/structure-projects";
import { installerPricesOf } from "@/lib/server/installer-material-prices";
import { viewingAsCustomer } from "@/lib/server/view-mode";

export const dynamic = "force-dynamic";

export default async function StructuresPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const signedIn = await designerAccount();
  // Display only: the public designer is what anyone may use
  const account = signedIn?.admin && (await viewingAsCustomer()) ? null : signedIn;
  const { project: projectId } = await searchParams;
  const [got, prices] = await Promise.all([
    account && typeof projectId === "string" ? getStructureProject(projectId) : null,
    account ? installerPricesOf(account.id) : null,
  ]);
  return <StructureDesigner account={account ? { id: account.id, name: account.name, prices: prices ?? {} } : null} project={got?.ok ? got.project : null} />;
}
