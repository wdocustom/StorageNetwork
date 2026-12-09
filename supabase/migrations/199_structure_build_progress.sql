-- Build progress on a shed or coop project, for the customer to follow.
--
-- The builder marks steps done in the 3D build guide
-- (/plans/structures/build/<project id>); the customer sees how far along
-- it is on their project page (/projects/<share_token>).
--
-- build_done: step id → when it was marked done (ISO time), e.g.
--   {"site": "2026-12-09T15:04:00Z", "skids": "2026-12-09T16:30:00Z"}
-- build_updated_at: the last time a step was marked or unmarked.
--
-- RLS stays on with no policies: only server actions write these, after
-- checking the project is the signed-in installer's.

ALTER TABLE public.structure_projects
  ADD COLUMN IF NOT EXISTS build_done jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS build_updated_at timestamptz;
