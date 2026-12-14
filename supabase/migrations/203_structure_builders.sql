-- Shed and coop builders: installers who only build sheds and coops.
--
-- They sign up from /pro/join, pay for the shed and coop designer, and get a
-- builder dashboard. They are not in the tote rack network: no service_zip,
-- no service_zips, no territory, so no tote rack jobs reach them.
--
--   structure_only  true for a shed and coop builder who hasn't opted into
--                   tote racks; opting in clears it and sets service_zip
--   structure_zip   their home ZIP / postal code
--   structure_zips  the codes around it they build in: homeowners there who
--                   ask for a builder can find them (lib/server/build-requests)

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS structure_only boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS structure_zip text,
  ADD COLUMN IF NOT EXISTS structure_zips text[];

CREATE INDEX IF NOT EXISTS profiles_structure_zips_idx
  ON public.profiles USING gin (structure_zips)
  WHERE structure_zips IS NOT NULL;
