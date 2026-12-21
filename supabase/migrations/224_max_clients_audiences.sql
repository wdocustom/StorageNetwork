-- ═══════════════════════════════════════════════════════════════════════════
-- MAX Marketing for businesses with their own website ("MAX clients"), and
-- audiences beyond listing agents and moving posts.
--
-- A MAX client is a tote_businesses row with max_only = true: no account
-- (owner_id null), no booking site (status stays 'draft', never listed),
-- links point to external_url. The owner gets a daily email and a private
-- leads page at /max/<max_link_token>. We never email realtors for them.
--
-- max_leads kind 'audience': someone from one of the audiences in
-- src/lib/max-audiences.ts (renovating, college move-out, PCS orders,
-- student housing staff...), with how to reach them (approach) and a draft.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE tote_businesses ALTER COLUMN owner_id DROP NOT NULL;
ALTER TABLE tote_businesses ADD COLUMN IF NOT EXISTS max_only boolean NOT NULL DEFAULT false;
ALTER TABLE tote_businesses ADD COLUMN IF NOT EXISTS external_url text;
ALTER TABLE tote_businesses ADD COLUMN IF NOT EXISTS max_link_token uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE tote_businesses ADD COLUMN IF NOT EXISTS max_digest_sent_at timestamptz;
ALTER TABLE tote_businesses ADD COLUMN IF NOT EXISTS max_client_notes text;
CREATE UNIQUE INDEX IF NOT EXISTS tote_businesses_max_link_token_key ON tote_businesses (max_link_token);
CREATE INDEX IF NOT EXISTS tote_businesses_max_only_idx ON tote_businesses (max_only) WHERE max_only;

ALTER TABLE max_leads DROP CONSTRAINT IF EXISTS max_leads_kind_check;
ALTER TABLE max_leads ADD CONSTRAINT max_leads_kind_check CHECK (kind IN ('listing_agent', 'moving_post', 'audience'));
ALTER TABLE max_leads ADD COLUMN IF NOT EXISTS audience text;
ALTER TABLE max_leads ADD COLUMN IF NOT EXISTS approach text;
ALTER TABLE max_leads ADD COLUMN IF NOT EXISTS org_name text;
-- A person's post goes to one business only, like moving posts
CREATE UNIQUE INDEX IF NOT EXISTS max_leads_audience_source_key ON max_leads (source_key) WHERE kind = 'audience';
