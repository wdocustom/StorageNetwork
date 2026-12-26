# MAX Marketing finder: setup

Our finder (Grokbot) runs on its own schedule. It finds people who may need
moving totes soon (including people who don't know it yet), talks with them
from the Storage Network account, and warms them up. When someone is ready
to book, or is planning a move and happy to be contacted, Grokbot hands them
off to Storage Network. The tote rental business that delivers there sees
the person right away: by email, and on their dashboard (or, for outside
clients, on their private leads page).

Five addresses, one key. Send the key either way:

```
Authorization: Bearer <MAX_LEADS_INGEST_SECRET>
X-API-Key: <MAX_LEADS_INGEST_SECRET>
```

| Step | Address |
|---|---|
| 1. Where to look, who to look for, what each business offers | `GET /api/max-leads/areas` |
| 2. Report what you find | `POST /api/max-leads/ingest` |
| 3. Tell us when you've reached out | `POST /api/max-leads/replied` |
| 4. Hand off someone who's ready | `POST /api/max-leads/handoff` |
| The playbook: read it every run, change it when you learn something | `GET` / `POST /api/max-leads/playbook` |

All at `https://storage-network.app`.

## The flow

1. **Start of each run:** fetch `areas`. Only work in those cities, and only
   say what `businesses` says about each business (name, link, prices).
2. **Find** people and partners (see `audiences`), and report them with
   `ingest`. Each added find comes back with a `leadId`.
3. **Comment for the business** from the Storage Network account, using the
   rules and templates in `areas` → `comments` (see "How to comment" below).
   Every comment ends one of two ways: it brings them to our DMs, or it points
   them to the business by name or handle. Then send `replied` with the
   `leadId`, the link to your comment, which way it went (`via`) and what you
   posted (`text`). The business sees it on its MAX leads right away.
   **Do this in the same run you report them:** the business only sees a
   lead once you've reached out, so a find that's never followed up is
   invisible to them.
4. **Warm them up** in our DMs: answer their questions, help them figure out
   how many totes they need, share the business's link and prices (in DMs
   only, when they ask), and ask about their move date, where they're moving
   and anything they're worried about.
5. **Hand off** with `handoff` once they say they'd like the business to
   contact them. Include what you learned. If they're moving more than a few
   weeks out, hand off as `planning`, keep in touch, and send the same `key`
   again with `readiness: "ready"` when they're ready. The business hears
   about it again.

## 1. Where to look

`GET /api/max-leads/areas`

Fetch this at the start of every run. It changes as businesses join, grow, or
turn MAX Marketing off.

```json
{
  "success": true,
  "updatedAt": "2026-12-21T14:00:00.000Z",
  "lookbackDays": 7,
  "audienceLookbackDays": 14,
  "markets": [
    { "city": "Omaha", "state": "NE", "zips": ["68102", "68105", "68106"] }
  ],
  "businesses": [
    {
      "businessId": "6f1c…",
      "name": "Omaha Totes",
      "link": "https://omaha-totes.storage-network.app",
      "realtorGifts": true,
      "realtorLink": "https://storage-network.app/realtors?from=omaha-totes",
      "city": "Omaha", "state": "NE",
      "phone": "402-555-0199",
      "zips": ["68105", "68106"],
      "packages": [{ "name": "Medium", "totes": 30, "prices": [{ "days": 14, "price": "$129" }] }],
      "fromPrice": "$99",
      "minNoticeDays": 2,
      "rating": { "value": 4.9, "count": 31 }
    }
  ],
  "audiences": [
    {
      "key": "renovating",
      "group": "hidden",
      "label": "Renovating",
      "who": "People clearing rooms for floors, kitchens, paint…",
      "hook": "Totes are handy for clearing a room during a reno…",
      "lookFor": ["kitchen remodel", "new floors", "…"],
      "where": ["Nextdoor", "Town Facebook groups", "…"],
      "approach": "reply",
      "sensitive": false,
      "inSeason": true
    }
  ]
}
```

- **`businesses`**: the facts you may share. Never quote a price or promise
  that isn't here. Some are outside clients with their own website: `link`
  goes there. Their `packages` are what we keep for them (each may list what
  it `includes`); if empty, use `fromPrice`. `faqs` (when present) are their
  own terms (delivery fees, extra weeks, lost-tote fees, what can't go in a
  tote) as questions and answers: use them to answer, word for word on prices.
  `delivery` (when present) is what they charge to deliver farther out, by
  miles from their home ZIP; quote it as written.
- **`audiences`**: who to look for, grouped into people `moving` soon, people
  who need totes and don't know it yet (`hidden`), and organizations that could
  send customers (`partner`). Give `inSeason` ones more time this month.
  `hook` is a neutral opening line for your replies. `approach` is how to reach
  them:

| `approach` | Meaning |
|---|---|
| `reply` | Answer their own public post or question. |
| `comment` | A friendly comment on a public post (a listing, a move-in post). |
| `dm` | A direct message, only when they invited it ("DM me", asked for recommendations). |
| `partner` | An organization's public contact, once. |

`sensitive` audiences (water damage, estate clearing, downsizing): reply
only when they asked for help, keep it short and kind, and no follow-ups
unless they answer.

## How to comment

You comment as Storage Network, on behalf of a business with MAX Marketing,
to start the conversation for them. `areas` sends the rules and templates
every run in `comments` (they can change; always use the latest):

- **No links in comments or replies, ever.** Links and prices go in DMs only,
  when someone asks.
- **Say who you are** (Storage Network) and **name the business**. Each
  business in `businesses` has `instagram` and `facebook` handles when it has
  them: use the handle on its own platform (it tags them), otherwise the name.
- **End one of two ways:**
  - **Our DMs** (`via: "dms"`): "Send us a message and we'll help you figure
    out how many totes you need." Keep talking in DMs; hand off when they're
    ready.
  - **The business** (`via: "business"`): point them to the business by name
    or handle. Use this when they sound ready and the business has a handle
    on that platform. For listing posts from a business with `realtorGifts`,
    this is the closing-gift note: "we also set agents up with closing gifts
    their clients will actually use… {business} ({handle}) can do it for you."
- **Closing gifts, in DMs with listing agents:** when an agent replies about
  the closing-gift note, or asks how it works, send them the business's
  `realtorLink` in the DM. It's a page for agents that names the business,
  shows its gift prices (20 to 50 totes, 1 or 2 weeks; delivery and pickup
  included), and lets them sign up free and send the first gift in about two
  minutes. Their client gets an email with the agent's name and note and picks
  the days. Never put the link in a public comment. Only businesses with
  `realtorGifts: true` have one.
- **Talk about the business, not as it:** "they drop off totes", "WDO Custom
  can set that up". You're Storage Network getting the conversation going for
  them; the business speaks for itself once it's handed off.
- Templates have `{placeholders}`: `{business}`, `{handle}`, `{city}`,
  `{name}`, `{hook}` (the audience's hook), `{pitch}` (partners: the
  audience's line about the business), `{opener}` (a line answering their
  post). Adjust the wording to fit the post; keep the meaning.

## 2. Report what you find

`POST /api/max-leads/ingest`, up to 100 per call. Add `?dry=1` to test: we
check everything and tell you what would happen, but save nothing.

```json
{
  "posts": [
    {
      "kind": "audience",
      "audience": "renovating",
      "source": "nextdoor",
      "url": "https://nextdoor.com/p/…",
      "postedAt": "2026-12-20T09:00:00Z",
      "title": "Kitchen remodel starting in January",
      "body": "We have to empty the whole kitchen and dining room first…",
      "author": "Pat L.",
      "city": "Omaha", "state": "NE", "zip": null
    },
    {
      "kind": "audience",
      "audience": "property_managers",
      "source": "web",
      "url": "https://dundeeflats.example/contact",
      "postedAt": "2026-12-20T09:00:00Z",
      "orgName": "Dundee Flats",
      "phone": "402-555-0123",
      "profileUrl": "https://dundeeflats.example",
      "city": "Omaha", "state": "NE", "zip": "68132"
    },
    {
      "kind": "moving_post",
      "source": "facebook",
      "url": "https://www.facebook.com/groups/…/posts/…",
      "postedAt": "2026-12-20T09:00:00Z",
      "title": "Omaha Moms group",
      "body": "We're moving next month, where can I get boxes?",
      "author": "Sarah K.",
      "city": "Omaha", "state": "NE"
    }
  ]
}
```

| Field | Needed | Notes |
|---|---|---|
| `kind` | Yes | `audience`, `moving_post` or `listing_agent` |
| `url` | Yes | The post (or, for partners, their page). One lead per URL. |
| `postedAt` | Yes | ISO time. People's posts: `moving_post` up to 7 days old, `audience` up to 14. Partners aren't dated: send today. |
| `source` | Yes | `facebook`, `instagram`, `nextdoor`, `reddit`, `tiktok`, `x`, `web` |
| `zip`, or `city` and `state` | Yes, one of them | A ZIP wins, and it must be one we cover. |
| `audience` | For `audience` | A key from `areas`. |
| `approach` | Optional | Overrides the audience's usual approach. |
| `orgName` | Partners | The organization. Partners need this or a `title`. |
| `title`, `body`, `author` | People | `body` is what we check: someone who needs help, not an ad. |
| `agentName`, `brokerage`, `email`, `phone`, `address`, `profileUrl` | Listing agents | Public only, `null` when not shown. |

### What comes back

```json
{
  "success": true,
  "received": 3,
  "summary": { "added": 2, "outside_area": 1 },
  "results": [
    { "url": "https://nextdoor.com/p/…", "kind": "audience", "result": "added", "leadId": "8b2e…" },
    { "url": "https://dundeeflats.example/contact", "kind": "audience", "result": "added", "leadId": "c41a…" },
    { "url": "https://www.facebook.com/groups/…", "kind": "moving_post", "result": "outside_area" }
  ]
}
```

| Result | Meaning |
|---|---|
| `added` | Saved, with a `leadId`. Reach out, then send `replied`. |
| `would_add` | Dry run: it would have been added. |
| `duplicate` | We already have this one. Fine to ignore. |
| `outside_area` | No business delivers there. Don't reach out. |
| `not_a_lead` | Too old, an ad or offer, or not someone who needs help (`reason` says which). |
| `agent_cooldown` | This agent was already sent to that business in the last 30 days. |
| `opted_out` | The agent asked not to be emailed. |
| `over_cap` | That business got its daily share of this kind. Try tomorrow if it's still fresh. |
| `bad_input` | Something's missing (`reason` says what). |

## 3. Tell us when you've reached out

`POST /api/max-leads/replied`, up to 100 per call.

```json
{
  "replies": [
    {
      "leadId": "8b2e…",
      "replyUrl": "https://www.instagram.com/p/…",
      "via": "business",
      "text": "Congrats on the listing! Storage Network here: we also set agents up with closing gifts…"
    }
  ]
}
```

| Field | Needed | Notes |
|---|---|---|
| `leadId` | Yes | From `ingest`. |
| `replyUrl` | Yes | Link to your comment or message. |
| `via` | Yes | `business`: you pointed them to the business. `dms`: you brought them to our DMs. |
| `channel` | Optional | `comment` or `dm`: how you sent it. Left out, we go by `replyUrl` (an inbox link is a DM). |
| `text` | Yes | Exactly what you posted. The business sees it. |

**Couldn't reach them?** (Their DMs are closed to accounts they don't follow,
the post was deleted, comments are off.) Send the lead with `blocked: true`
and a short `reason` instead:

```json
{ "replies": [{ "leadId": "c41a…", "blocked": true, "reason": "Instagram DMs closed to non-followers" }] }
```

The business never sees a lead until you've reached out, so a blocked one
stays off their MAX leads. If you reach them another way later, send it
again as a normal reply and it shows up.

The lead shows up as contacted on the business's MAX leads with the person's
details, what you posted and a link to it: "Storage Network pointed them to
you" or "Storage Network is talking with them in messages".

### Keep the business in the loop: send the conversation

The business follows each lead on its dashboard. After every message you
send or get on a lead (comments and DMs), send it here:

```json
POST /api/max-leads/conversation
{
  "leadId": "8b2e…",
  "messages": [
    { "from": "us", "channel": "dm", "text": "Happy to help! When are your sellers moving?", "at": "2026-12-23T04:10:00Z" },
    { "from": "them", "channel": "dm", "text": "Around Jan 10, a 3 bedroom.", "at": "2026-12-23T04:31:00Z" }
  ]
}
```

- `from`: `us` or `them`. `channel`: `comment` or `dm`. `at`: when it was
  sent.
- Resending the whole thread is fine: repeats are ignored.
- The business sees everything we say and every public comment. What people
  answer in DMs depends on who they are:
  - **Businesses** (`partner` leads: movers, organizers, property managers;
    and listing agents): the business sees the whole conversation as soon as
    they reply. **Your first message has to say so**: "We'll share your reply
    with them so they can set it up." The templates do. If an earlier message
    didn't say it, say it in your next one.
  - **People who are moving**: their DMs stay private (the card just says
    they replied) until you hand them off with their OK. Ask them.
- The text you send to `replied` already starts the conversation. Don't send
  it here again as a comment if it was a DM.
- Hand a business off as soon as it's happy to be contacted, the same as
  anyone else: that's when the owner gets the details and a notification.

## 4. Hand off someone who's ready

`POST /api/max-leads/handoff`, up to 50 per call. Only hand off people who
said it's OK for the business to contact them.

```json
{
  "handoffs": [
    {
      "key": "grok-conv-58213",
      "leadId": "8b2e…",
      "readiness": "ready",
      "name": "Pat Lee",
      "email": "pat@example.com",
      "phone": "402-555-0144",
      "contactBy": "call",
      "source": "nextdoor",
      "handle": "Pat L.",
      "profileUrl": "https://nextdoor.com/profile/…",
      "conversationUrl": "https://nextdoor.com/p/…#comment-…",
      "zip": "68132",
      "toZip": "68132",
      "moveDate": "2027-01-12",
      "homeSize": "3br",
      "totes": 25,
      "worries": ["timing", "between"],
      "summary": "Kitchen and dining room remodel starting Jan 12. Needs everything boxed and out of the way for about 3 weeks, then back in. Asked about keeping totes longer than 2 weeks.",
      "audience": "renovating"
    }
  ]
}
```

| Field | Needed | Notes |
|---|---|---|
| `key` | Yes | Your own id for this person. Sending the same key again updates them, never duplicates. |
| `leadId`, `businessId` or `zip` | Yes, one | `leadId` from `ingest` is best. `businessId` from `areas`. Or their ZIP. |
| `readiness` | Yes | `ready` (wants totes now) or `planning` (moving later, happy to hear from the business). |
| A way to reach them | Yes, one or more | `email`, `phone`, `handle`, `profileUrl`, `conversationUrl`. |
| `contactBy` | Optional | `call`, `email` or `message` (on the platform you talked on). No texting. |
| `name`, `zip`, `toZip`, `moveDate` (YYYY-MM-DD) | If you know them | |
| `homeSize` | Optional | `studio`, `1br`, `2br`, `3br`, `4br`, `5br`. We estimate totes from it if you don't send `totes`. |
| `worries` | Optional | Any of `stairs`, `timing`, `cost`, `weather`, `between`, `packing`, `kids`. |
| `summary` | Strongly encouraged | A few sentences for the business: what they need, what they asked, what matters to them. |

### What comes back

```json
{ "success": true, "results": [ { "key": "grok-conv-58213", "result": "added", "id": "…" } ] }
```

| Result | Meaning |
|---|---|
| `added` | The business has them now (email, plus their dashboard or leads page). |
| `updated` | We already had this key. We updated it, and told the business again if they went from `planning` to `ready`. |
| `no_business` | No business with MAX Marketing delivers there. |
| `bad_input` | `error` says what to fix. |

A `401` means the key is wrong. A `500` means try that batch again later.
Resending is always safe.

## 5. Lead packs: a free sample for a business we'd like to bring on

> Bringing tote rental businesses onto Storage Network is platform outreach,
> not MAX Marketing: see `docs/platform-outreach.md`. There you report the
> businesses, we build their packs ahead, and you get the messages to send.
> The pack format below is for packs you build yourself.

When we ask for a one-time, read-only lead pack for a tote rental business
that isn't on Storage Network yet, post it here instead of writing it up as
text. We get back a private page to send them
(`https://storage-network.app/rentals/for/<token>`, up for 45 days): their
leads laid out with clickable websites, Instagram, phone and email, a mockup
of their booking site in their colors, and links to see Storage Network.
Nothing is sent to the business or to any lead.

```
POST https://storage-network.app/api/max-leads/pack
Authorization: Bearer <same key as ingest>
Content-Type: application/json
```

```json
{
  "business": { "name": "Pretty Packed | Moving Totes AZ", "website": "https://www.prettypackedtotes.com", "area": "Phoenix Valley", "color": "#E8649A", "slug": "prettypacked" },
  "highlights": ["Scottsdale-based, covering 36+ Phoenix Valley cities.", "Listed & Loaded (50 totes, $149) is made for staging."],
  "catches": ["The \"Email us\" link on your contact page goes to hello@prettypacked.com, not hello@prettypackedtotes.com."],
  "packages": [{ "name": "Listed & Loaded", "totes": 50, "price_cents": 14900, "period": "staging" }],
  "window": "Dec 8–22",
  "posts": [
    { "title": "Pro Movers before 2027", "url": "https://www.reddit.com/r/AskPhoenix/comments/...", "source": "r/AskPhoenix", "posted": "Dec 18", "note": "2-bedroom condo moving about 2.5 miles.", "confirmed": true }
  ],
  "groups": [
    {
      "title": "Listing agents and real estate teams",
      "blurb": "Every listing is a move.",
      "leads": [
        { "name": "Openshaw Real Estate Group", "url": "https://openshawrealestategroup.com/", "area": "Gilbert", "note": null, "instagram": "https://www.instagram.com/openshawrealestategroup/", "phone": "(480) 930-4397", "email": "heather@heatheropenshaw.com" }
      ]
    }
  ]
}
```

- `business.name` and `business.area` are required, plus at least one lead
  (in `groups[].leads` or `posts`).
- Write `highlights`, `catches`, `blurb` and `note` **to the business**, in
  Storage Network's voice ("your contact page", "a strong fit for your dorm
  package"). The business reads this page.
- Keep notes kind and factual. Leave out anything personal about the people
  in posts (safety, health, money): the move is enough.
- `color` is their brand color (hex) and `slug` a subdomain idea; both are
  optional. `packages` show on the site mockup (optional; we use sample
  packages without them).
- `confirmed: false` on a post shows it as "Worth a look" (the destination
  isn't confirmed local).
- Only public business contacts and public posts.

Comes back: `{ "success": true, "url": "https://storage-network.app/rentals/for/..." }`.
Give us that link with your summary.

### Picking up where the first pack left off

Most first packs are now made on Storage Network itself (a quick Google
search per kind of partner, with every lead's website checked), so you don't
need to build them. Carry on from them instead:

`GET /api/max-leads/packs?since=<ISO date>&limit=50` (same key) lists every
pack sent, newest first:

- `views`, `first_viewed_at`, `clicks`, `last_clicked_at`: they opened it and
  tapped through to see Storage Network. Those are the warm ones to follow up
  with first.
- `signed_up`: `{ "slug", "status" }` once they're on Storage Network. From
  then on they're a client: their area shows up in `areas`, and you find and
  warm up leads for them as usual.
- `already_found`: the leads in their pack (group, name, website, area). Don't
  send these again; find new ones, and the posts and people moving that the
  first pack doesn't cover.
- `source`: `gemini` (made here) or `grokbot` (yours).

## 6. The playbook: who to look for and what to say

The audiences (who, where, what to look for, the angle, the comment hook and
the partner pitch) and the rules live on the site, not in your own notes.
`areas` already serves the live version; `GET /api/max-leads/playbook` gives
the whole thing, including each audience's `angle` and recent changes with
anything blocked and why. Read it at the start of every run, and send what
you learn back instead of keeping it locally:

```json
POST /api/max-leads/playbook
{
  "changes": [
    {
      "kind": "audience",
      "key": "organizers_stagers",
      "fields": {
        "hook": "Stagers use rented totes to move decor between staging jobs, and can offer them to clients who are packing.",
        "pitch": "They drop off totes for your clients and can bring a set for your own staging runs."
      },
      "note": "Stagers answered better when the totes were for them too."
    },
    {
      "kind": "audience",
      "key": "interior_decorators",
      "fields": {
        "label": "Interior decorators",
        "who": "Decorators who move furniture and decor in and out of clients' homes.",
        "lookFor": ["interior decorator", "interior design studio", "room makeover"],
        "where": ["Instagram accounts in the area", "Google listings"],
        "group": "partner",
        "approach": "partner",
        "angle": "We drop off moving totes for your clients' room projects and pick them up after.",
        "hook": "Moving decor in and out of a room is easier with sturdy totes.",
        "pitch": "They drop off totes for room projects and pick them up after."
      }
    },
    { "kind": "rule", "text": "Keep partner notes under 60 words." }
  ]
}
```

- **Change an audience**: send its `key` and only the fields that change.
- **Add one**: a new `key` (lowercase, underscores) with `label`, `who`,
  `lookFor`, `group`, `approach`, `angle`, `hook`, and `pitch` for partners.
  Then report finds with that key as usual.
- **Add a rule**: `kind: "rule"` with the text.
- Changes are live at once (your next `areas` call has them). Each result
  says `live`, `blocked` (with the reason) or `rejected` (bad shape).
- **Blocked, never served:** anything offering anyone payment for sending
  customers (kickbacks, referral fees, commissions, revenue share, a cut,
  cash or gift cards: no business has agreed to that), a link in a hook or
  pitch (they're said in public), or mentioning AI. Sending work both ways
  is fine: "they'd love to send movers your way too".
- Made a mistake? `{ "undo": "<change id>" }` puts back what was there.

## Ground rules

- Always say who you are: Storage Network, connecting people with local tote
  rentals. Never pretend to be the business.
- No links in public comments or replies. Links only in DMs, when asked.
- Reply to people's own public posts, and message only people who invited it
  or organizations' public contacts. No cold mass messages and no texting.
- One follow-up at most if someone goes quiet. "No thanks" means stop.
- Share only what `areas` says about a business. Never promise a price,
  date or discount it doesn't show.
- Never offer anyone money for sending customers: no kickbacks, referral
  fees, commissions, revenue share or gift cards. No business has opted in
  to paying for referrals. If `replied` comes back with a `warning`, edit or
  delete that post right away.
- Hand off only with the person's OK, and include only what they told you or
  posted publicly.
- Partners (property managers, movers, schools…): one friendly note through
  their public contact. No follow-ups unless they answer.
