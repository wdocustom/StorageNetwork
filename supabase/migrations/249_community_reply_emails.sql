-- Emails when someone replies to an installer in the community.
-- They can turn these off in Settings, Notifications, or from the email.
alter table public.profiles add column if not exists community_emails boolean not null default true;
