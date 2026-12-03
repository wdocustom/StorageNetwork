-- Storefront extras: social/review links, FAQ, and a contact form.
alter table tote_businesses
  add column if not exists instagram_url text check (char_length(instagram_url) <= 200),
  add column if not exists facebook_url text check (char_length(facebook_url) <= 200),
  add column if not exists google_url text check (char_length(google_url) <= 300),
  -- The business's own questions: [{ q, a }]
  add column if not exists faqs jsonb not null default '[]'::jsonb,
  -- Also show the questions we write from their terms (notice, cancelling, fees)
  add column if not exists faq_defaults boolean not null default true;

-- Questions sent from a storefront's contact form (also emailed to the business).
create table if not exists tote_business_messages (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references tote_businesses(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  email       text not null check (char_length(email) <= 200),
  phone       text check (char_length(phone) <= 30),
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now()
);
alter table tote_business_messages enable row level security;
create index if not exists idx_tote_messages_business on tote_business_messages (business_id, created_at desc);
