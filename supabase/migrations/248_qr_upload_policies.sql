-- Phone photo uploads are read and written only by the server, whose service
-- role doesn't need a policy. With none, row level security keeps everyone else out.
drop policy if exists "service_role_full_access" on public.qr_upload_sessions;
drop policy if exists "service_role_full_access" on public.qr_upload_images;
