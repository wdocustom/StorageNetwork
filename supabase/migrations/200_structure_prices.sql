-- Shed and coop designer prices.
--
-- structure_area_prices: Home Depot prices looked up for an area (the
-- first three digits of a ZIP: nearby ZIPs shop at the same store), one
-- row per item. Shared by every visitor, so an area is searched once, not
-- once per visit. status:
--   found    item holds the price; refreshed after 30 days
--   missing  the search didn't find it; asked again after 7 days
--   failed   the search errored; asked again after an hour
--   pending  a lookup is running now (claimed by claim_structure_price_lookups)
--
-- structure_price_budget: search batches started per day, across the site.
-- claim_structure_price_lookups won't start more than the day's cap, so a
-- busy day can't run up the Gemini search bill.
--
-- installer_material_prices: an installer's own price for a material (by
-- the designer's price key). In the designer they win over Home Depot
-- prices, for that installer only. Set from the designer's shopping list.
--
-- RLS on, no policies: only server code with the service client touches these.

CREATE TABLE IF NOT EXISTS public.structure_area_prices (
  area text NOT NULL CHECK (area ~ '^[0-9]{3}$'),
  key text NOT NULL,
  status text NOT NULL CHECK (status IN ('found', 'missing', 'failed', 'pending')),
  item jsonb,
  zip text,
  checked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (area, key)
);
ALTER TABLE public.structure_area_prices ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.structure_price_budget (
  day date PRIMARY KEY,
  batches integer NOT NULL DEFAULT 0
);
ALTER TABLE public.structure_price_budget ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.installer_material_prices (
  installer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  key text NOT NULL CHECK (length(key) BETWEEN 1 AND 80),
  price numeric(10,2) NOT NULL CHECK (price > 0 AND price < 100000),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (installer_id, key)
);
ALTER TABLE public.installer_material_prices ENABLE ROW LEVEL SECURITY;

-- Claim the items of an area that are due for a search, within today's cap.
-- Returns the keys claimed (now 'pending'); the caller searches them in
-- batches of p_batch_size and writes the answers back. Atomic: two visitors
-- asking at once don't both search, and the cap holds under load.
CREATE OR REPLACE FUNCTION public.claim_structure_price_lookups(
  p_area text,
  p_zip text,
  p_keys text[],
  p_batch_size integer,
  p_daily_batches integer
) RETURNS text[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_used integer;
  v_room integer;
  v_due text[];
  v_claimed text[];
BEGIN
  INSERT INTO structure_price_budget (day, batches) VALUES (current_date, 0) ON CONFLICT (day) DO NOTHING;
  SELECT batches INTO v_used FROM structure_price_budget WHERE day = current_date FOR UPDATE;

  SELECT coalesce(array_agg(k ORDER BY k), '{}') INTO v_due
  FROM unnest(p_keys) AS k
  WHERE NOT EXISTS (
    SELECT 1 FROM structure_area_prices p
    WHERE p.area = p_area AND p.key = k
      AND (
        (p.status = 'found' AND p.checked_at > now() - interval '30 days')
        OR (p.status = 'missing' AND p.checked_at > now() - interval '7 days')
        OR (p.status = 'failed' AND p.checked_at > now() - interval '1 hour')
        OR (p.status = 'pending' AND p.checked_at > now() - interval '5 minutes')
      )
  );

  v_room := greatest(p_daily_batches - v_used, 0) * p_batch_size;
  v_claimed := v_due[1:least(coalesce(array_length(v_due, 1), 0), v_room)];
  IF coalesce(array_length(v_claimed, 1), 0) = 0 THEN
    RETURN '{}';
  END IF;

  -- A found price stays readable while it's refreshed: only its status and time change
  INSERT INTO structure_area_prices (area, key, status, zip, checked_at)
  SELECT p_area, k, 'pending', p_zip, now() FROM unnest(v_claimed) AS k
  ON CONFLICT (area, key) DO UPDATE SET status = 'pending', zip = excluded.zip, checked_at = now();

  UPDATE structure_price_budget
  SET batches = batches + ceil(array_length(v_claimed, 1)::numeric / p_batch_size)::integer
  WHERE day = current_date;

  RETURN v_claimed;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_structure_price_lookups(text, text, text[], integer, integer) FROM PUBLIC, anon, authenticated;
