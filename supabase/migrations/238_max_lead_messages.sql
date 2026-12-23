-- The conversation Storage Network (Grokbot) has with a MAX lead, shown to the
-- business on the lead's card. Grokbot sends it (POST /api/max-leads/conversation).
-- Their side of private messages shows only once they've agreed to be handed off.
create table if not exists max_lead_messages (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references max_leads(id) on delete cascade,
  at timestamptz not null,
  from_us boolean not null,
  channel text not null check (channel in ('comment', 'dm')),
  body text not null,
  created_at timestamptz not null default now(),
  fingerprint text not null,
  unique (lead_id, fingerprint)
);
create index if not exists max_lead_messages_lead on max_lead_messages (lead_id, at);
alter table max_lead_messages enable row level security;
