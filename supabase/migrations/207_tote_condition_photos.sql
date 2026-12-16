-- 207: tote condition photos.
--
-- The dispatch scanner keeps the camera frame it read each tote's QR label
-- from: an "out" photo when a tote is loaded onto an order, an "in" photo
-- when it's checked back in at pickup. No extra taps. Each "in" photo is
-- compared with the tote's last "out" photo by AI, and a tote that looks
-- damaged is flagged for the owner to review. Retiring a tote as damaged
-- needs at least one photo ("damage": the check-in photo or a new one);
-- the customer's notice and receipt emails show them.
--
-- Photos live in the private "tote-condition" bucket; the app serves them
-- through signed URLs.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('tote-condition', 'tote-condition', false, 3145728, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 3145728, allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

CREATE TABLE IF NOT EXISTS public.tote_photos (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id  uuid NOT NULL REFERENCES public.tote_businesses(id) ON DELETE CASCADE,
  tote_id      uuid NOT NULL REFERENCES public.totes(id) ON DELETE CASCADE,
  booking_id   uuid REFERENCES public.tote_business_bookings(id) ON DELETE SET NULL,
  kind         text NOT NULL CHECK (kind IN ('out', 'in', 'damage')),
  path         text NOT NULL CHECK (char_length(path) <= 300),
  -- "in" photos: the AI comparison with the last "out" photo
  ai_status    text CHECK (ai_status IS NULL OR ai_status IN ('ok', 'damage', 'unclear')),
  ai_note      text CHECK (ai_note IS NULL OR char_length(ai_note) <= 300),
  -- The owner looked at a flagged photo and said it's fine
  cleared_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tote_photos_tote ON public.tote_photos (tote_id, kind, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tote_photos_booking ON public.tote_photos (booking_id, kind);
CREATE INDEX IF NOT EXISTS idx_tote_photos_flagged ON public.tote_photos (business_id) WHERE ai_status = 'damage' AND cleared_at IS NULL;
ALTER TABLE public.tote_photos ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tote_damage_charges
  ADD COLUMN IF NOT EXISTS photo_ids uuid[] NOT NULL DEFAULT '{}';
