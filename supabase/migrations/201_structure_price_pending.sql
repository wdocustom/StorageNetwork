-- A price lookup that never reported back (the request was cut off
-- mid-search) is retried after 6 hours, not 5 minutes, so a request that
-- keeps getting cut off can't pay for the same searches over and over.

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
        OR (p.status = 'pending' AND p.checked_at > now() - interval '6 hours')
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
