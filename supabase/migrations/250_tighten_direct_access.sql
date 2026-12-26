-- The browser reads only the signed-in person's own profile and leads. Every
-- change goes through the server, whose service role needs no policy.
drop policy if exists "Public profiles are viewable by everyone" on public.profiles;
drop policy if exists "public_installer_search" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
drop policy if exists "Admins can update suspension" on public.profiles;
drop policy if exists "demo_bookings_service_full" on public.demo_bookings;
drop policy if exists "service_role_full_access" on public.demo_bookings;
drop policy if exists "Service role full access" on public.discount_codes;
drop policy if exists "Anon can insert leads" on public.leads;
drop policy if exists "Authenticated users can insert leads" on public.leads;
drop policy if exists "Public can submit network leads" on public.leads;
drop policy if exists "Users can insert own leads" on public.leads;
drop policy if exists "Installers can update own leads" on public.leads;
drop policy if exists "Users can update own leads" on public.leads;
drop policy if exists "Users can delete own leads" on public.leads;
drop policy if exists "Authenticated users can manage own job photos" on storage.objects;
drop policy if exists "job_photos_delete" on storage.objects;
drop policy if exists "build_snapshots_delete_authenticated" on storage.objects;
