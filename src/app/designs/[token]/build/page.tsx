import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import StructureGuide from "@/components/structures/StructureGuide";
import { loadDesign } from "@/lib/server/design-unlock";
import { structureGuideData } from "@/lib/server/structure-guide";

// ═══════════════════════════════════════════════════════════════════════════
// /designs/<token>/build — the 3D build guide for an unlocked shed or coop
//
// Same link rules as the design page: whoever has it can follow the build.
// ?step=<id> opens one step (the plans' step pages link here). Never indexed.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const d = await loadDesign(token);
  const title = d ? `Build guide: ${d.name} | Storage Network` : "Build guide | Storage Network";
  return { title, robots: { index: false, follow: false }, alternates: { canonical: null } };
}

export default async function BuildGuidePage({ params }: Props) {
  const { token } = await params;
  const design = await loadDesign(token);
  if (!design) notFound();
  if (!design.paid) {
    return (
      <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center px-5 py-16 text-white">
        <h1 className="text-2xl font-extrabold">This design isn&apos;t unlocked yet</h1>
        <p className="mt-3 text-slate-200">The build guide comes with an unlocked design. If you just paid, give it a minute and reload this page.</p>
        <Link href="/plans/structures" className="mt-6 inline-flex min-h-11 w-fit items-center rounded-xl bg-yellow-400 px-5 font-semibold text-slate-950 hover:bg-yellow-300">
          Back to the designer
        </Link>
      </main>
    );
  }
  return <StructureGuide source={{ design: design.token }} name={design.name} spec={design.spec} data={structureGuideData(design.spec)} backHref={`/designs/${design.token}`} backLabel="Back to the design" />;
}
