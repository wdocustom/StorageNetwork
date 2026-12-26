import { redirect } from "next/navigation";
import { checkChairPlanAccess } from "@/app/actions/chair-plans";
import { getInstallerDiyPlans } from "@/app/actions/installer-diy-plans";
import { checkJigPlanAccess, verifyJigPlanPurchase } from "@/app/actions/jig-plans";
import { getAuthenticatedUser } from "@/lib/auth";
import GuidesView from "./GuidesView";

type Query = Record<string, string | string[] | undefined>;

export default async function GuidesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login?redirect=/dashboard/guides");

  // Back from paying for the jig plans: save the purchase, then open them
  const q = await searchParams;
  if (q.jig === "success" && typeof q.session_id === "string") {
    const { verified } = await verifyJigPlanPurchase(q.session_id);
    redirect(verified ? "/dashboard/guides?view=jig" : "/dashboard/guides?view=jig&unconfirmed=1");
  }

  // A failed check shows the price, not a broken page
  const no = (err: unknown) => {
    console.error("[Guides]", err);
    return { hasAccess: false };
  };
  const [diy, jig, chair] = await Promise.all([getInstallerDiyPlans(), checkJigPlanAccess().catch(no), checkChairPlanAccess().catch(no)]);
  if (q.view === "chair" && chair.hasAccess) redirect("/dashboard/chair-plans");

  return <GuidesView diy={diy} jigOwned={jig.hasAccess} chairOwned={chair.hasAccess} unconfirmed={q.unconfirmed === "1" && !jig.hasAccess} />;
}
