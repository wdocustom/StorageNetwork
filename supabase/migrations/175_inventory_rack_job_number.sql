-- A job's inventory racks are numbered (1, 2, 3… in quote order) and each
-- number can exist once per job. Two job-ticket loads at the same moment
-- used to both see "no racks yet" and both create a full set, leaving the
-- job with every rack twice; with this, the second set's inserts are
-- refused and the app returns the racks that already exist.

alter table public.inventory_racks add column if not exists job_rack_number smallint;

-- Number the racks jobs already have, oldest first (a job that was
-- duplicated before this gets 1–8 for its two sets; no clash).
with numbered as (
  select id, row_number() over (partition by lead_id order by created_at, id) as n
  from public.inventory_racks
  where lead_id is not null and job_rack_number is null
)
update public.inventory_racks r
set job_rack_number = numbered.n
from numbered
where r.id = numbered.id;

-- NULLs never clash, so racks without a job (DIY, partner gifts) are free.
create unique index if not exists inventory_racks_lead_job_number_key
  on public.inventory_racks (lead_id, job_rack_number);
