-- ═══════════════════════════════════════════════════════════════════════════
-- Success stories (/success-stories/<slug>): one per tote rental business,
-- written by an admin. The numbers on the page come from
-- tote_business_snapshots and live counts; this holds the words and pictures.
--   images: [{ url, caption, stage: "before" | "during" | "after" }]
-- Service role only (no RLS policies); the public pages read published rows
-- on the server.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS success_stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES tote_businesses(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  headline text NOT NULL DEFAULT '',
  summary text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  before_note text NOT NULL DEFAULT '',
  quote text NOT NULL DEFAULT '',
  quote_by text NOT NULL DEFAULT '',
  social_url text,
  images jsonb NOT NULL DEFAULT '[]'::jsonb,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE success_stories ENABLE ROW LEVEL SECURITY;
