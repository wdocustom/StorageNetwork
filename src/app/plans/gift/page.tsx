import { permanentRedirect } from "next/navigation";
import { TOTE_RACKS_PATH } from "@/lib/tote-plans";

// Gifting lives on the tote racks page ("Give it as a gift", #gift). This
// keeps old /plans/gift links working by opening that section, and keeps
// any ?utm_ tags so the visit is still credited.
export default async function GiftPlansRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) {
    for (const one of Array.isArray(v) ? v : v === undefined ? [] : [v]) params.append(k, one);
  }
  const qs = params.toString();
  permanentRedirect(`${TOTE_RACKS_PATH}${qs ? `?${qs}` : ""}#gift`);
}
