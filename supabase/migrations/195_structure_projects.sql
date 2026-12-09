-- Shed and coop designer: who may use it, and the projects installers save.
--
-- designer_access: turned on per installer from the admin dashboard
-- (/dashboard/partner). Admins always have it.
--
-- structure_projects: a saved design with the customer it's for and the
-- installer's price. share_token is the customer's link (/projects/<token>):
-- random and unguessable, so the link is the only key. A booking from that
-- page creates a lead (lead_id), like the installer's other services.
--
-- RLS is on with no policies: only server actions, using the service
-- client, read or write these rows, and each checks who is asking.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS designer_access boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.structure_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  share_token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  name text NOT NULL,
  spec jsonb NOT NULL,
  customer_name text,
  customer_email text,
  customer_phone text,
  site_address text,
  site_zip text,
  -- The installer's price for the build, what the deposit is figured from
  price numeric(10,2) CHECK (price IS NULL OR price > 0),
  -- Shown to the customer on the project page
  customer_note text,
  -- The installer's own notes, never shown to the customer
  notes text,
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  shared_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS structure_projects_installer_idx
  ON public.structure_projects (installer_id, updated_at DESC);

ALTER TABLE public.structure_projects ENABLE ROW LEVEL SECURITY;
