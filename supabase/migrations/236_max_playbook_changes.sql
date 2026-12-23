-- MAX outreach playbook changes sent by Grokbot (POST /api/max-leads/playbook).
-- Live changes are applied, oldest first, on top of the audiences and rules in
-- the code. Blocked ones (payment offers, links in comments, AI) are kept with
-- the reason and never served. Undone ones stop applying.
create table if not exists max_playbook_changes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('audience', 'rule')),
  audience_key text,
  fields jsonb,
  rule_text text,
  note text,
  status text not null default 'live' check (status in ('live', 'blocked', 'undone')),
  flags text[] not null default '{}',
  source text not null default 'grokbot',
  undone_at timestamptz
);
create index if not exists max_playbook_changes_live on max_playbook_changes (created_at) where status = 'live';
alter table max_playbook_changes enable row level security;
