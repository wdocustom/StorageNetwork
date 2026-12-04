-- Launch calls for tote rental businesses share the demo-call calendar
-- (demo_bookings) so the owner can't be double-booked. topic says which kind
-- of call; business_id ties a launch call to the tote business that booked it.
ALTER TABLE public.demo_bookings ADD COLUMN IF NOT EXISTS topic text NOT NULL DEFAULT 'installer_demo';
ALTER TABLE public.demo_bookings ADD COLUMN IF NOT EXISTS business_id uuid REFERENCES public.tote_businesses(id) ON DELETE SET NULL;
ALTER TABLE public.demo_bookings ADD COLUMN IF NOT EXISTS notes text;
CREATE INDEX IF NOT EXISTS demo_bookings_business_id_idx ON public.demo_bookings(business_id) WHERE business_id IS NOT NULL;
