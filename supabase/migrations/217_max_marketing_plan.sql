-- MAX Marketing "Unlock": which plan the business picked ($249/mo, or annual
-- at 10 months). Recorded as a request; we activate it with them.
ALTER TABLE tote_businesses ADD COLUMN IF NOT EXISTS max_marketing_plan text CHECK (max_marketing_plan IN ('monthly','annual'));
