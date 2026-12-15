# White-label app for networked businesses — parked plan

Status: **parked** (December 2026). The owner decided not to build an app yet.
This file keeps the research and decisions so the next attempt doesn't start
from scratch. Context: pitching BlackCrate Co (13-market tote rental brand with
affiliates on city subdomains such as houston.blackcrateco.com) to join as a
tote network (PR #445, `supabase/migrations/205_tote_networks.sql`).

## Goal

A tote network parent (e.g. BlackCrate Co), each of its locations, and later
installer/builder networks get an app that looks like *their* brand, not
Storage Network's: their customers and operators see their logo, name and
colors.

## What already exists (the foundation)

- The site is already an installable PWA with push: `public/manifest.json`,
  `public/sw.js`, `src/hooks/usePushNotifications.ts`.
- Per-section manifest pattern: `src/app/api/plans/manifest/route.ts` gives the
  plan library its own home-screen identity (`SaveToHomeScreen.tsx` points
  `<link rel="manifest">` at it). Copy this for per-business manifests.
- Every tote business has a subdomain: `<slug>.storage-network.app` →
  `/t/<slug>` (`src/middleware.ts`).
- Network branding (name, logo, color, website) is stored on `tote_networks`
  and copied onto each location by `syncNetworkBranding`
  (`src/lib/server/tote-networks.ts`, PR #445).
- Operator tools already run in the browser: dispatch scanner (camera QR),
  crate tracking, customer move inventory.

## Decision: one Storage Network store app, branded by link

Apple guideline 4.2.6 rejects template apps that one company submits for many
brands. Separate store apps per brand would have to be published from each
brand's own developer account. So the chosen model is the Shopify POS / Toast
model:

1. **One app** in the App Store / Google Play under Storage Network's
   developer account (Apple $99/yr, Google $25 once).
2. **Brand link.** The parent's or installer's dashboard hands out links like
   `storage-network.app/app/<business-slug>` (separate operator and customer
   links). Universal Links (iOS) / App Links (Android) open the app if
   installed; otherwise a brand-styled "Get the app" page sends them to the
   store.
3. **First launch** shows that brand's sign-in screen (logo, colors, name).
   Signing in pins the app to that account/brand.
4. **Every later launch** remembers the brand and shows its splash, colors and
   account straight away.
5. **No link?** Plain sign-in; the account's business/network decides the
   brand. A lost link never strands anyone. (iOS has no native deferred deep
   link, so the account, not the link, is the source of truth.)

### Known limits (tell the customer up front)

- The **native launch screen** (first frame) is baked into the binary. Make it
  plain black with no logo, then show the brand's splash in-app.
- The **home-screen icon and name** stay "Storage Network". iOS can switch to an
  alternate icon (`setAlternateIconName`, user sees a notice), but icons must be
  bundled in the build, so a release per brand. Reserve for big networks as a
  paid add-on.
- The **store listing** says Storage Network.

### Complement: branded PWA per business

The web app opened from the brand's subdomain can be fully branded (its own
icon, name, colors, splash) via a per-business manifest. Best for customers
(one move, won't install an app); the store app is best for operators
(reliable scanner, push).

## Build plan (when resumed)

1. **Branded PWA + white-label** (web only, reused by the store app):
   - `/t/<slug>` manifest route: name, short_name, theme/background from
     network brand color, icons generated from the network logo (resize to
     192/512 + maskable), start_url per role (customer → move inventory,
     operator → dispatch).
   - Apple touch icon and splash per business.
   - Remove "Bookings powered by Storage Network" and the SN logo on `/q` and
     storefront for network locations.
   - Custom domains (e.g. houston.blackcrateco.com) — BlackCrate already uses
     city subdomains on its own domain, so a storage-network.app URL is a
     downgrade for them. Likely Cloudflare for SaaS custom hostnames.
2. **Store app shell**: Capacitor (or Expo) thin native wrapper around the
   existing pages; brand-link handling; "remember my brand"; branded sign-in
   and splash; native push. Build with Expo EAS or on a Mac —
   **never GitHub Actions** (owner's rule: Actions cost them a paid plan).
3. **Optional**: bundled alternate icons for large networks (paid add-on).
4. **Store-listed app under the brand's own name**: only if a network pays for
   it and provides its own Apple/Google developer accounts; we build and submit
   from their account.

## Pricing ideas discussed

- Branded PWA: included with the network plan.
- Store app with brand-by-link: included or small add-on.
- Own icon / own store listing: setup fee + monthly add-on ("BlackCrate in the
  App Store" is a status symbol).

## Related open work (not app-specific)

- Sales tax on bookings (BlackCrate charges it; we don't yet).
- Collecting a parent's flat monthly license fee from locations (BlackCrate
  charges affiliates $149/mo; we only support per-booking flat/percent cuts).
- "Post kit": auto-generated on-brand social posts per location (package card
  with that market's prices, open delivery days, reviews, neighborhood
  spotlight), download/share first; auto-posting via Meta Graph API later
  (needs each affiliate's business account + Meta app review).
- Installer/builder networks (second phase of PR #445): same branding and app
  approach applies.
