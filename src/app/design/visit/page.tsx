import DesignView, { type DesignParams } from "../DesignView";
import { metadata } from "../page";

// /design for a link that names an installer, a ZIP, a saved quote… (see
// ../page). The middleware shows it at /design; nothing links here.
export { metadata };
export const dynamic = "force-dynamic";

export default async function DesignVisitPage({ searchParams }: { searchParams: Promise<DesignParams> }) {
  return <DesignView params={await searchParams} />;
}
