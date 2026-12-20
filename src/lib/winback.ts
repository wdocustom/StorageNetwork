// ═══════════════════════════════════════════════════════════════════════════
// Win-back for dormant installers (the weekly digest cron decides with this)
//
// An installer who hasn't been around for 60 days stops getting the weekly
// scorecard. In its place:
//   1. a win-back email: what's waiting for them, and one tap back in
//   2. 14 days later, a last notice: we'll pause these emails unless they tap
//   3. 7 days after that, their emails pause (weekly_digest_opted_out)
// Signing in resets all of it (a trigger on last_login_at, migration 220),
// and so does tapping "Keep my emails coming" (winback_kept_at).
//
// Fewer emails to inboxes nobody reads is what keeps bounces down: an old
// address is the one most likely to have been shut off.
// ═══════════════════════════════════════════════════════════════════════════

export const WINBACK_IDLE_DAYS = 60;
export const WINBACK_FINAL_AFTER_DAYS = 14;
export const WINBACK_PAUSE_AFTER_DAYS = 7;

const DAY = 24 * 60 * 60 * 1000;

export interface WinbackProfile {
  created_at: string;
  last_login_at: string | null;
  winback_sent_at: string | null;
  winback_final_sent_at: string | null;
  winback_kept_at: string | null;
}

/** What this week's run does for one installer */
export type WinbackStep = "digest" | "winback" | "final" | "pause" | "wait";

const time = (s: string | null) => (s ? new Date(s).getTime() : 0);

/** When they were last around: signed in, tapped "Keep my emails coming", or joined */
export function lastActive(p: WinbackProfile): number {
  return Math.max(time(p.last_login_at), time(p.winback_kept_at), time(p.created_at));
}

export function winbackStep(p: WinbackProfile, now: Date = new Date()): WinbackStep {
  const active = lastActive(p);
  const t = now.getTime();
  if (t - active < WINBACK_IDLE_DAYS * DAY) return "digest";
  // A sequence from before they last came back doesn't count: start over
  const sent = time(p.winback_sent_at) > active ? time(p.winback_sent_at) : 0;
  const final = sent && time(p.winback_final_sent_at) >= sent ? time(p.winback_final_sent_at) : 0;
  if (!sent) return "winback";
  if (!final) return t - sent >= WINBACK_FINAL_AFTER_DAYS * DAY ? "final" : "wait";
  return t - final >= WINBACK_PAUSE_AFTER_DAYS * DAY ? "pause" : "wait";
}

/** "3 months", "5 weeks": how long they've been away, in a sentence */
export function awayFor(p: WinbackProfile, now: Date = new Date()): string {
  const days = Math.floor((now.getTime() - lastActive(p)) / DAY);
  if (days >= 60) return `${Math.floor(days / 30)} months`;
  return `${Math.floor(days / 7)} weeks`;
}
