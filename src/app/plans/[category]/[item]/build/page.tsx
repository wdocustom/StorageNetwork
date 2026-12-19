import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import ChairBuild from "@/components/chair/ChairBuild";
import { lowBoyChair } from "@/lib/server/chair-low-boy";
import { getServiceClient } from "@/lib/supabase-server";
import { isKnownPlanDevice } from "@/lib/server/plan-device";
import { checkChairPlanAccess } from "@/app/actions/chair-plans";
import { CHAIR_PLAN_ID, CHAIR_BUILD_PATH, CHAIR_SALES_PATH } from "@/lib/chair/paths";

// ═══════════════════════════════════════════════════════════════════════════
// /plans/outdoor/adirondack-chair/build — the Low Boy chair's 3D build guide
// and printable plans, for someone who bought them:
//   ?token=<access token>   a retail buyer (the link in their email); the
//                           device check runs at /plans/access first
//   signed in               an installer who bought the plans, or an admin
// Anyone else goes to the chair's sales page. The model is worked out here
// on the server and sent as data, so it never ships in a public bundle.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Low Boy Adirondack Chair: 3D Build Guide | Storage Network",
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};

type Props = {
  params: Promise<{ category: string; item: string }>;
  searchParams: Promise<{ token?: string; tab?: string; step?: string }>;
};

async function buyerFor(token: string): Promise<{ email: string } | "device" | null> {
  const { data } = await getServiceClient()
    .from("public_plan_purchases")
    .select("email")
    .eq("access_token", token)
    .eq("plan_id", CHAIR_PLAN_ID)
    .maybeSingle();
  if (!data) return null;
  if (!(await isKnownPlanDevice(data.email as string))) return "device";
  return { email: data.email as string };
}

export default async function ChairBuildPage({ params, searchParams }: Props) {
  const { category, item } = await params;
  if (`/plans/${category}/${item}/build` !== CHAIR_BUILD_PATH) notFound();
  const { token, tab, step } = await searchParams;

  let buyer: string | null = null;
  let homeHref = CHAIR_SALES_PATH;
  if (token) {
    const found = await buyerFor(token);
    // A new device confirms with the emailed code on /plans/access, which sends it back here
    if (found === "device") redirect(`/plans/access?token=${encodeURIComponent(token)}`);
    if (!found) redirect(CHAIR_SALES_PATH);
    buyer = found.email;
    homeHref = `/plans/library?token=${encodeURIComponent(token)}`;
  } else if (process.env.NODE_ENV !== "development") {
    // Installers who bought the plans from the dashboard, and admins
    const access = await checkChairPlanAccess().catch(() => null);
    if (!access?.hasAccess) redirect(CHAIR_SALES_PATH);
    homeHref = "/dashboard/chair-plans";
  }

  const model = lowBoyChair();
  const stepNum = Math.max(0, Math.min(model.steps.length - 1, Number(step) || 0));
  return <ChairBuild model={model} buyer={buyer} homeHref={homeHref} initialTab={tab === "plans" ? "plans" : "guide"} initialStep={stepNum} />;
}
