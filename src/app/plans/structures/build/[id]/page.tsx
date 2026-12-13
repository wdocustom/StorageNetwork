import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getStructureProject } from "@/app/actions/structure-projects";
import StructureGuide from "@/components/structures/StructureGuide";
import { getAuthenticatedUser } from "@/lib/auth";
import { structureGuideData } from "@/lib/server/structure-guide";

// ═══════════════════════════════════════════════════════════════════════════
// /plans/structures/build/<project id> — the 3D build guide for one of an
// installer's own shed or coop projects, for them and their crew on site.
// Signed in, designer access, and the project theirs: the same check every
// project action makes. Never indexed.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Build guide | Storage Network", robots: { index: false, follow: false } };

type Props = { params: Promise<{ id: string }> };

export default async function ProjectBuildGuidePage({ params }: Props) {
  const { id } = await params;
  const user = await getAuthenticatedUser().catch(() => null);
  if (!user) redirect(`/login?redirect=${encodeURIComponent(`/plans/structures/build/${id}`)}`);
  const res = await getStructureProject(id);
  if (!res.ok) {
    return (
      <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center px-5 py-16 text-white">
        <h1 className="text-2xl font-extrabold">This build guide isn&apos;t open to you</h1>
        <p className="mt-3 text-slate-200">{res.error}</p>
        <Link href="/plans/structures" className="mt-6 inline-flex min-h-11 w-fit items-center rounded-xl bg-yellow-400 px-5 font-semibold text-slate-950 hover:bg-yellow-300">
          Open the designer
        </Link>
      </main>
    );
  }
  const p = res.project;
  return <StructureGuide source={{ project: p.id }} name={p.name} spec={p.spec} data={structureGuideData(p.spec)} backHref={`/plans/structures?project=${p.id}`} backLabel="Back to the project" sharedDone={Object.keys(p.buildDone)} />;
}
