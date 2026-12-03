-- Installers pay $59/month for tote rentals (realtor gift jobs plus the
-- tote rental dashboard) instead of a full rental plan. The rate rides on
-- the business's plan subscription; this flag says which price it bills.
alter table tote_businesses
  add column if not exists installer_rate boolean not null default false;
