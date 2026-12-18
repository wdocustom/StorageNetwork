-- ═══════════════════════════════════════════════════════════════════════════
-- Migration 216: Bookings never turned away for lack of totes, and bookings
-- the operator enters themselves (a phone call)
--
--   needs_approval_at  — the customer asked for dates when the business was
--                        short on totes. The request comes through anyway,
--                        unpaid, into "Needs your OK" on the dashboard.
--   approved_at        — the operator said yes (they'll find the totes).
--   entered_by_owner   — booked by the operator from their dashboard.
--   pay_requested_at   — we emailed the customer a link to sign and pay.
--
-- tote_daily_use stops counting a request still waiting for the operator's
-- OK: it isn't a commitment yet. Once approved, it counts like any rental.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE public.tote_business_bookings
  ADD COLUMN IF NOT EXISTS needs_approval_at timestamptz,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS entered_by_owner boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pay_requested_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_tote_bookings_needs_approval
  ON public.tote_business_bookings (business_id)
  WHERE needs_approval_at IS NOT NULL AND approved_at IS NULL;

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
          AND NOT k.is_seed
          AND k.status IN ('requested', 'confirmed', 'delivered')
          AND (k.payment_status IS DISTINCT FROM 'pending' OR k.hold_expires_at > now())
          AND (k.needs_approval_at IS NULL OR k.approved_at IS NOT NULL)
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

REVOKE EXECUTE ON FUNCTION public.tote_daily_use(uuid, date, date, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tote_daily_use(uuid, date, date, uuid, uuid) TO service_role;

-- MAX Marketing (coming soon): the businesses that asked for early access
ALTER TABLE public.tote_businesses
  ADD COLUMN IF NOT EXISTS max_marketing_interest_at timestamptz;
