import KindLanding, { kindMetadata } from "../KindLanding";
import { KIND_PAGES } from "@/lib/schema/structure-kinds";

// /sheds-and-coops/sheds — DIY shed plans (see KindLanding)
export const metadata = kindMetadata(KIND_PAGES.sheds);

export default function ShedsPage() {
  return <KindLanding page={KIND_PAGES.sheds} />;
}
