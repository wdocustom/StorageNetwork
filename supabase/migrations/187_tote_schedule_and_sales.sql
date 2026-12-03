-- Schedule: days of the week a tote rental business doesn't deliver or pick
-- up, and date ranges it has blocked out. Bookings can't start or end on
-- either.
alter table tote_businesses
  add column if not exists closed_weekdays smallint[] not null default '{}'
    check (cardinality(closed_weekdays) <= 7 and closed_weekdays <@ array[0,1,2,3,4,5,6]::smallint[]);

create table if not exists tote_business_blocked_dates (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references tote_businesses(id) on delete cascade,
  start_date  date not null,
  end_date    date not null,
  note        text check (char_length(note) <= 80),
  created_at  timestamptz not null default now(),
  check (end_date >= start_date and end_date - start_date <= 366)
);
alter table tote_business_blocked_dates enable row level security;
create index if not exists idx_tote_blocked_dates on tote_business_blocked_dates (business_id, end_date);

-- Sales: the people a business is working with (realtors, leasing offices,
-- movers, past customers), where each stands, and when to follow up.
create table if not exists tote_business_contacts (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references tote_businesses(id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 80),
  company        text check (char_length(company) <= 80),
  kind           text not null default 'other' check (kind in ('realtor', 'apartment', 'mover', 'storage', 'school', 'customer', 'other')),
  stage          text not null default 'lead' check (stage in ('lead', 'contacted', 'talking', 'partner', 'lost')),
  email          text check (char_length(email) <= 120),
  phone          text check (char_length(phone) <= 30),
  discount_code  text check (char_length(discount_code) <= 30),
  next_follow_up date,
  notes          text check (char_length(notes) <= 2000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
alter table tote_business_contacts enable row level security;
create index if not exists idx_tote_contacts_business on tote_business_contacts (business_id, updated_at desc);
