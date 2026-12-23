// ═══════════════════════════════════════════════════════════════════════════
// Setup emails: a new tote rental business that hasn't gone live gets up to
// three, on days 1, 3 and 7. Only businesses that signed up on their own
// after this shipped (setup_email_step is null for everyone else).
// ═══════════════════════════════════════════════════════════════════════════

const HOUR = 3_600_000;
/** Hours after signup each email is due. A little under the day count, since the job runs once a day. */
export const SETUP_EMAIL_HOURS = [20, 68, 164] as const;
/** Emails are at least this far apart, even if the job missed some days */
const MIN_GAP_HOURS = 40;
/** After this, leave them be */
export const SETUP_EMAIL_MAX_DAYS = 21;

export interface SetupEmailRow {
  created_at: string;
  status: string;
  setup_email_step: number | null;
  setup_email_at: string | null;
  setup_emails_off: boolean | null;
  contact_email: string | null;
  network_id: string | null;
  max_only: boolean | null;
}

/** Which email to send now (1, 2 or 3), or null */
export function setupEmailDue(b: SetupEmailRow, now: number): 1 | 2 | 3 | null {
  if (b.setup_email_step === null || b.setup_emails_off || b.status !== "draft" || !b.contact_email || b.network_id || b.max_only) return null;
  const step = b.setup_email_step;
  if (step < 0 || step >= SETUP_EMAIL_HOURS.length) return null;
  const age = now - Date.parse(b.created_at);
  if (age < SETUP_EMAIL_HOURS[step] * HOUR || age > SETUP_EMAIL_MAX_DAYS * 24 * HOUR) return null;
  if (b.setup_email_at && now - Date.parse(b.setup_email_at) < MIN_GAP_HOURS * HOUR) return null;
  return (step + 1) as 1 | 2 | 3;
}
