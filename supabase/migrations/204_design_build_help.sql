-- "Message a builder" for shed and coop designs.
--
-- The help threads from 202 (tote plan buyers' "Text a builder") now also
-- belong to an unlocked shed or coop design: buyers message from the 3D
-- build guide (/designs/<token>/build) and the owner answers from
-- /dashboard/admin/plan-help, same as tote plans. No AI in front: the
-- guide's "Ask about this step" already gives instant answers.
--
-- A thread belongs to exactly one: a tote plan purchase (access_token) or a
-- shed/coop design (design_token).

ALTER TABLE public.plan_help_threads ALTER COLUMN access_token DROP NOT NULL;

ALTER TABLE public.plan_help_threads
  ADD COLUMN IF NOT EXISTS design_token uuid UNIQUE
    REFERENCES public.structure_designs(token) ON DELETE CASCADE;

ALTER TABLE public.plan_help_threads DROP CONSTRAINT IF EXISTS plan_help_threads_one_source;
ALTER TABLE public.plan_help_threads
  ADD CONSTRAINT plan_help_threads_one_source
    CHECK ((access_token IS NULL) <> (design_token IS NULL));
