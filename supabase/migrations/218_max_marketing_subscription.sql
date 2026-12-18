-- MAX Marketing is a Stripe subscription ($249/mo, or $2,490/yr). The webhook
-- keeps its status here, like the tote manager add-on (totes_addon_status).
-- max_marketing_plan (217) holds monthly/annual.
ALTER TABLE tote_businesses
  ADD COLUMN IF NOT EXISTS max_marketing_status text NOT NULL DEFAULT 'none' CHECK (max_marketing_status IN ('none','trialing','active','past_due','canceled')),
  ADD COLUMN IF NOT EXISTS max_marketing_subscription_id text;
