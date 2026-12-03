-- Quick tags on tote rental reviews ("On time", "Clean totes", …), picked
-- with one tap before the optional comment. Keys; labels live in the app.
alter table tote_business_reviews
  add column if not exists tags text[] not null default '{}'
    check (cardinality(tags) <= 8);
