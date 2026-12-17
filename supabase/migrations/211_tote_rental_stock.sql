-- ═══════════════════════════════════════════════════════════════════════════
-- Migration 211: Overbooking protection — tote stock per rental business
--
-- A business's rental stock is the number its owner sets
-- (rental_tote_stock). Not set → not tracked, no limit (as before). Coded
-- totes aren't used as a fallback: businesses own more totes than they've
-- coded (one live business books ~240 at peak with 147 coded).
--
-- When a customer picks their dates, claim_tote_dates locks the business,
-- finds the busiest day in the range across the business's other rentals,
-- and saves the dates only if this rental's totes still fit. Two customers
-- choosing the same days at the same moment can't both take the last totes.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE public.tote_businesses
  ADD COLUMN IF NOT EXISTS rental_tote_stock integer
    CHECK (rental_tote_stock IS NULL OR rental_tote_stock BETWEEN 0 AND 100000);

-- How many totes the business can rent out at once (NULL: not tracked)
CREATE OR REPLACE FUNCTION public.tote_rental_capacity(p_business uuid)
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT b.rental_tote_stock FROM public.tote_businesses b WHERE b.id = p_business;
$$;

-- Totes committed on each day of a range: rentals with dates that aren't
-- finished or cancelled, by their dates. (Not "out until marked returned":
-- owners don't always mark returns, and a stale status would hold stock
-- forever.) Abandoned online checkouts (payment pending) don't hold totes.
CREATE OR REPLACE FUNCTION public.tote_daily_use(p_business uuid, p_from date, p_to date, p_exclude uuid DEFAULT NULL)
RETURNS TABLE(day date, totes integer)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT d::date AS day, COALESCE(SUM(k.tote_count), 0)::int AS totes
  FROM generate_series(p_from, p_to, interval '1 day') AS d
  LEFT JOIN public.tote_business_bookings k
    ON k.business_id = p_business
   AND k.id IS DISTINCT FROM p_exclude
   AND k.status IN ('requested', 'confirmed', 'delivered')
   AND k.payment_status IS DISTINCT FROM 'pending'
   AND k.delivery_date IS NOT NULL
   AND k.delivery_date <= d::date
   AND k.pickup_date >= d::date
  GROUP BY d
  ORDER BY d;
$$;

-- Save a rental's dates if its totes fit. ok=false → not saved; free is
-- how many totes are left on the busiest day of that range.
CREATE OR REPLACE FUNCTION public.claim_tote_dates(p_booking uuid, p_delivery date, p_pickup date)
RETURNS TABLE(ok boolean, capacity integer, free integer)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_biz uuid;
  v_totes int;
  v_cap int;
  v_peak int := 0;
BEGIN
  SELECT b.business_id, b.tote_count INTO v_biz, v_totes
  FROM public.tote_business_bookings b
  WHERE b.id = p_booking;
  IF v_biz IS NULL THEN
    RETURN QUERY SELECT false, NULL::int, NULL::int;
    RETURN;
  END IF;

  -- One date claim per business at a time
  PERFORM 1 FROM public.tote_businesses WHERE id = v_biz FOR UPDATE;

  v_cap := public.tote_rental_capacity(v_biz);
  IF v_cap IS NOT NULL THEN
    SELECT COALESCE(MAX(u.totes), 0) INTO v_peak
    FROM public.tote_daily_use(v_biz, p_delivery, p_pickup, p_booking) u;
    IF v_peak + v_totes > v_cap THEN
      RETURN QUERY SELECT false, v_cap, GREATEST(v_cap - v_peak, 0);
      RETURN;
    END IF;
  END IF;

  UPDATE public.tote_business_bookings
  SET delivery_date = p_delivery, pickup_date = p_pickup, updated_at = now()
  WHERE id = p_booking;

  RETURN QUERY SELECT true, v_cap, CASE WHEN v_cap IS NULL THEN NULL ELSE v_cap - v_peak - v_totes END;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tote_rental_capacity(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tote_daily_use(uuid, date, date, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.claim_tote_dates(uuid, date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tote_rental_capacity(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.tote_daily_use(uuid, date, date, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_tote_dates(uuid, date, date) TO service_role;
