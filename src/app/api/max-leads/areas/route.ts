import { NextRequest, NextResponse } from "next/server";
import { finderAuthorized } from "@/lib/server/max-leads/auth";
import { marketsFor, maxBusinesses } from "@/lib/server/max-leads/engine";
import { inSeason } from "@/lib/max-audiences";
import { livePlaybook } from "@/lib/server/max-playbook";
import { businessFacts } from "@/lib/server/max-handoffs";
import { COMMENT_GUIDE } from "@/lib/max-leads";

export const dynamic = "force-dynamic";

// GET /api/max-leads/areas — where our outside finder should look: every
// city (and its ZIPs) that a business with MAX Marketing delivers to (live
// on Storage Network, or an outside client). Changes as businesses join,
// expand or turn MAX Marketing off. Same key as /api/max-leads/ingest.
//
// Also who to look for (audiences: send finds as kind "audience" with the
// key), with "inSeason" for this month so the finder can weight its time,
// and each business's public facts (name, link, prices, ZIPs) so the
// finder can answer people's questions while it warms them up, and how to
// comment for them (comments: rules and templates, no links).

export async function GET(req: NextRequest) {
  if (!finderAuthorized(req)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  try {
    const businesses = await maxBusinesses();
    const markets = marketsFor(businesses);
    const month = new Date().getUTCMonth() + 1;
    // The live playbook: code defaults plus Grokbot's changes (/api/max-leads/playbook)
    const playbook = await livePlaybook();
    const audiences = playbook.audiences.map((a) => ({
      key: a.key,
      group: a.group,
      label: a.label,
      who: a.who,
      hook: a.hook,
      // Partners: what to say about the business after naming it
      pitch: a.pitch ?? null,
      lookFor: a.lookFor,
      where: a.where,
      approach: a.approach,
      sensitive: !!a.sensitive,
      inSeason: inSeason(a, month),
    }));
    return NextResponse.json({ success: true, updatedAt: new Date().toISOString(), lookbackDays: 7, audienceLookbackDays: 14, markets, businesses: await businessFacts(businesses), audiences, comments: { ...COMMENT_GUIDE, rules: playbook.rules } });
  } catch (err) {
    console.error("[max-leads/areas] failed:", err);
    return NextResponse.json({ success: false, error: "Couldn't load areas." }, { status: 500 });
  }
}
