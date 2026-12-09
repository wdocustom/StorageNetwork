-- Public shed and coop designs a homeowner paid to unlock ($29 per design):
-- the design's own page (/designs/<token>) with a link to share and a PDF
-- to download. A row starts 'pending' when checkout opens and turns 'paid'
-- when Stripe says so (webhook, or the return from checkout, whichever
-- comes first). The token is the link: random and unguessable.
--
-- RLS on, no policies: only server code with the service client touches it.

CREATE TABLE IF NOT EXISTS public.structure_designs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  name text NOT NULL,
  spec jsonb NOT NULL,
  email text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  amount_cents integer,
  stripe_session_id text UNIQUE,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.structure_designs ENABLE ROW LEVEL SECURITY;
