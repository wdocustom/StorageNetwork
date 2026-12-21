-- ═══════════════════════════════════════════════════════════════════════════
-- MAX Marketing leads: two streams for tote rental businesses with MAX
-- Marketing on, only inside the ZIPs they deliver to (service_zips).
--
-- Finds come from our outside finder (POST /api/max-leads/ingest), which
-- reads public social posts:
--   listing_agent  a realtor's public "Just listed" post. The agent is also
--                  added to Sales contacts (source 'just_listed_agent').
--                  Outreach: a closing-gift email draft and a short comment
--                  for their post.
--   moving_post    someone posting publicly that they're moving or need
--                  boxes. Draft reply only; we never post for anyone.
--
-- Dedupe: source_key (the canonical post URL) is unique per business; a
-- moving post goes to one business only. Agents: the engine skips an agent
-- seen for that business within the cooldown (30 days).
-- Service role only (no RLS policies).
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS max_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES tote_businesses(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('listing_agent', 'moving_post')),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'dismissed', 'converted')),
  -- 'instagram', 'facebook', 'tiktok', 'reddit', ...
  source text NOT NULL,
  source_key text NOT NULL,
  source_url text,
  -- Listing agent
  agent_key text,
  agent_name text,
  agent_email text,
  agent_phone text,
  agent_url text,
  brokerage text,
  listing_address text,
  listed_on date,
  contact_id uuid REFERENCES tote_business_contacts(id) ON DELETE SET NULL,
  -- Moving post
  title text,
  snippet text,
  author text,
  posted_at timestamptz,
  score integer,
  -- Where it matched
  matched_zip text,
  matched_city text,
  -- Drafted outreach
  draft_subject text,
  draft_email text,
  draft_social text,
  draft_reply text,
  -- Unsubscribe link in a sent email
  token uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  sent_at timestamptz,
  status_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, kind, source_key)
);
ALTER TABLE max_leads ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS max_leads_business_idx ON max_leads (business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS max_leads_agent_idx ON max_leads (business_id, agent_key, created_at DESC) WHERE agent_key IS NOT NULL;
-- One business per public post
CREATE UNIQUE INDEX IF NOT EXISTS max_leads_post_once ON max_leads (source_key) WHERE kind = 'moving_post';

-- Email new listing agents automatically (owner's switch; off by default)
ALTER TABLE tote_businesses ADD COLUMN IF NOT EXISTS max_leads_auto_send boolean NOT NULL DEFAULT false;

-- Where a Sales contact came from ('just_listed_agent'; null = added by hand)
ALTER TABLE tote_business_contacts ADD COLUMN IF NOT EXISTS source text;
