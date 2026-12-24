-- Months at half off agreed with one business for MAX with Marketing, used
-- (and cleared) when it starts. Empty: the usual first month. Additive.

ALTER TABLE public.tote_businesses
  ADD COLUMN IF NOT EXISTS max_intro_months smallint CHECK (max_intro_months BETWEEN 1 AND 12);
