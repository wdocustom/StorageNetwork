# Businesses' own domains

A business on Your own brand or MAX can put its booking site on its own
domain (Settings, "Your own domain"). `tote-boss.storage-network.app` and
`www.calltoteboss.com` then open the same site with the same data. The
subdomain never stops working and never forwards.

The option stays hidden until both variables in step 5 are set.

## Turning it on (once, in the Cloudflare dashboard)

1. **storage-network.app > SSL/TLS > Custom Hostnames**: choose Enable.
   Cloudflare asks for a payment method. 100 domains are included, then
   $0.10 a month each.
2. **DNS > Records**: add type `AAAA`, name `sites`, address `100::`,
   proxied (orange cloud).
3. **SSL/TLS > Custom Hostnames**: set the fallback origin to
   `sites.storage-network.app` and wait until it says Active.
4. **Workers Routes**: add the route `*/*` with the worker
   `storage-network`. Keep the existing routes.
5. **My Profile > API Tokens**: create a custom token with the permission
   **Zone > SSL and Certificates > Edit**, for the zone storage-network.app
   only. Then, on the `storage-network` worker under Settings > Variables
   and Secrets, add:
   - `CLOUDFLARE_DOMAINS_TOKEN` (type Secret): the token
   - `CLOUDFLARE_DOMAINS_ZONE_ID` (type Text): the zone ID on the domain's
     Overview page

## How it works

- The owner adds one CNAME: `www` (or `book`) pointing at their own
  storage-network.app address. That record is also the proof the domain is
  theirs, so claiming someone else's domain does nothing.
- `acme.com` without www can't take a CNAME at most companies, so they
  forward it to `https://www.acme.com`. On Cloudflare it takes a second record.
- `cloudflare/worker.ts` turns a request for their domain into one for their
  subdomain before the app sees it (`src/lib/site-domain.ts`). An address we
  don't know gets a plain "almost ready" page, never the platform.
- A domain goes live when the owner's Settings page checks it (every 15
  seconds while open), when its first visitor arrives, or on the hourly
  `/api/cron/site-domains` run.
- While connected, `tote_businesses.custom_domain` holds the address. Search
  engines, customer emails, the branding kit and QR codes use it. If the
  record is gone for more than three hours, all of those go back to the subdomain.
- Setup in progress is in `tote_business_domains` (migration 243).
