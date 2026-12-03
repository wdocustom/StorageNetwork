-- Paid jobs that were marked complete kept the column default
-- operational_status = 'new', so the sales pipeline showed finished jobs
-- as NEW. Marking a job paid now sets it to 'completed'; this fixes the
-- jobs already affected.
update public.leads
set operational_status = 'completed'
where completed_at is not null
  and status = 'paid'
  and operational_status = 'new';
