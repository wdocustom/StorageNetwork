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

-- ── Hand-offs from our finder ────────────────────────────────────────────
-- Our finder (Grokbot) finds people, talks with them from the Storage
-- Network account and warms them up. When someone is ready to book (or
-- planning a move and happy to be contacted), it hands them off here
-- (POST /api/max-leads/handoff). The business sees each one: in Contacts
-- and the dashboard for businesses on Storage Network, on the private page
-- (/max/<token>) for outside clients, and by email. A finder that hears
-- back later ("we're ready now") sends the same handoff again with the
-- same key; that updates it and tells the business.

-- Outside clients' starting price, for the finder to quote (no packages here)
ALTER TABLE tote_businesses ADD COLUMN IF NOT EXISTS max_from_cents integer;
-- Outside clients' delivery radius from their home ZIP (service_zips is built from it)
ALTER TABLE tote_businesses ADD COLUMN IF NOT EXISTS max_radius_miles integer;

-- The finder reached out on this find (its reply or message)
ALTER TABLE max_leads ADD COLUMN IF NOT EXISTS replied_at timestamptz;
ALTER TABLE max_leads ADD COLUMN IF NOT EXISTS reply_url text;

CREATE TABLE IF NOT EXISTS max_handoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES tote_businesses (id) ON DELETE CASCADE,
  max_lead_id uuid REFERENCES max_leads (id) ON DELETE SET NULL,
  -- The finder's own id for this person: resending updates, never duplicates
  external_key text NOT NULL,
  readiness text NOT NULL DEFAULT 'ready' CHECK (readiness IN ('ready', 'planning')),
  name text,
  email text,
  phone text,
  -- Where the conversation is: platform, their handle and profile, the thread
  source text,
  handle text,
  profile_url text,
  conversation_url text,
  contact_by text CHECK (contact_by IN ('call', 'email', 'message')),
  zip text,
  to_zip text,
  move_date date,
  home_size text,
  totes integer,
  worries text[] NOT NULL DEFAULT '{}',
  -- What the finder learned, in a few sentences, for the business
  summary text,
  audience text,
  contact_id uuid REFERENCES tote_business_contacts (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'booked', 'not_a_fit')),
  status_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, external_key)
);
CREATE INDEX IF NOT EXISTS max_handoffs_business_idx ON max_handoffs (business_id, created_at DESC);
ALTER TABLE max_handoffs ENABLE ROW LEVEL SECURITY;
