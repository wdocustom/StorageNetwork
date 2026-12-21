-- ═══════════════════════════════════════════════════════════════════════════
-- Tracking tote rental businesses over time (for success stories).
--
-- tote_business_visits: one row per visitor per business per day on its
-- booking site's home page (unique daily visitors), with where they came
-- from (instagram, facebook, google, storage_network, direct, ...).
-- visitor_id is a random id kept in the visitor's browser; no personal data.
--
-- tote_business_snapshots: a business's numbers at a point in time.
--   signup  where it started (taken once, the first day we see it)
--   weekly  each Monday-to-Sunday week (UTC), plus running totals
--   manual  numbers we record by hand (Instagram followers before, ...)
-- Service role only (no RLS policies).
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS tote_business_visits (
  business_id uuid NOT NULL REFERENCES tote_businesses(id) ON DELETE CASCADE,
  day date NOT NULL,
  visitor_id text NOT NULL,
  source text NOT NULL,
  referrer_host text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, day, visitor_id)
);
ALTER TABLE tote_business_visits ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS tote_business_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES tote_businesses(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('signup', 'weekly', 'manual')),
  period_start date NOT NULL,
  period_end date NOT NULL,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, kind, period_start)
);
ALTER TABLE tote_business_snapshots ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS tote_business_snapshots_biz_idx ON tote_business_snapshots (business_id, period_start);
