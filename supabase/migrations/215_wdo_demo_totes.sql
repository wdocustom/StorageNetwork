-- Demo totes for WDO Custom's tote manager (social-post screenshots).
-- Marked is_seed: they don't count toward "every tote must be scanned
-- before delivery" (only real totes switch that on), nor in admin or
-- network tote counts. Removed by supabase/seeds/remove-wdo-demo-seed.sql.
-- The rows themselves were inserted separately (codes come from the
-- platform serial sequence, encoded by src/lib/tote-codes.ts).

alter table public.totes add column if not exists is_seed boolean not null default false;
create index if not exists totes_seed_idx on public.totes (business_id) where is_seed;

-- ── Demo totes for WDO Custom (applied 2026-12-18) ─────────────────────────
-- 180 totes, is_seed = true. Codes use the same scramble + base32 + check
-- char as encodeToteSerial (src/lib/tote-codes.ts).
--   Tote 001–110  out on the 4 delivered demo bookings (15 + 15 + 30 + 50)
--   Tote 111–174  on the shelf, last out on recent returned demo bookings
--   Tote 175–180  retired with a reason
-- Removed by supabase/seeds/remove-wdo-demo-seed.sql.
create or replace function pg_temp.tc(serial bigint) returns text language sql as $$
with x as (select ((serial * 45467621 + 27440069) % 1073741824) v),
d as (select string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', ((v >> (5*(5-i))) & 31)::int + 1, 1), '' order by i) data from x, generate_series(0,5) i)
select data || substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', ((select sum(i * (strpos('0123456789ABCDEFGHJKMNPQRSTVWXYZ', substr(data,i,1))-1)) from generate_series(1,6) i) % 31)::int + 1, 1) from d $$;

with s as (select row_number() over (order by a) n, a::bigint serial from allocate_tote_serials(180) a),
plan as (
  select n, serial,
    case when n <= 15 then '36820e12-727f-4c81-9d41-91270dd81e0b'
         when n <= 30 then '554436d8-9159-409b-b5d5-e1031e2fa0c9'
         when n <= 60 then '0c9d3b05-135a-4a4b-a159-c0eb9cf736dd'
         when n <= 110 then 'fdf096d9-8dad-407e-b2de-e45f6280e595' end::uuid out_bk,
    case when n between 111 and 160 then '2ee49ebb-9eb0-4e38-8b61-7343f574b58d'
         when n between 161 and 174 then 'fa31acc4-ce32-4930-a5b0-6f984446fe10'
         when n between 175 and 177 then '728b61a4-26b0-4920-a600-4e4ead5b76a1'
         when n > 177 then '1380b816-bd66-443e-8e8f-55d81d109526' end::uuid last_bk
  from s)
insert into public.totes (business_id, serial, code, label, notes, status, booking_id, last_booking_id, retired_at, created_at, updated_at, is_seed)
select '7feb0d1b-2d3b-415c-9a37-34460ec44193', p.serial, pg_temp.tc(p.serial), 'Tote ' || lpad(p.n::text, 3, '0'),
  case p.n when 175 then 'Cracked lid' when 176 then 'Split corner' when 177 then 'Hinge snapped' when 178 then 'Cracked lid' when 179 then 'Warped base' when 180 then 'Label torn off, not readable' end,
  case when p.out_bk is not null then 'out' when p.n > 174 then 'retired' else 'available' end,
  p.out_bk, coalesce(p.out_bk, p.last_bk),
  case when p.n > 174 then b.returned_at + interval '1 hour' end,
  timestamptz '2026-09-14 16:00+00' + (p.n * interval '1 minute'),
  coalesce(b.delivered_at - interval '2 hours', b.returned_at, now()),
  true
from plan p left join public.tote_business_bookings b on b.id = coalesce(p.out_bk, p.last_bk)
order by p.n;
