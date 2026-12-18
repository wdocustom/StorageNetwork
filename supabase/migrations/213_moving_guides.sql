-- Moving guides: automatically written, data-grounded articles for each
-- market where a live tote rental business delivers (/moving-guides/...),
-- the leads they capture, and the engine's on/off switch.
-- Service role only: pages and the cron read through the service client.

create table if not exists public.seo_guides (
  id uuid primary key default gen_random_uuid(),
  market_slug text not null,
  slug text not null,
  topic text not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'rejected', 'retired')),
  title text not null default '',
  meta_description text not null default '',
  intro text not null default '',
  sections jsonb not null default '[]'::jsonb,
  faq jsonb not null default '[]'::jsonb,
  -- Hub city plus nearby covered towns, for links from each city page
  covers text[] not null default '{}',
  facts jsonb not null default '{}'::jsonb,
  facts_hash text not null default '',
  quality jsonb not null default '{}'::jsonb,
  model text,
  attempts int not null default 0,
  leads int not null default 0,
  published_at timestamptz,
  refreshed_at timestamptz,
  retired_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (market_slug, slug)
);
create index if not exists seo_guides_status_idx on public.seo_guides (status, published_at desc);
create index if not exists seo_guides_covers_idx on public.seo_guides using gin (covers);

create table if not exists public.tote_demand_leads (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  name text,
  phone text,
  zip text not null,
  city_slug text,
  move_date date,
  home_size text,
  totes int,
  source_path text,
  guide_id uuid references public.seo_guides (id) on delete set null,
  business_id uuid references public.tote_businesses (id) on delete set null,
  contact_id uuid references public.tote_business_contacts (id) on delete set null,
  status text not null default 'waiting' check (status in ('routed', 'waiting', 'notified', 'expired', 'unsubscribed')),
  token text not null default encode(gen_random_bytes(16), 'hex'),
  notified_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tote_demand_leads_status_idx on public.tote_demand_leads (status, created_at);
create index if not exists tote_demand_leads_city_idx on public.tote_demand_leads (city_slug);
create index if not exists tote_demand_leads_email_idx on public.tote_demand_leads (lower(email), zip);
create index if not exists tote_demand_leads_guide_idx on public.tote_demand_leads (guide_id);
create index if not exists tote_demand_leads_business_idx on public.tote_demand_leads (business_id);
create index if not exists tote_demand_leads_contact_idx on public.tote_demand_leads (contact_id);

create table if not exists public.seo_engine_settings (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default true,
  daily_cap int not null default 3 check (daily_cap between 0 and 24),
  refresh_days int not null default 90 check (refresh_days between 14 and 365),
  last_run_at timestamptz,
  last_run jsonb,
  updated_at timestamptz not null default now()
);
insert into public.seo_engine_settings (id) values (1) on conflict (id) do nothing;

alter table public.seo_guides enable row level security;
alter table public.tote_demand_leads enable row level security;
alter table public.seo_engine_settings enable row level security;
-- No policies: only the service role reads or writes these.
