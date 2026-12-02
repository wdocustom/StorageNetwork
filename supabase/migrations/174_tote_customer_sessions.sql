-- ════════════════════════════════════════════════════════════════════════
-- 174 — Customers sign back in to their moves
--
-- People who move often (college, military) come back to old moves. A
-- customer asks for a sign-in link by email; it opens every move paid for
-- with that email, current and past, on that device. Like move tokens,
-- only the sha256 of a session token is stored. Links expire after an hour
-- unused; a used session lasts 90 days.
-- ════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.tote_customer_sessions (
  token_hash   text PRIMARY KEY,
  email        text NOT NULL,
  -- set when the emailed link is opened; unused links expire after an hour
  used_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tote_customer_sessions_email ON public.tote_customer_sessions (email);
ALTER TABLE public.tote_customer_sessions ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_tote_moves_email ON public.tote_moves (email) WHERE paid_at IS NOT NULL;
