-- Shed and coop designer add-on for installers: $79/month, the first three
-- months at 50% off for an installer's first subscription. Stripe is the
-- source of truth; the webhook copies the subscription's state here.
--
-- designer_access (195) stays as the admin's comp switch: on means access
-- without paying.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS designer_subscription_status text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS designer_subscription_id text,
  ADD COLUMN IF NOT EXISTS designer_stripe_customer_id text,
  -- Set on the first subscription; the intro discount is for first-timers only
  ADD COLUMN IF NOT EXISTS designer_subscribed_at timestamptz;
