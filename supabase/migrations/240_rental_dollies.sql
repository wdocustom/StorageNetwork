-- ═══════════════════════════════════════════════════════════════════════════
-- Migration 240: Dolly counts for rental businesses
--
-- A business can say how many dollies it owns (rental_dolly_stock; not set →
-- not tracked), how many come with each package (dolly_count), and which
-- extras add one (adds_dollies, in the extras JSON). Each booking keeps how
-- many it takes.
--
-- claim_rental_dates is claim_tote_dates plus the dollies, in one locked
-- step. Short on either, the booking comes in as a request for the owner's
-- OK (migration 216), never turned away.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE public.tote_businesses
  ADD COLUMN IF NOT EXISTS rental_dolly_stock integer
    CHECK (rental_dolly_stock IS NULL OR rental_dolly_stock BETWEEN 0 AND 100000);
ALTER TABLE public.tote_business_packages
  ADD COLUMN IF NOT EXISTS dolly_count integer NOT NULL DEFAULT 0 CHECK (dolly_count BETWEEN 0 AND 100);
ALTER TABLE public.tote_business_bookings
  ADD COLUMN IF NOT EXISTS dolly_count integer NOT NULL DEFAULT 0 CHECK (dolly_count >= 0);

-- Dollies committed on each day: the same rentals tote_daily_use counts.
-- (The few minutes a customer spends on the form don't hold dollies.)
CREATE OR REPLACE FUNCTION public.dolly_daily_use(
  p_business uuid, p_from date, p_to date, p_exclude uuid DEFAULT NULL
)
RETURNS TABLE(day date, dollies integer)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT d::date AS day,
    COALESCE((
      SELECT SUM(k.dolly_count)
      FROM public.tote_business_bookings k
      WHERE k.business_id = p_business
        AND k.id IS DISTINCT FROM p_exclude
        AND NOT k.is_seed
        AND k.status IN ('requested', 'confirmed', 'delivered')
        AND (k.payment_status IS DISTINCT FROM 'pending' OR k.hold_expires_at > now())
        AND (k.needs_approval_at IS NULL OR k.approved_at IS NOT NULL)
        AND k.delivery_date IS NOT NULL
        AND k.delivery_date <= d::date
        AND k.pickup_date >= d::date
    ), 0)::int AS dollies
  FROM generate_series(p_from, p_to, interval '1 day') AS d
  ORDER BY d;
$$;

-- Save a rental's dates and say whether its totes and dollies fit. Short on
-- dollies only, the dates are saved and ok is false: the caller marks the
-- booking as needing the owner's OK.
CREATE OR REPLACE FUNCTION public.claim_rental_dates(
  p_booking uuid, p_delivery date, p_pickup date,
  p_hold uuid DEFAULT NULL, p_token uuid DEFAULT NULL, p_hold_minutes integer DEFAULT NULL
)
RETURNS TABLE(ok boolean, totes_short integer, dollies_short integer)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_biz uuid;
  v_totes int;
  v_dollies int;
  v_stock int;
  v_peak int := 0;
  v_fit record;
  v_totes_short int := 0;
  v_dollies_short int := 0;
BEGIN
  SELECT b.business_id, b.tote_count, b.dolly_count INTO v_biz, v_totes, v_dollies
  FROM public.tote_business_bookings b
  WHERE b.id = p_booking;
  IF v_biz IS NULL THEN
    RETURN QUERY SELECT false, 0, 0;
    RETURN;
  END IF;

  -- Locked until this finishes, so two bookings can't take the last dolly
  SELECT b.rental_dolly_stock INTO v_stock FROM public.tote_businesses b WHERE b.id = v_biz FOR UPDATE;
  SELECT * INTO v_fit FROM public.claim_tote_dates(p_booking, p_delivery, p_pickup, p_hold, p_token, p_hold_minutes);
  IF NOT v_fit.ok THEN
    v_totes_short := GREATEST(v_totes - COALESCE(v_fit.free, 0), 1);
  END IF;

  IF v_stock IS NOT NULL AND v_dollies > 0 THEN
    SELECT COALESCE(MAX(u.dollies), 0) INTO v_peak
    FROM public.dolly_daily_use(v_biz, p_delivery, p_pickup, p_booking) u;
    v_dollies_short := GREATEST(v_peak + v_dollies - v_stock, 0);
  END IF;

  RETURN QUERY SELECT v_totes_short = 0 AND v_dollies_short = 0, v_totes_short, v_dollies_short;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.dolly_daily_use(uuid, date, date, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.claim_rental_dates(uuid, date, date, uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dolly_daily_use(uuid, date, date, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_rental_dates(uuid, date, date, uuid, uuid, integer) TO service_role;
