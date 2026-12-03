-- Each tote rental booking gets a private page for its customer (status,
-- dates, "ready for pickup"), reached by an unguessable token in their
-- emails. Asking for pickup sends a review request; reviews show on the
-- business's booking site when it turns them on, one by one.

alter table public.tote_business_bookings
  add column if not exists access_token uuid not null default gen_random_uuid(),
  add column if not exists pickup_requested_at timestamptz,
  add column if not exists review_requested_at timestamptz;
create unique index if not exists tote_business_bookings_access_token_key
  on public.tote_business_bookings (access_token);

alter table public.tote_businesses
  add column if not exists show_reviews boolean not null default false;

create table if not exists public.tote_business_reviews (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.tote_businesses (id) on delete cascade,
  -- one review per booking; the customer can edit theirs
  booking_id uuid not null unique references public.tote_business_bookings (id) on delete cascade,
  customer_name text not null check (char_length(customer_name) between 1 and 80),
  rating smallint not null check (rating between 1 and 5),
  body text check (char_length(body) <= 1000),
  -- the business chooses which reviews its booking site shows
  shown boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tote_business_reviews_business_idx
  on public.tote_business_reviews (business_id, created_at desc);

-- Server-side only (service role), like the bookings themselves.
alter table public.tote_business_reviews enable row level security;
