-- Removes the demo data added by 214_wdo_demo_seed.sql and
-- 215_wdo_demo_totes.sql (WDO Custom's sample
-- bookings, contacts and totes). Apply as a migration when the social posts
-- are done. The is_seed columns stay (harmless, default false).

delete from public.totes where is_seed;
-- Real totes scanned onto a demo booking go back on the shelf
update public.totes set status = 'available', booking_id = null, updated_at = now()
where not is_seed and status = 'out' and booking_id in (select id from public.tote_business_bookings where is_seed);
delete from public.tote_network_earnings where booking_id in (select id from public.tote_business_bookings where is_seed);
delete from public.tote_business_reviews where booking_id in (select id from public.tote_business_bookings where is_seed);
delete from public.tote_business_bookings where is_seed;
delete from public.tote_business_contacts where is_seed;
