-- Installer Marketing tab: the "Get found locally" playbook's progress.
-- { "done": ["google-profile", ...], "googleReviewUrl": "https://g.page/r/..." }
-- Written only by the installer's own server action (service role).
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS marketing_playbook jsonb NOT NULL DEFAULT '{}'::jsonb;
