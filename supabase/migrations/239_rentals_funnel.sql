-- /rentals funnel: events from the sales page through going live, lead packs
-- carried into signup, and setup reminder emails for owners who haven't gone
-- live. All additive.

-- One row per visitor per day per step (client events), or one per business
-- per step (server events). No names, emails or IPs.
create table if not exists rentals_funnel_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  day date not null default ((now() at time zone 'utc')::date),
  event text not null check (char_length(event) <= 40),
  source text not null default '' check (char_length(source) <= 20),
  detail text not null default '' check (char_length(detail) <= 60),
  visitor_id text check (char_length(visitor_id) <= 64),
  business_id uuid references tote_businesses(id) on delete cascade,
  -- Nulls are distinct, so each rule only applies to its own kind of row
  unique (visitor_id, day, event, detail),
  unique (business_id, event)
);
create index if not exists rentals_funnel_events_day on rentals_funnel_events (day);
alter table rentals_funnel_events enable row level security;
-- Server only (service role); no policies.

alter table tote_businesses
  -- "Where are you today?" at signup
  add column if not exists signup_stage text check (signup_stage in ('starting', 'messages', 'website')),
  -- Setup emails sent so far (0 to 3). Null: not in the sequence (everyone from before it).
  add column if not exists setup_email_step smallint,
  add column if not exists setup_email_at timestamptz,
  add column if not exists setup_emails_off boolean not null default false;

-- How many of a pack's partners were added to the business's Sales list at signup
alter table tote_lead_packs add column if not exists imported_contacts integer;
