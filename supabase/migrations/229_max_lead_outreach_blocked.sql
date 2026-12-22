-- The finder couldn't reach a lead (e.g. their Instagram doesn't take
-- message requests from accounts they don't follow). The lead stays out of
-- the business's MAX leads; the reason is kept for the team.
alter table public.max_leads
  add column if not exists outreach_blocked_at timestamptz,
  add column if not exists outreach_blocked_reason text;
