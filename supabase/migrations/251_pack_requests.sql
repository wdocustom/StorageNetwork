-- Lead packs people ask for on /rentals: who asked, for which business, and
-- whether their link was emailed. The business itself is a tote_prospects row
-- (source 'rentals_page'), so its pack is built the same way as the others.
-- Server only: no policies.
create table if not exists public.tote_pack_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  prospect_id uuid not null references public.tote_prospects(id) on delete cascade,
  email text not null,
  -- The same inbox however it's typed: one business gets one pack, and one
  -- person gets a few businesses at most (src/lib/pack-request.ts)
  email_key text not null,
  -- How many times the link has been emailed to them
  sends smallint not null default 0,
  -- waiting: for the pack. held: no pack for them (see reason).
  status text not null default 'waiting' check (status in ('waiting', 'sending', 'sent', 'held')),
  reason text,
  tries smallint not null default 0,
  sent_at timestamptz
);
create index if not exists tote_pack_requests_prospect on public.tote_pack_requests (prospect_id);
create index if not exists tote_pack_requests_email on public.tote_pack_requests (email_key);
create index if not exists tote_pack_requests_created on public.tote_pack_requests (created_at desc);
create index if not exists tote_pack_requests_waiting on public.tote_pack_requests (created_at) where status = 'waiting';
alter table public.tote_pack_requests enable row level security;
