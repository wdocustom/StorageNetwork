-- 206: damaged-tote charges, layered network terms, booking traffic sources.
--
-- 1. totes.last_booking_id: the last order a tote went out on. booking_id is
--    cleared when a tote comes back, so retiring a damaged tote needs this
--    to find who had it last. A trigger keeps it in step with every path
--    that puts a tote on an order.
-- 2. tote_damage_charges: one row per retired tote reported damaged. A charge
--    to the last customer's card on file is scheduled, not taken on the spot:
--    the agreement promises notice first, so the customer is emailed and the
--    hourly cron (/api/cron/tote-damage-charges) charges after charge_after.
-- 3. tote_networks.terms: the network parent's own rental terms. They apply
--    first; the platform agreement fills every gap.
-- 4. tote_business_bookings.source / source_detail: where the booking came
--    from (Instagram, Google, the network's site, a realtor gift, direct...).

ALTER TABLE public.totes
  ADD COLUMN IF NOT EXISTS last_booking_id uuid REFERENCES public.tote_business_bookings(id) ON DELETE SET NULL;

UPDATE public.totes SET last_booking_id = booking_id WHERE booking_id IS NOT NULL AND last_booking_id IS NULL;

CREATE OR REPLACE FUNCTION public.totes_track_last_booking() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.booking_id IS NOT NULL THEN
    NEW.last_booking_id := NEW.booking_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_totes_last_booking ON public.totes;
CREATE TRIGGER trg_totes_last_booking
  BEFORE INSERT OR UPDATE OF booking_id ON public.totes
  FOR EACH ROW EXECUTE FUNCTION public.totes_track_last_booking();

CREATE TABLE IF NOT EXISTS public.tote_damage_charges (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id               uuid NOT NULL REFERENCES public.tote_businesses(id) ON DELETE CASCADE,
  tote_id                   uuid NOT NULL REFERENCES public.totes(id) ON DELETE CASCADE,
  booking_id                uuid REFERENCES public.tote_business_bookings(id) ON DELETE SET NULL,
  customer_name             text,
  amount_cents              integer NOT NULL DEFAULT 0 CHECK (amount_cents >= 0 AND amount_cents <= 100000),
  -- scheduled: customer notified, charged after charge_after · charged: paid
  -- off the card on file · not_charged: damaged, owner chose not to charge ·
  -- cancelled: owner called off a scheduled charge · failed: declined, or no
  -- card on file
  status                    text NOT NULL CHECK (status IN ('scheduled', 'charged', 'not_charged', 'cancelled', 'failed')),
  charge_after              timestamptz,
  charged_at                timestamptz,
  stripe_payment_intent_id  text,
  failure_reason            text CHECK (failure_reason IS NULL OR char_length(failure_reason) <= 300),
  created_at                timestamptz NOT NULL DEFAULT now()
);
-- One damage report per tote (it's retired once).
CREATE UNIQUE INDEX IF NOT EXISTS idx_tote_damage_one_per_tote ON public.tote_damage_charges (tote_id);
CREATE INDEX IF NOT EXISTS idx_tote_damage_business ON public.tote_damage_charges (business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tote_damage_due ON public.tote_damage_charges (charge_after) WHERE status = 'scheduled';
ALTER TABLE public.tote_damage_charges ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tote_networks
  ADD COLUMN IF NOT EXISTS terms text CHECK (terms IS NULL OR char_length(terms) <= 20000),
  ADD COLUMN IF NOT EXISTS terms_updated_at timestamptz;

ALTER TABLE public.tote_business_bookings
  ADD COLUMN IF NOT EXISTS source text CHECK (source IS NULL OR source IN ('instagram', 'facebook', 'tiktok', 'google', 'network', 'realtor', 'email', 'referral', 'direct', 'other')),
  ADD COLUMN IF NOT EXISTS source_detail text CHECK (source_detail IS NULL OR char_length(source_detail) <= 200);
CREATE INDEX IF NOT EXISTS idx_tote_bookings_network_created ON public.tote_business_bookings (network_id, created_at) WHERE network_id IS NOT NULL;
