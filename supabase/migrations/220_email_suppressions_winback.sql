-- ═══════════════════════════════════════════════════════════════════════════
-- Do-not-email list, and the win-back sequence for dormant installers
--
-- email_suppressions: addresses we never email again (they bounced, or the
-- mailbox is gone). sendTransactionalEmail checks it before every send, so
-- nothing reaches Cloudflare or the Resend fallback for these addresses.
-- Service role only (no RLS policies).
--
-- Win-back: an installer idle 60+ days gets a "here's what you're missing"
-- email instead of the weekly digest, a last notice 14 days later, then their
-- emails pause 7 days after that. Signing in (any stamp of last_login_at)
-- resets the sequence and, if they were paused by it, turns emails back on.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS email_suppressions (
  email text PRIMARY KEY CHECK (email = lower(email)),
  reason text NOT NULL DEFAULT 'bounced',
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE email_suppressions ENABLE ROW LEVEL SECURITY;

-- Bounced in December 2026 (Cloudflare Email Sending suppressions)
INSERT INTO email_suppressions (email, reason, note) VALUES
  ('john@curtishandymanservices.com', 'bounced', 'Cloudflare suppression, Dec 2026'),
  ('hello@rainandtimberco.com', 'bounced', 'Cloudflare suppression, Dec 2026'),
  ('driers.guano_3y@icloud.com', 'bounced', 'Cloudflare suppression, Dec 2026'),
  ('austinwoodworking5@gmail.com', 'bounced', 'Cloudflare suppression, Dec 2026')
ON CONFLICT (email) DO NOTHING;

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS winback_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS winback_final_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS winback_paused_at timestamptz,
  ADD COLUMN IF NOT EXISTS winback_kept_at timestamptz;

-- Back from dormancy: a new sign-in clears the sequence, and turns the
-- digest back on only if the win-back paused it (not if they unsubscribed)
CREATE OR REPLACE FUNCTION profiles_winback_on_login() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.last_login_at IS DISTINCT FROM OLD.last_login_at AND NEW.last_login_at IS NOT NULL THEN
    IF OLD.winback_paused_at IS NOT NULL THEN
      NEW.weekly_digest_opted_out := false;
    END IF;
    NEW.winback_sent_at := NULL;
    NEW.winback_final_sent_at := NULL;
    NEW.winback_paused_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_winback_on_login ON profiles;
CREATE TRIGGER profiles_winback_on_login
  BEFORE UPDATE OF last_login_at ON profiles
  FOR EACH ROW EXECUTE FUNCTION profiles_winback_on_login();
