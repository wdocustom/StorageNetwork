-- A homeowner asking for their shed or coop design to be built.
--
-- Two kinds:
--   network  sent to a Storage Network builder found by ZIP: it lands in
--            that installer's projects (project_id) with the homeowner's
--            details, ready for a price and a booking link
--   invite   sent to someone the homeowner knows who builds: they get the
--            design at /build/<token> and an invitation to join the
--            installer network; when they join, the design lands in their
--            projects (joined_installer_id, project_id) and the homeowner
--            hears about it. One reminder goes out if they haven't joined
--            after a few days (reminded_at).
--
-- Before or after the $29 unlock: design_id is the unlocked design, when
-- there is one. The token is the builder's link: random and unguessable.
--
-- RLS on, no policies: only server code with the service client touches it.

CREATE TABLE IF NOT EXISTS public.structure_build_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('network', 'invite')),
  name text NOT NULL,
  spec jsonb NOT NULL,
  design_id uuid REFERENCES public.structure_designs(id) ON DELETE SET NULL,
  homeowner_name text NOT NULL,
  homeowner_email text NOT NULL,
  homeowner_phone text,
  homeowner_zip text,
  message text,
  -- network: the builder it went to
  installer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  -- invite: the person the homeowner knows
  builder_name text,
  builder_email text,
  -- invite: the account they made from it
  joined_installer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  project_id uuid REFERENCES public.structure_projects(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'viewed', 'joined')),
  viewed_at timestamptz,
  -- invite: the one follow-up email, a few days on if they haven't joined
  reminded_at timestamptz,
  joined_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (kind <> 'network' OR installer_id IS NOT NULL),
  CHECK (kind <> 'invite' OR builder_email IS NOT NULL)
);

-- Caps on how often one homeowner sends, and one address is invited
CREATE INDEX IF NOT EXISTS structure_build_requests_homeowner_idx
  ON public.structure_build_requests (lower(homeowner_email), created_at DESC);
CREATE INDEX IF NOT EXISTS structure_build_requests_builder_idx
  ON public.structure_build_requests (lower(builder_email), created_at DESC)
  WHERE builder_email IS NOT NULL;

ALTER TABLE public.structure_build_requests ENABLE ROW LEVEL SECURITY;
