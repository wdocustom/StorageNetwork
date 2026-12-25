-- Marketing emails to plan buyers (campaigns named "upsell_…").
-- id: the token in that email's unsubscribe link (/api/unsubscribe-marketing).
-- message_id: Cloudflare's id for the email that went out.
ALTER TABLE plan_buyer_campaigns
  ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS message_id text;

CREATE UNIQUE INDEX IF NOT EXISTS plan_buyer_campaigns_id_key ON plan_buyer_campaigns (id);
