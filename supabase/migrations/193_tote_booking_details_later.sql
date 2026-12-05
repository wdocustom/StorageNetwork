-- Tote bookings: the customer books with just a package, name and email (and
-- pays). The move details (dates, addresses, phone, times) come afterwards,
-- from the link in their confirmation email, so they start out empty.
alter table public.tote_business_bookings
  alter column delivery_address drop not null,
  alter column delivery_zip drop not null,
  alter column delivery_date drop not null,
  alter column pickup_date drop not null;

-- One reminder if they haven't added their details a day later.
alter table public.tote_business_bookings
  add column if not exists details_reminded_at timestamptz;
