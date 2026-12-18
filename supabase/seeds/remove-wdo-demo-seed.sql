-- Removes the demo data added by 214_wdo_demo_seed.sql (WDO Custom's
-- sample bookings and contacts). Apply as a migration when the social
-- posts are done. The is_seed columns stay (harmless, default false).

delete from public.tote_network_earnings where booking_id in (select id from public.tote_business_bookings where is_seed);
delete from public.tote_business_reviews where booking_id in (select id from public.tote_business_bookings where is_seed);
delete from public.tote_business_bookings where is_seed;
delete from public.tote_business_contacts where is_seed;
