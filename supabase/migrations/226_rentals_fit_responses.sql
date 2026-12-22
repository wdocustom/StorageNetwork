-- /rentals/fit: the 20-second check for tote rental operators. One row per
-- completed check (answers + the stage they landed in), plus the contact
-- details when a Stage 3B operator asks to talk about partnering. Written
-- only by server actions (service role); RLS on with no policies.
CREATE TABLE IF NOT EXISTS rentals_fit_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stage text NOT NULL CHECK (stage IN ('1', '2', '3-volume', '3-network')),
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- 'check' (answered the questions), 'partner' (sent the partnering form)
  kind text NOT NULL DEFAULT 'check' CHECK (kind IN ('check', 'partner')),
  name text,
  email text,
  phone text,
  business text,
  website text,
  locations text,
  message text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rentals_fit_responses_created_idx ON rentals_fit_responses (created_at DESC);
ALTER TABLE rentals_fit_responses ENABLE ROW LEVEL SECURITY;
