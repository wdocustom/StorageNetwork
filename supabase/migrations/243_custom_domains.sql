-- A rental business's own domain on its booking site (src/lib/site-domain.ts).
-- custom_domain is the address that's connected and working right now
-- ("www.example.com"); the setup in progress lives in the table. Additive.

ALTER TABLE public.tote_businesses
  ADD COLUMN IF NOT EXISTS custom_domain text;

-- One business per connected address
CREATE UNIQUE INDEX IF NOT EXISTS tote_businesses_custom_domain_key
  ON public.tote_businesses (custom_domain) WHERE custom_domain IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.tote_business_domains (
  business_id  uuid PRIMARY KEY REFERENCES public.tote_businesses(id) ON DELETE CASCADE,
  -- The domain they own ("example.com") and the address the site uses on it
  zone         text NOT NULL,
  host         text NOT NULL,
  -- What their record points at: their storage-network.app address when they started
  target       text NOT NULL,
  -- Where the domain's settings are kept (src/lib/site-domain.ts PROVIDERS)
  provider     text,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'live')),
  -- What's in the way, when we know (see PROBLEMS)
  problem      text,
  -- example.com without www reaches the site too
  root_ok      boolean NOT NULL DEFAULT false,
  -- When a connected domain first stopped pointing here
  missed_at    timestamptz,
  nudged_at    timestamptz,
  checked_at   timestamptz,
  live_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tote_business_domains_host_idx ON public.tote_business_domains (host);

-- Server only
ALTER TABLE public.tote_business_domains ENABLE ROW LEVEL SECURITY;
