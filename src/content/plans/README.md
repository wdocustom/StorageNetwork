# Adding a plan to the catalog

Every DIY plan sold on Storage Network is a row in `public_plan_purchases`.
Adding a plan never needs a new table, a new checkout type or a new branch
in the Stripe webhook. `src/lib/catalog/purchases.test.ts` fails, and names
the missing piece, if one of the steps below is skipped.

## A fixed plan (a finished plan, like the Adirondack chair)

1. Put the plan's HTML in `private/<name>.html`. It's never served
   as a static file.
2. Register it in `src/lib/server/private-files.ts`. Cloudflare Workers
   have no filesystem, so the HTML is bundled into the server code.
3. Add a `PUBLIC_PLANS` entry in `src/lib/plans-config.ts`: id, name,
   price in cents, includes, `htmlFile`, preview image.
4. Add an offer in `src/lib/catalog/offers.ts`, with
   `purchase: { table: "public_plan_purchases", planId: "<id>", checkoutType: "public_plan" }`,
   and its id to `OfferId` in `src/lib/catalog/types.ts`.
5. Add the catalog item to a file in this folder (`kind: "fixed"`,
   `engine: "fixed"`). Give it its facts (skill, hours), a thumbnail in
   `public/images/catalog/` and SEO.

That's all. Checkout is `/api/plans/checkout`, the access page is
`/plans/access`, and the plan's page is generated from the catalog.

Every paid session is recorded in three places, so a closed tab never loses
a sale:

- the Stripe webhook
- the buyer's return to the access page
- the hourly reconcile job

All three go through `lib/server/plan-fulfilment`. The buyer's plan shows up
in My Builds and in "Resend my link".

## A preset of an existing engine (a tote rack size, a shed)

Add the catalog item with `presetParams`, and point it at the engine's
existing offer. Nothing else is needed.

## A new engine

This is code: the engine's designer, its guide, and a checkout that records
into `public_plan_purchases` with its own `plan_id`. Add its checkout type to
`src/lib/plan-checkout-types.ts` and handle it in `fulfilPlanSession`.
