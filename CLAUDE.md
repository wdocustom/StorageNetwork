# Working preferences

## Always open a PR after pushing a branch

When work results in commits on a non-main branch, push the branch AND open a
PR in the same step. Don't ask "want me to open a PR?" — just do it. The user
operates from production, not from feature branches or previews, so anything
unmerged is invisible to them.

Exception: if the user explicitly says "don't open a PR" or "just push, no
PR" for a specific change, honor that for that change only.

## Don't ship a fix before diagnosing the root cause

When something breaks, trace the state/data flow end-to-end before writing
code. Patching the most visible symptom without confirming root cause has
caused regressions (see PR #53's history — clipping was real but wasn't the
bug the user reported, which was state reverting on step toggles).

Concretely: for bug reports, dispatch an Explore agent or read the call
chain before editing. If a quick scan doesn't yield a clear cause, say
"I don't know yet" instead of guessing.

## Merging and deploys

- Merge only when the user says so. Ask about merging each new PR.
- To merge: mark ready (`POST pulls/N/ccr/ready_for_review`), then
  `PUT pulls/N/merge -f merge_method=merge`. Afterwards reset the work
  branch to `origin/main`, wait for the "Workers Builds: storage-network"
  check, and verify the change live on https://storage-network.app.
- Production runs on Cloudflare Workers (OpenNext); the database is
  Supabase project `dpunpdlwlxvjlllgebsl`.

## Production data

- Ask before changing or deleting production data. Schema changes are
  additive (new tables or columns), with a matching file in
  `supabase/migrations/`.

## Copy and claims (customer-facing)

- No "AI" in customer-facing copy, and no AI-style sparkle, star or
  lightning-bolt icons.
- Never promise revenue share, kickbacks, referral fees or commissions.
  No business has opted in to paying for referrals; the MAX playbook
  blocks it (`src/lib/max-playbook.ts`). An opt-in would be a
  per-business setting, not playbook wording.
- No route-optimization claims. Never criticize competitors by name.
  American spelling. Change prices only as the user directs.
- Sample people and businesses are fictional, with 555 phone numbers.
  No texting anyone.
- Emailing prospects, creating accounts for them, or anything else
  outward-facing needs the user's OK.

## Privacy and secrets

- Keep the user's name and email out of code, commits and requests to
  outside services.
- Secrets (`MAX_LEADS_INGEST_SECRET`, `META_CAPI_ACCESS_TOKEN`, Stripe keys,
  `GOOGLE_GENERATIVE_AI_API_KEY`) never go in URLs, logs, chat or code.
  Never ask the user to paste one.

## Tooling

- Don't run prettier; skip lint. Check with `npx tsc --noEmit -p .` and
  `npx vitest run`.
- Scheduled jobs are listed in `src/config/cron-jobs.ts`. A new job must
  reuse an existing schedule string (one trigger per distinct schedule).

## Grokbot (outside finder) and its guides

Grokbot runs on its own schedule in two sessions that share one Instagram
account. It reads and writes through the site's API with the
`MAX_LEADS_INGEST_SECRET` key.

- **MAX Marketing** finds customers for businesses already on Storage
  Network: `docs/max-leads-finder.md` (areas, ingest, replied, handoff,
  conversation, and the shared playbook at `/api/max-leads/playbook`).
- **Platform outreach** brings tote rental businesses onto Storage
  Network with free lead packs: `docs/platform-outreach.md`
  (`/api/outreach/prospects`). Packs are built ahead by the hourly
  `/api/cron/prospect-packs`, and skipped for businesses already on the
  platform or in areas a platform business already serves.
- Free lead packs use Gemini Flash-Lite with every lead's website checked
  (`src/lib/server/lead-research.ts`). Website checks only work in
  production, not from the sandbox.
- Lead cards show Storage Network's conversation with each lead; the
  lead's private messages stay hidden until they agree to be handed off.
