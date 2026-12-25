# Hosting on Cloudflare Workers

The app runs on Cloudflare Workers via [OpenNext](https://opennext.js.org/cloudflare).
Cutover is done: storage-network.app and www are Custom Domains on the Worker,
and every cron runs here. Vercel no longer builds anything (`vercel.json` sets
`git.deploymentEnabled: false`, Nov 17, 2026); the Vercel project can be deleted.
The few Vercel-only reads left in the code (Edge Config, x-vercel-* headers,
VERCEL_URL) fall back to their Cloudflare equivalents or defaults.

## Pieces

| File | What it does |
|---|---|
| `wrangler.jsonc` | Worker config: bindings, CPU limit, cron triggers |
| `open-next.config.ts` | Next.js cache in R2, ISR revalidation queue |
| `cloudflare/worker.ts` | Worker entry: serves the app + runs cron jobs (bundled by `scripts/compact-worker.mjs`) |
| `src/config/cron-jobs.ts` | Single list of cron jobs (test keeps wrangler + vercel.json in sync) |
| `src/lib/request-meta.ts` | Client IP + geo from Cloudflare or Vercel headers |

## Commands

```bash
npm run cf:build     # build for Workers
npm run cf:preview   # build + run locally on the Workers runtime (uses .dev.vars)
npm run cf:deploy    # build + deploy
```

## One-time setup

1. `npx wrangler login` (or set `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`).
2. `npx wrangler r2 bucket create storage-network-opennext-cache`
3. Add every variable from `.env.example` that production uses:
   - Secrets: `npx wrangler secret put NAME` (or dashboard → Worker → Settings → Variables).
   - `NEXT_PUBLIC_*` values are baked in at **build** time, so they must also be
     set in the environment that runs `cf:build` (shell, or Workers Builds settings).
4. `npm run cf:deploy` → test on the `*.workers.dev` URL.
5. Stripe: add the Workers URL as a webhook endpoint (platform + Connect) and
   test, or skip and repoint at cutover.
6. Zone → Rules → Managed Transforms → enable **Add visitor location headers**
   (city/region in analytics; country works without it).
   Add keys as type **Secret**. Plain-text dashboard variables survive deploys
   only because of `keep_vars: true` in wrangler.jsonc.
7. Cutover: merge the change that sets `CRONS_ENABLED` to `"true"` and drops
   the crons from `vercel.json` (jobs then run only on Cloudflare), add the domain as a Custom Domain on the Worker (domain must be on
   Cloudflare DNS), confirm, then remove the Vercel project. (Done: Vercel
   builds are off in `vercel.json`; delete the project in the Vercel dashboard.)

## Limits to know

- Worker size limit is 10 MB compressed; the build is ~7.9 MB. Check with
  `npx wrangler deploy --dry-run` after adding big server-side dependencies.
- `export const maxDuration` is ignored on Workers. CPU time is capped at
  5 min (`limits.cpu_ms`); network waits don't count toward it.
- Cron triggers run in UTC.
