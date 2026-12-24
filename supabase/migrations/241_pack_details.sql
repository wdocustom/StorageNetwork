-- What we learned about a tote rental business while building its lead pack
-- (phone, socials, ZIP, extras, FAQ, how it takes bookings…), so signup can
-- fill in their settings. See src/lib/pack-details.ts. Additive.

ALTER TABLE public.tote_lead_packs
  ADD COLUMN IF NOT EXISTS details jsonb,
  -- When their website was read; null: not yet
  ADD COLUMN IF NOT EXISTS details_at timestamptz,
  ADD COLUMN IF NOT EXISTS details_tries smallint NOT NULL DEFAULT 0;

-- What Grokbot saw on their profile
ALTER TABLE public.tote_prospects
  ADD COLUMN IF NOT EXISTS details jsonb;

-- What we filled in for a business, for its "check these" card:
-- { "fields": ["contact_phone", …], "samplePrices": true, "seen": false, "packToken": "…" }
ALTER TABLE public.tote_businesses
  ADD COLUMN IF NOT EXISTS prefilled jsonb;
