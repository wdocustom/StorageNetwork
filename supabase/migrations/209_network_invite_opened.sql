-- Onboarding status on the network dashboard: when the invitee first opened
-- their invite link (set once, by the invite page).
alter table public.tote_network_invites
  add column if not exists opened_at timestamptz;
