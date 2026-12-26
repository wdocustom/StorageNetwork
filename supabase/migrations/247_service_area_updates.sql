-- One-time update: match each installer's bookable ZIPs to the distance they
-- set. Rows are the to-do list; the hourly service-area-updates job works
-- through it and keeps what the area was before, so it can be put back.

CREATE TABLE IF NOT EXISTS public.service_area_updates (
  installer_id       UUID        PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  queued_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  old_zips           TEXT[],
  old_manual_zips    TEXT[],
  old_radius_miles   INTEGER,
  new_zip_count      INTEGER,
  done_at            TIMESTAMPTZ
);

-- Server only: no policies, so the service role is the only one that can read it
ALTER TABLE public.service_area_updates ENABLE ROW LEVEL SECURITY;

INSERT INTO public.service_area_updates (installer_id)
SELECT id FROM public.profiles
WHERE service_zip IS NOT NULL AND service_zip <> '' AND active IS DISTINCT FROM false
ON CONFLICT DO NOTHING;
