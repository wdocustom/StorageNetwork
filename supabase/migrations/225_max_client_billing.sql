-- MAX Marketing-only clients (max_only): $179/month through Stripe, or free
-- when an admin comps them. Comped clients are switched on and off by the
-- admin; paying clients follow their Stripe subscription (the same
-- max_marketing_status / max_marketing_subscription_id columns businesses
-- on Storage Network use).
ALTER TABLE tote_businesses ADD COLUMN IF NOT EXISTS max_comped boolean NOT NULL DEFAULT false;
