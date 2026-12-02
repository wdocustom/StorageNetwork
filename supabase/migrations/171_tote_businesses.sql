-- ════════════════════════════════════════════════════════════════════════
-- 171 — Tote rental businesses (PR1: accounts, storefront, packages, bookings)
--
-- A new account type: a tote rental business runs its own brand on the
-- platform. Each business gets a subdomain storefront
-- (<slug>.storage-network.app; /t/<slug> also works), sets its own packages
-- and prices, and takes booking requests from its own customers.
--
-- Two monthly plans (Stripe subscription; going live needs an active one):
--   network   — a Storage Network-branded city site (dallas.storage-network.app,
--               "Storage Network Dallas"); no business branding needed. $119/mo
--   own_brand — the business's own name, logo and colors. $89/mo
-- Bookings pay the business directly, so nothing here holds a platform fee.
--
-- All access goes through server actions with the service role; RLS is on
-- with no policies so the anon / authenticated keys can't read these.
-- ════════════════════════════════════════════════════════════════════════

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_tote_business boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.tote_businesses (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id             uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan                 text NOT NULL DEFAULT 'own_brand' CHECK (plan IN ('network', 'own_brand')),
  name                 text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  -- Subdomain: lowercase letters, digits, single hyphens; 3–40 chars.
  slug                 text NOT NULL UNIQUE
    CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$' AND slug !~ '--'),
  tagline              text,
  logo_url             text,
  -- Own-brand businesses can link their own website from the storefront
  website_url          text,
  brand_color          text NOT NULL DEFAULT '#FACC15' CHECK (brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  contact_email        text,
  contact_phone        text,
  city                 text,
  state                text,
  -- 5-digit ZIPs the business delivers to (empty = ask the customer, no filter)
  service_zips         text[] NOT NULL DEFAULT '{}',
  -- Booking rules shown on the storefront
  min_notice_days      int  NOT NULL DEFAULT 2 CHECK (min_notice_days BETWEEN 0 AND 30),
  -- draft: only the owner sees the storefront; live: public
  status               text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'live')),
  -- Platform subscription (Stripe Billing; synced by the webhook)
  subscription_status  text NOT NULL DEFAULT 'none'
    CHECK (subscription_status IN ('none', 'trialing', 'active', 'past_due', 'canceled')),
  stripe_customer_id      text,
  stripe_subscription_id  text,
  -- Route realtor closing-gift jobs in this business's ZIPs to it
  realtor_gifts_opt_in boolean NOT NULL DEFAULT false,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tote_businesses_live ON public.tote_businesses (slug) WHERE status = 'live';
ALTER TABLE public.tote_businesses ENABLE ROW LEVEL SECURITY;

-- A business's own packages. pricing_tiers: [{duration_days, price_cents}]
-- (same shape as tote_rental_packages).
CREATE TABLE IF NOT EXISTS public.tote_business_packages (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id    uuid NOT NULL REFERENCES public.tote_businesses(id) ON DELETE CASCADE,
  name           text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  description    text,
  tote_count     int  NOT NULL CHECK (tote_count BETWEEN 1 AND 500),
  pricing_tiers  jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_order     int  NOT NULL DEFAULT 0,
  active         boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tote_business_packages_business ON public.tote_business_packages (business_id, sort_order);
ALTER TABLE public.tote_business_packages ENABLE ROW LEVEL SECURITY;

-- Booking requests from the storefront.
--   requested → confirmed → delivered → returned
--   (cancelled reachable from requested / confirmed)
CREATE TABLE IF NOT EXISTS public.tote_business_bookings (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id       uuid NOT NULL REFERENCES public.tote_businesses(id) ON DELETE CASCADE,
  -- Snapshot of what was booked, so later price edits don't rewrite history
  package_id        uuid REFERENCES public.tote_business_packages(id) ON DELETE SET NULL,
  package_name      text NOT NULL,
  tote_count        int  NOT NULL,
  duration_days     int  NOT NULL,
  price_cents       int  NOT NULL,
  customer_name     text NOT NULL,
  customer_email    text NOT NULL,
  customer_phone    text,
  delivery_address  text NOT NULL,
  delivery_zip      text NOT NULL,
  delivery_date     date NOT NULL,
  pickup_date       date NOT NULL,
  notes             text,
  status            text NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'confirmed', 'delivered', 'returned', 'cancelled')),
  confirmed_at      timestamptz,
  delivered_at      timestamptz,
  returned_at       timestamptz,
  cancelled_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (pickup_date >= delivery_date)
);

CREATE INDEX IF NOT EXISTS idx_tote_business_bookings_business ON public.tote_business_bookings (business_id, status, delivery_date);
ALTER TABLE public.tote_business_bookings ENABLE ROW LEVEL SECURITY;
