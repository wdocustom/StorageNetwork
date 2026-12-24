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

## Connecting by signing in (Domain Connect)

The main way to connect: the owner taps "Connect with IONOS", signs in on that
company's own site, approves, and comes back connected. It uses the open
Domain Connect standard. We never see a password.

The button shows by itself for a company once all of this is true, and its
customers get the steps by hand until then:

1. The `storage-network` worker has the secret `DOMAIN_CONNECT_PRIVATE_KEY`.
2. The matching public key is published as TXT records named `_dck1` on
   storage-network.app (`domain-connect/public-key.txt`, one record per line).
3. Our two templates (`domain-connect/*.json`) are in the public list at
   github.com/Domain-Connect/Templates, by pull request. The text for each
   request is in `domain-connect/listing-*.md`.
4. The company has accepted them. Cloudflare: email
   domain-connect@cloudflare.com with the template links, the key record's full
   name (`_dck1.storage-network.app`), a logo, and proxy status **off**. Others:
   contacts are at domainconnect.org/dns-providers.

`booking-site` adds the one record. `booking-site-main` also forwards the
domain without www; not every company offers that, so we fall back to the
first and show the owner that last step.

Companies that don't take part (Wix, Namecheap, Bluehost, SiteGround and
others) stay on the steps by hand.

Check a template with `dc-template-linter -merge-or-fail <file>`.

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
