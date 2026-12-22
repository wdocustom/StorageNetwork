-- 1) Delivery charges by distance: [{ over_miles, price_cents }], closest first
--    ("More than 30 miles: $30"). Added to a booking from the delivery ZIP.
alter table public.tote_businesses
  add column if not exists distance_fees jsonb not null default '[]'::jsonb;

-- 2) Each ZIP belongs to one rental business: whoever covered it first.
--    A newer business nearby gets its radius minus ZIPs already served.
--    service_zips stays the list everything reads; this table decides it.
create table if not exists public.tote_zip_claims (
  zip         text primary key,
  business_id uuid not null references public.tote_businesses(id) on delete cascade,
  claimed_at  timestamptz not null default now()
);
create index if not exists tote_zip_claims_business_idx on public.tote_zip_claims (business_id);
alter table public.tote_zip_claims enable row level security;

-- The same owner's businesses, or locations of one network, never block each other.
create or replace function public.tote_biz_friendly(h uuid, p uuid) returns boolean
language sql stable set search_path = public as $$
  select h = p or exists (
    select 1 from tote_businesses hb, tote_businesses pb
    where hb.id = h and pb.id = p
      and ((hb.owner_id is not null and hb.owner_id = pb.owner_id)
        or (hb.network_id is not null and hb.network_id = pb.network_id))
  );
$$;

-- A business keeps its ZIPs while it's operating (live on a plan, or on MAX),
-- and for its first 30 days while it sets up. One that has stopped gives
-- them up to the next business that wants them.
create or replace function public.tote_biz_holds_zips(h uuid) returns boolean
language sql stable set search_path = public as $$
  select exists (
    select 1 from tote_businesses b
    where b.id = h
      and b.slug !~ '^demo($|-)'
      and ((b.status = 'live' and b.subscription_status in ('active', 'trialing', 'past_due'))
        or b.max_marketing_status in ('active', 'trialing', 'past_due')
        or b.created_at > now() - interval '30 days')
  );
$$;

-- Claim the ZIPs a business wants (its radius, home ZIP first). Returns the
-- ones it gets, in the same order: free ones, its own, ones a friendly
-- business holds, and ones whose holder has stopped (removed from that
-- holder's area). ZIPs it no longer wants are let go.
create or replace function public.claim_tote_zips(p_business uuid, p_zips text[])
returns text[] language plpgsql security definer set search_path = public as $$
declare
  granted text[];
begin
  delete from tote_zip_claims where business_id = p_business and not (zip = any (coalesce(p_zips, '{}')));
  if coalesce(cardinality(p_zips), 0) = 0 then
    return '{}';
  end if;

  perform 1 from tote_zip_claims where zip = any (p_zips) for update;

  -- A stopped, unrelated holder loses these ZIPs from its area too
  update tote_businesses b
     set service_zips = array(
       select z from unnest(b.service_zips) z
        where not (z = any (p_zips) and exists (select 1 from tote_zip_claims c where c.zip = z and c.business_id = b.id)))
   where b.id in (
     select c.business_id from tote_zip_claims c
      where c.zip = any (p_zips) and c.business_id <> p_business
        and not tote_biz_friendly(c.business_id, p_business)
        and not tote_biz_holds_zips(c.business_id));

  insert into tote_zip_claims (zip, business_id)
  select distinct z, p_business from unnest(p_zips) z
  on conflict (zip) do update
     set business_id = excluded.business_id, claimed_at = now()
   where tote_zip_claims.business_id <> excluded.business_id
     and (tote_biz_friendly(tote_zip_claims.business_id, excluded.business_id)
       or not tote_biz_holds_zips(tote_zip_claims.business_id));

  select coalesce(array_agg(u.z order by u.ord), '{}') into granted
    from unnest(p_zips) with ordinality as u(z, ord)
   where exists (select 1 from tote_zip_claims c
                  where c.zip = u.z and (c.business_id = p_business or tote_biz_friendly(c.business_id, p_business)));
  return granted;
end;
$$;

revoke all on function public.claim_tote_zips(uuid, text[]) from public, anon, authenticated;
