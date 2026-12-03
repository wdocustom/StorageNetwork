-- Rental agreement: each business's legal details and terms fill in the
-- shared template; each booking keeps the exact document the customer signed.
alter table tote_businesses
  add column if not exists legal_name text check (char_length(legal_name) <= 120),
  add column if not exists legal_county text check (char_length(legal_county) <= 60),
  add column if not exists agreement_terms jsonb not null default '{}'::jsonb,
  add column if not exists agreement_updated_at timestamptz;

alter table tote_business_bookings
  add column if not exists agreement_signed_name text check (char_length(agreement_signed_name) <= 120),
  add column if not exists agreement_signed_at timestamptz,
  add column if not exists agreement_signed_ip text,
  add column if not exists agreement_doc jsonb;
