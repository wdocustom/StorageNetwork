-- One-time "tote rentals for installers" announcement: who already got it.
alter table profiles
  add column if not exists tote_rentals_addon_announcement_sent_at timestamptz;
