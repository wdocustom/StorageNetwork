-- The Business Blueprint, owned by a person rather than a business: anyone
-- can buy it on its own ($59), and tote rental businesses get it free for a
-- limited time. One row per owner: how they got it, their checked-off steps,
-- and where they're starting (for local resource links).
create table if not exists tote_blueprints (
  user_id           uuid primary key references auth.users(id) on delete cascade,
  source            text not null check (source in ('free', 'purchase')),
  amount_cents      int  not null default 0 check (amount_cents >= 0),
  stripe_session_id text unique,
  done              text[] not null default '{}' check (cardinality(done) <= 200),
  city              text check (char_length(city) <= 60),
  state             text check (char_length(state) <= 30),
  created_at        timestamptz not null default now()
);

-- Server-only: read and written through the service role.
alter table tote_blueprints enable row level security;

-- Businesses that already claimed it keep it, with their progress.
insert into tote_blueprints (user_id, source, done, created_at)
select owner_id, 'free', blueprint_done, blueprint_claimed_at
from tote_businesses
where blueprint_claimed_at is not null
on conflict (user_id) do nothing;
