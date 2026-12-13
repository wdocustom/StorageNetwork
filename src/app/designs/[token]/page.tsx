import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import DesignView from "@/components/structures/DesignView";
import { fulfilDesignCheckout, loadDesign } from "@/lib/server/design-unlock";
import { projectHeadline } from "@/lib/structures/projects";
import { frameStructure } from "@/lib/structures/framing";
import { takeoff } from "@/lib/structures/pricing/takeoff";
import { buildSurfaces } from "@/lib/structures/render/surfaces";

// ═══════════════════════════════════════════════════════════════════════════
// /designs/<token> — a homeowner's unlocked shed or coop design ($29)
//
// The link is the share: whoever has it sees the design in 3D, every choice
// and the priced materials list, and can download the PDF. Stripe sends the
// buyer back here with ?session_id=, which marks it paid if the webhook
// hasn't yet. Never indexed.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const d = await loadDesign(token);
  const title = d ? `${d.name} | Storage Network` : "Design | Storage Network";
  const description = d ? `${projectHeadline(d.spec)}, designed in 3D. See every choice and the materials list.` : undefined;
  return { title, description, robots: { index: false, follow: false }, alternates: { canonical: null }, openGraph: { title, description, type: "website" } };
}

export default async function DesignPage({ params, searchParams }: Props) {
  const { token } = await params;
  const { session_id: sessionId } = await searchParams;
  let design = await loadDesign(token);
  if (!design) notFound();
  if (!design.paid && sessionId) {
    const paid = await fulfilDesignCheckout(sessionId, token).catch(() => false);
    // Drop the session from the address once it has done its job
    if (paid) redirect(`/designs/${token}?paid=1`);
  }
  design = await loadDesign(token);
  if (!design) notFound();
  if (!design.paid) {
    return (
      <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center px-5 py-16 text-white">
        <h1 className="text-2xl font-extrabold">This design isn&apos;t unlocked yet</h1>
        <p className="mt-3 text-slate-200">If you just paid, give it a minute and reload this page. If checkout was canceled, your design is still in the designer on the device you made it on.</p>
        <Link href="/plans/structures" className="mt-6 inline-flex min-h-11 w-fit items-center rounded-xl bg-yellow-400 px-5 font-semibold text-slate-950 hover:bg-yellow-300">
          Back to the designer
        </Link>
      </main>
    );
  }
  const { paid } = await searchParams;
  // The materials list is worked out here, on the server: its counting rules stay off the page
  const framing = frameStructure(design.spec);
  const materials = takeoff(design.spec, framing, buildSurfaces(design.spec, framing));
  return <DesignView token={design.token} name={design.name} spec={design.spec} materials={materials} justPaid={paid === "1"} />;
}
