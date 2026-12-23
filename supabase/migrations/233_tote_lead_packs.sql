-- Lead packs: the free sample of local leads Grokbot finds for a tote rental
-- business we'd like to bring on, shown on a private page
-- (/rentals/for/<token>) that links to /rentals. See src/lib/lead-pack.ts.
create table if not exists public.tote_lead_packs (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  business_name text not null,
  pack jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '45 days',
  views integer not null default 0,
  first_viewed_at timestamptz,
  last_viewed_at timestamptz,
  clicks integer not null default 0,
  last_clicked_at timestamptz
);
alter table public.tote_lead_packs enable row level security;
-- Server only (service role); no policies for anon or signed-in users.
