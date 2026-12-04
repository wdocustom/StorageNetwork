-- A scheduled switch to the $59/month installer rate (e.g. once a business's
-- 50%-off intro months are used up). /api/cron/tote-installer-rate-switch
-- moves the Stripe subscription over on this date, then clears it.
ALTER TABLE public.tote_businesses ADD COLUMN IF NOT EXISTS installer_rate_from timestamptz;
