-- A one-time link that hands a business we set up (no owner yet) to its
-- owner: whoever opens it signed in, or creates an account from it, owns
-- the business. Made by an admin; it expires.
alter table public.tote_businesses
  add column if not exists owner_claim_token text,
  add column if not exists owner_claim_expires_at timestamptz;
create unique index if not exists tote_businesses_owner_claim_token_key on public.tote_businesses (owner_claim_token) where owner_claim_token is not null;
