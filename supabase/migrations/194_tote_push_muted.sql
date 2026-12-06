-- Tote rental notifications the owner turned off (Settings → Notifications).
-- Values: booking, details, pickup, review, message. Empty = all on.
alter table public.tote_businesses
  add column if not exists push_muted text[] not null default '{}';
