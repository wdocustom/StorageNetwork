import { NextRequest, NextResponse } from "next/server";
import { finderAuthorized } from "@/lib/server/max-leads/auth";
import { inSeason } from "@/lib/max-audiences";
import { livePlaybook, recentChanges, saveChanges, undoChange } from "@/lib/server/max-playbook";
import { checkMessage, FLAG_REASON, PAY_RULE } from "@/lib/max-playbook";

export const dynamic = "force-dynamic";

// The MAX outreach playbook, shared with Grokbot (same key as /ingest).
//
// GET  the live playbook: every audience (who, where, what to look for, the
//      angle, hook and partner pitch) and the rules, plus recent changes with
//      what was blocked and why. Read it at the start of every run.
// POST { changes: [...] } to change it. Live at once, except changes that
//      offer anyone payment for referrals, put a link in a comment, or
//      mention AI: those are blocked and never served.
//      { undo: "<change id>" } takes a live change back.
//      { check: "<text>", channel: "comment" | "dm" } checks a comment or DM
//      before posting it: ok, or what to fix.

export async function GET(req: NextRequest) {
  if (!finderAuthorized(req)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  try {
    const month = new Date().getUTCMonth() + 1;
    const p = await livePlaybook();
    return NextResponse.json({
      success: true,
      updatedAt: new Date().toISOString(),
      rules: p.rules,
      audiences: p.audiences.map((a) => ({ ...a, pitch: a.pitch ?? null, sensitive: !!a.sensitive, inSeason: inSeason(a, month) })),
      recentChanges: await recentChanges(30),
    });
  } catch (err) {
    console.error("[max-leads/playbook] GET failed:", err);
    return NextResponse.json({ success: false, error: "Couldn't load the playbook." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!finderAuthorized(req)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  let body: { changes?: unknown; undo?: unknown; check?: unknown; channel?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Send JSON." }, { status: 400 });
  }
  try {
    if (typeof body.check === "string") {
      const flags = checkMessage(body.check, body.channel === "dm" ? "dm" : "comment");
      return NextResponse.json({ success: true, ok: flags.length === 0, problems: flags.map((f) => ({ flag: f, fix: f === "pay" ? PAY_RULE : FLAG_REASON[f] })) });
    }
    if (typeof body.undo === "string") {
      const ok = await undoChange(body.undo);
      return NextResponse.json({ success: ok, ...(ok ? {} : { error: "No live change with that id." }) }, { status: ok ? 200 : 404 });
    }
    if (!Array.isArray(body.changes) || body.changes.length === 0) return NextResponse.json({ success: false, error: "Send { changes: [...] }." }, { status: 400 });
    const results = await saveChanges(body.changes);
    return NextResponse.json({
      success: true,
      live: results.filter((r) => r.status === "live").length,
      blocked: results.filter((r) => r.status === "blocked").length,
      rejected: results.filter((r) => r.status === "rejected").length,
      results,
    });
  } catch (err) {
    console.error("[max-leads/playbook] POST failed:", err);
    return NextResponse.json({ success: false, error: "Couldn't save the changes." }, { status: 500 });
  }
}
