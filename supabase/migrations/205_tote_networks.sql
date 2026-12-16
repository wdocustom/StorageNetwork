-- ════════════════════════════════════════════════════════════════════════
-- 205 — Tote rental networks (a parent company and its locations)
--
-- A tote rental company with several locations, affiliates or partners runs
-- them as a network on the platform. The parent (tote_networks) invites each
-- location; a location is an ordinary tote rental business (own subdomain,
-- storefront, packages, Stripe, dashboard) that carries the parent's brand
-- ("Acme Totes Dallas") and pays the parent a cut of each booking.
--
-- The cut: a percent or a flat amount per booking, set per location by the
-- parent. On a card booking it rides on the booking's application fee (with
-- our own fee, if any) and is then transferred from the platform to the
-- parent's Stripe account after a short hold. Bookings paid some other way
-- record what's owed instead.
--
-- Who pays a location's Storage Network plan is the parent's call, per
-- location (network_covers_plan). Covered locations are billed to the
-- parent on one subscription (quantity = covered locations); its status is
-- mirrored onto each covered location's subscription_status, so everything
-- that checks "paid up" works unchanged.
--
-- All access goes through server actions with the service role; RLS is on
-- with no policies so the anon / authenticated keys can't read these.
-- ════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.tote_networks (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id             uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  name                 text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  logo_url             text,
  brand_color          text NOT NULL DEFAULT '#FFC42E' CHECK (brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  website_url          text,
  contact_email        text,
  -- Terms new invites start from
  default_cut_type     text NOT NULL DEFAULT 'percent' CHECK (default_cut_type IN ('percent', 'flat')),
  default_cut_value    numeric(10, 2) NOT NULL DEFAULT 10 CHECK (default_cut_value >= 0),
  default_covers_plan  boolean NOT NULL DEFAULT false,
  -- The plan for the locations it covers (Stripe Billing; synced by the webhook)
  subscription_status  text NOT NULL DEFAULT 'none'
    CHECK (subscription_status IN ('none', 'trialing', 'active', 'past_due', 'canceled')),
  stripe_customer_id      text,
  stripe_subscription_id  text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tote_networks ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tote_businesses
  ADD COLUMN IF NOT EXISTS network_id          uuid REFERENCES public.tote_networks(id) ON DELETE SET NULL,
  -- "Dallas": shown after the network's name ("Acme Totes Dallas")
  ADD COLUMN IF NOT EXISTS network_location    text,
  ADD COLUMN IF NOT EXISTS network_cut_type    text NOT NULL DEFAULT 'percent' CHECK (network_cut_type IN ('percent', 'flat')),
  ADD COLUMN IF NOT EXISTS network_cut_value   numeric(10, 2) NOT NULL DEFAULT 0 CHECK (network_cut_value >= 0),
  ADD COLUMN IF NOT EXISTS network_covers_plan boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS network_joined_at   timestamptz;
CREATE INDEX IF NOT EXISTS idx_tote_businesses_network ON public.tote_businesses (network_id) WHERE network_id IS NOT NULL;

-- One invite per location: its own link, carrying the terms it joins on.
CREATE TABLE IF NOT EXISTS public.tote_network_invites (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  network_id     uuid NOT NULL REFERENCES public.tote_networks(id) ON DELETE CASCADE,
  token          text NOT NULL UNIQUE,
  location_name  text NOT NULL CHECK (char_length(location_name) BETWEEN 1 AND 40),
  email          text,
  cut_type       text NOT NULL CHECK (cut_type IN ('percent', 'flat')),
  cut_value      numeric(10, 2) NOT NULL CHECK (cut_value >= 0),
  covers_plan    boolean NOT NULL DEFAULT false,
  business_id    uuid REFERENCES public.tote_businesses(id) ON DELETE SET NULL,
  accepted_at    timestamptz,
  revoked_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tote_network_invites_network ON public.tote_network_invites (network_id, created_at DESC);
ALTER TABLE public.tote_network_invites ENABLE ROW LEVEL SECURITY;

-- The network's cut on each booking: what it came to, and how much rode on
-- the card payment (the rest, if any, is owed by the location).
ALTER TABLE public.tote_business_bookings
  ADD COLUMN IF NOT EXISTS network_id               uuid REFERENCES public.tote_networks(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS network_cut_cents        integer NOT NULL DEFAULT 0 CHECK (network_cut_cents >= 0),
  ADD COLUMN IF NOT EXISTS network_collected_cents  integer NOT NULL DEFAULT 0 CHECK (network_collected_cents >= 0);

-- The parent's earnings, one row per booking and kind:
--   collected: taken from the card payment; held → processing → paid
--              (void if the booking is cancelled and refunded)
--   owed:      the location owes it (booking not paid by card); owed → void
CREATE TABLE IF NOT EXISTS public.tote_network_earnings (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  network_id         uuid NOT NULL REFERENCES public.tote_networks(id) ON DELETE CASCADE,
  business_id        uuid NOT NULL REFERENCES public.tote_businesses(id) ON DELETE CASCADE,
  booking_id         uuid NOT NULL REFERENCES public.tote_business_bookings(id) ON DELETE CASCADE,
  kind               text NOT NULL CHECK (kind IN ('collected', 'owed')),
  amount_cents       integer NOT NULL CHECK (amount_cents > 0),
  booking_cents      integer NOT NULL DEFAULT 0,
  currency           text NOT NULL DEFAULT 'usd',
  status             text NOT NULL CHECK (status IN ('held', 'processing', 'paid', 'owed', 'void')),
  payment_intent_id  text,
  stripe_transfer_id text,
  last_error         text,
  due_at             timestamptz NOT NULL DEFAULT now(),
  paid_at            timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, kind)
);
CREATE INDEX IF NOT EXISTS idx_tote_network_earnings_network ON public.tote_network_earnings (network_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tote_network_earnings_due ON public.tote_network_earnings (due_at) WHERE status = 'held';
ALTER TABLE public.tote_network_earnings ENABLE ROW LEVEL SECURITY;
