-- ═══════════════════════════════════════════════════════════════════════════
-- Migration 212: Dates at booking, with a held-for-you timer
--
-- Customers now pick their drop-off day when they book (pickup follows from
-- the rental length). For a business that tracks its stock (migration 211):
--
--   tote_date_holds   — picking a day holds the totes for a few minutes
--                       while they finish the form (the on-page timer)
--   hold_expires_at   — booking with online payment keeps holding them
--                       while they're on the payment page; an abandoned
--                       checkout stops counting when it lapses
--
-- tote_daily_use counts both, so held totes can't be sold twice.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.tote_date_holds (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id    uuid NOT NULL REFERENCES public.tote_businesses(id) ON DELETE CASCADE,
  -- Only the browser that made the hold can release or extend it
  token          uuid NOT NULL DEFAULT gen_random_uuid(),
  totes          integer NOT NULL CHECK (totes > 0),
  delivery_date  date NOT NULL,
  pickup_date    date NOT NULL CHECK (pickup_date >= delivery_date),
  expires_at     timestamptz NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tote_date_holds_business ON public.tote_date_holds (business_id, expires_at);
ALTER TABLE public.tote_date_holds ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tote_business_bookings
  ADD COLUMN IF NOT EXISTS hold_expires_at timestamptz;

-- Totes committed on each day: rentals by their dates (an online checkout
-- only while its hold lasts), plus live holds.
DROP FUNCTION IF EXISTS public.tote_daily_use(uuid, date, date, uuid);
CREATE OR REPLACE FUNCTION public.tote_daily_use(
  p_business uuid, p_from date, p_to date, p_exclude uuid DEFAULT NULL, p_exclude_hold uuid DEFAULT NULL
)
RETURNS TABLE(day date, totes integer)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT d::date AS day,
    (
      COALESCE((
        SELECT SUM(k.tote_count)
        FROM public.tote_business_bookings k
        WHERE k.business_id = p_business
          AND k.id IS DISTINCT FROM p_exclude
          AND k.status IN ('requested', 'confirmed', 'delivered')
          AND (k.payment_status IS DISTINCT FROM 'pending' OR k.hold_expires_at > now())
          AND k.delivery_date IS NOT NULL
          AND k.delivery_date <= d::date
          AND k.pickup_date >= d::date
      ), 0)
      + COALESCE((
        SELECT SUM(h.totes)
        FROM public.tote_date_holds h
        WHERE h.business_id = p_business
          AND h.id IS DISTINCT FROM p_exclude_hold
          AND h.expires_at > now()
          AND h.delivery_date <= d::date
          AND h.pickup_date >= d::date
      ), 0)
    )::int AS totes
  FROM generate_series(p_from, p_to, interval '1 day') AS d
  ORDER BY d;
$$;

-- Hold totes for a customer who's picked their dates. Replaces their
-- previous hold (same id + token). A business that doesn't track stock
-- gets ok with no hold.
CREATE OR REPLACE FUNCTION public.hold_tote_dates(
  p_business uuid, p_hold uuid, p_token uuid, p_totes integer, p_delivery date, p_pickup date, p_minutes integer
)
RETURNS TABLE(ok boolean, capacity integer, free integer, hold_id uuid, hold_token uuid, expires_at timestamptz)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_cap int;
  v_peak int := 0;
  v_hold public.tote_date_holds%ROWTYPE;
BEGIN
  PERFORM 1 FROM public.tote_businesses WHERE id = p_business FOR UPDATE;
  -- Housekeeping, and release this customer's previous hold
  DELETE FROM public.tote_date_holds h WHERE h.business_id = p_business AND h.expires_at < now() - interval '1 day';
  IF p_hold IS NOT NULL THEN
    DELETE FROM public.tote_date_holds h WHERE h.id = p_hold AND h.token = p_token AND h.business_id = p_business;
  END IF;

  v_cap := public.tote_rental_capacity(p_business);
  IF v_cap IS NULL THEN
    RETURN QUERY SELECT true, NULL::int, NULL::int, NULL::uuid, NULL::uuid, NULL::timestamptz;
    RETURN;
  END IF;

  SELECT COALESCE(MAX(u.totes), 0) INTO v_peak FROM public.tote_daily_use(p_business, p_delivery, p_pickup) u;
  IF v_peak + p_totes > v_cap THEN
    RETURN QUERY SELECT false, v_cap, GREATEST(v_cap - v_peak, 0), NULL::uuid, NULL::uuid, NULL::timestamptz;
    RETURN;
  END IF;

  INSERT INTO public.tote_date_holds (business_id, totes, delivery_date, pickup_date, expires_at)
  VALUES (p_business, p_totes, p_delivery, p_pickup, now() + make_interval(mins => LEAST(GREATEST(p_minutes, 1), 60)))
  RETURNING * INTO v_hold;
  RETURN QUERY SELECT true, v_cap, v_cap - v_peak - p_totes, v_hold.id, v_hold.token, v_hold.expires_at;
END;
$$;

-- Save a rental's dates if its totes fit. Releases the customer's hold
-- (id + token) first, in the same locked step, so their own hold never
-- counts against them. p_hold_minutes: keep holding a booking that's
-- waiting for online payment.
DROP FUNCTION IF EXISTS public.claim_tote_dates(uuid, date, date);
CREATE OR REPLACE FUNCTION public.claim_tote_dates(
  p_booking uuid, p_delivery date, p_pickup date,
  p_hold uuid DEFAULT NULL, p_token uuid DEFAULT NULL, p_hold_minutes integer DEFAULT NULL
)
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

  PERFORM 1 FROM public.tote_businesses WHERE id = v_biz FOR UPDATE;
  IF p_hold IS NOT NULL THEN
    DELETE FROM public.tote_date_holds h WHERE h.id = p_hold AND h.token = p_token AND h.business_id = v_biz;
  END IF;

  v_cap := public.tote_rental_capacity(v_biz);
  IF v_cap IS NOT NULL THEN
    SELECT COALESCE(MAX(u.totes), 0) INTO v_peak
    FROM public.tote_daily_use(v_biz, p_delivery, p_pickup, p_booking) u;
    IF v_peak + v_totes > v_cap THEN
      RETURN QUERY SELECT false, v_cap, GREATEST(v_cap - v_peak, 0);
      RETURN;
    END IF;
  END IF;

  UPDATE public.tote_business_bookings b
  SET delivery_date = p_delivery,
      pickup_date = p_pickup,
      hold_expires_at = CASE WHEN p_hold_minutes IS NULL THEN b.hold_expires_at ELSE now() + make_interval(mins => p_hold_minutes) END,
      updated_at = now()
  WHERE b.id = p_booking;

  RETURN QUERY SELECT true, v_cap, CASE WHEN v_cap IS NULL THEN NULL ELSE v_cap - v_peak - v_totes END;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tote_daily_use(uuid, date, date, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.hold_tote_dates(uuid, uuid, uuid, integer, date, date, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.claim_tote_dates(uuid, date, date, uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tote_daily_use(uuid, date, date, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.hold_tote_dates(uuid, uuid, uuid, integer, date, date, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_tote_dates(uuid, date, date, uuid, uuid, integer) TO service_role;
