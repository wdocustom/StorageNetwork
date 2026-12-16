-- Reviews that earned something: a buyer who didn't own the Ladder Building
-- Jig gets its plans free for leaving a review (any rating). Shown on the
-- public review so readers know it was rewarded.
alter table public.plan_reviews
  add column if not exists incentive text check (incentive in ('ladder-jig'));

comment on column public.plan_reviews.incentive is
  'What the reviewer got for reviewing (ladder-jig: the jig plans, free), or null';
