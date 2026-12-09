import KindLanding, { kindMetadata } from "../KindLanding";
import { KIND_PAGES } from "@/lib/schema/structure-kinds";

// /sheds-and-coops/chicken-coops — DIY chicken coop plans (see KindLanding)
export const metadata = kindMetadata(KIND_PAGES["chicken-coops"]);

export default function ChickenCoopsPage() {
  return <KindLanding page={KIND_PAGES["chicken-coops"]} />;
}
