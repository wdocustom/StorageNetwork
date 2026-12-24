-- A look made for each own-brand or MAX rental site (character, colors,
-- typeface, a few lines, a picture), and for lead packs so a business sees its
-- site before signing up. See src/lib/site-look.ts. Additive.

ALTER TABLE public.tote_businesses
  ADD COLUMN IF NOT EXISTS look jsonb,
  ADD COLUMN IF NOT EXISTS look_tries smallint NOT NULL DEFAULT 0;

ALTER TABLE public.tote_lead_packs
  ADD COLUMN IF NOT EXISTS look jsonb,
  ADD COLUMN IF NOT EXISTS look_tries smallint NOT NULL DEFAULT 0;
