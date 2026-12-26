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

## Marketing emails

Applies to every promotional email: offers, upsells and cross-sells. Receipts,
booking updates and other service emails keep their own rules.

**Before writing**
- Read `psychology.md`. Pick one segment, one trigger, one offer.
- Trigger on real Supabase behavior (purchases, plan opens, logins, setup
  stage), never a plain list. Query how many people qualify today and tell
  the user.
- Never offer something the person already owns or can get free. Read prices
  and discounts from their constants; never type them into a template.

**Copy**
- First person, from the founder, signed with `MARKETING_SENDER_NAME` (a
  Worker variable, because the name stays out of the repo).
- One primary CTA, a button, repeated at most once. Any other link is plain
  text and clearly secondary.
- Give 3 subject lines (about 45 characters or less) each with its own
  preview text (40 to 90 characters) that adds to the subject instead of
  repeating it. Say which one you'd send.
- Real proof only. Disclose when a quoted reviewer got something free. No
  income claims, invented urgency or made-up stories.

**HTML**
- Mobile first: one column, 600px max, tables with inline CSS, 16px body
  text, buttons at least 44px tall. No scripts, web fonts or forms.
- Black `#000000`, yellow `#facc15`, white text, system fonts, logo at
  `/landing_page_logo.png`. Must stay readable when a mail app forces its own
  dark or light mode; Gmail recolors dark text on light buttons, so
  buttons are pictures: use `emailButton`.
- Under 102KB (Gmail clips there); aim for under 50KB. It must make sense
  with images off: offer, price and CTA are always live text or alt text.
- Escape every customer value with `escapeHtml`.

**Infographics**
- Don't fake complex graphics in HTML/CSS. When a visual helps the pitch,
  give the user a ready-to-paste Gemini prompt, the aspect ratio and the
  export width (1200px, shown at 600px), and code an `<img>` slot with alt
  text, a width, and a background color for when it's blocked.
- The email must send cleanly without the image: no URL, no slot.
- Keep words in the image to a minimum, and check any that appear.

**Sending**
- Cloudflare Email Sending only, through `sendTransactionalEmail` in
  `src/lib/emails/core.ts`. No Resend or any other email provider.
- Include a plain-text version, an unsubscribe link, `List-Unsubscribe` and
  `List-Unsubscribe-Post` headers, and the mailing address line
  (`mailingLine`). The address comes only from the `MAILING_ADDRESS` Worker
  secret, because this repo is public; never put it in code or tests. It's
  unset for now, at the user's request.
- Check opt-outs (`customer_marketing_optouts`; for installers also
  `weekly_digest_opted_out`) right before sending. Opening an unsubscribe
  link must not unsubscribe anyone; only the button (POST) does.
- Build on `src/lib/emails/marketingLayout.ts` and the shared rules in
  `src/lib/server/marketing-campaigns.ts`. `mini-upsell.ts` and
  `miniUpsellTemplate.ts` are the example to follow.
- Campaign keys start with `upsell_`. A campaign sends only while its key is
  in the Worker variable `MARKETING_CAMPAIGNS_ON`.
- Record each send before it goes out, so nobody gets the same email twice.
- At most one marketing email per person every 7 days. Service emails,
  review requests, guide check-ins and the tote inventory email don't count.

**Approval**
- Show the user a live HTML preview they can open on a phone before
  finalizing, with sample data (fictional people).
- Nothing goes to customers until the user approves that specific email.
  Ship new campaigns switched off, and test-send only to the user.
- Test eligibility, opt-outs, no double sends, and HTML size.

## All emails, service ones too

- One look: every email sits on `emailPage`
  (`src/lib/emails/components/masterEmailLayout.ts`), through
  `masterEmailLayout`/`emailShell` or `marketingShell`, and uses the pieces in
  `components/emailParts.ts` (`emailButton`, `secondaryLink`, `detailsTable`,
  `eyebrow`, `noticeBox`). Don't write buttons or rows by hand.
- A new button label goes in `components/buttonLabels.ts`; then run
  `node scripts/email-buttons.mjs` to draw its picture.
- Sentence case, no all-caps labels, no emoji. Never dark text on yellow.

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
- Lead cards show Storage Network's conversation with each lead. Businesses'
  (movers, realtors) replies show right away, and our first message says so;
  people moving keep theirs private until they agree to be handed off.
