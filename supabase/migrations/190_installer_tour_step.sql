-- Installer network tour (2 emails, days 10 and 14) replaces nine one-off
-- launch announcements. 0 = none sent, 1 = first sent, 2 = done.
alter table profiles add column if not exists installer_tour_step smallint not null default 0;
-- Everyone already on the network got the launch announcements: skip the tour.
update profiles set installer_tour_step = 2 where created_at < now();
