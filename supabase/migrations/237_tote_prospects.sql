-- Tote rental businesses we'd like to bring on. Grokbot reports them before
-- it DMs them; an hourly job builds each one's free lead pack so the link is
-- ready when they say yes. Skipped: already on Storage Network, or in an area
-- a business on Storage Network already serves.
create table if not exists tote_prospects (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  key text not null unique,
  name text not null,
  area text not null default '',
  zip text,
  website text,
  instagram text,
  facebook text,
  profile_url text,
  platform text,
  note text,
  source text not null default 'grokbot',
  status text not null default 'queued' check (status in ('queued', 'building', 'ready', 'skipped', 'failed')),
  skip_reason text,
  pack_token text references tote_lead_packs(token) on delete set null,
  pack_leads int,
  attempts int not null default 0,
  last_error text,
  built_at timestamptz,
  intro_sent_at timestamptz,
  said_yes_at timestamptz,
  link_sent_at timestamptz,
  checked_in_at timestamptz,
  declined_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists tote_prospects_queue on tote_prospects (created_at) where status in ('queued', 'failed');
create index if not exists tote_prospects_created on tote_prospects (created_at desc);
alter table tote_prospects enable row level security;

-- Two Grokbot sessions share one social account: whichever takes a business's
-- next message holds it for a while so the other doesn't message it too.
alter table tote_prospects add column if not exists claimed_by text, add column if not exists claimed_until timestamptz;
