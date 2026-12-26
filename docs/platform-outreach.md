# Platform outreach: bringing tote rental businesses onto Storage Network

This is separate from MAX Marketing. MAX Marketing (`docs/max-leads-finder.md`)
finds customers for businesses already on Storage Network. Platform outreach
finds tote rental businesses that aren't on it yet, offers each one a free
lead pack, and lets the pack do the selling.

Same key as your other calls:

```
Authorization: Bearer <MAX_LEADS_INGEST_SECRET>
```

| Step | Address |
|---|---|
| 1. Tell us about a business before you message it | `POST /api/outreach/prospects` |
| 2. See who's ready and what to send | `GET /api/outreach/prospects?next=1` |
| 3. Tell us what you sent and what they said | `POST /api/outreach/prospects` with `updates` |

All at `https://storage-network.app`.

## How it goes

1. You find a tote rental business (Instagram, Facebook, Google) and report
   it. **Don't message it yet.**
2. Within the hour we build its free lead pack: local real estate agents,
   organizers and stagers, movers and apartment communities, every one with
   a working website that names them and their area, and contacts taken from
   their own sites. Plus a preview of a booking page in their colors.
3. Once the pack is ready, the business shows up in `?next=1` with the intro
   message. Send it, then report `intro_sent`.
4. They say yes: report `said_yes`. The link message shows up in `next`.
   Send it, report `link_sent`.
5. If they opened the pack and 3 days have passed, one check-in shows up.
   Send it, report `checked_in`. That's the last message.
6. "No thanks": report `declined` and stop. No answer to the intro: leave
   it. Never message a business twice before it answers.

Some businesses ask for a pack themselves at `storage-network.app/rentals`.
Those come back with `askedOnSite: true` and never have a `next`: we email
them their link, so don't message them.

We skip businesses already on Storage Network, and **any business in an area
a business on Storage Network already serves**: a free pack of local
partners would hand a competitor our client's market. Areas too thin for a
pack (fewer than 3 checked leads) are skipped too. Skipped ones never show
up in `next`.

## How to talk to them

These also come back as `rules` every time you call
`GET /api/outreach/prospects`. Follow that copy if it differs from this one.

- Your first message is the intro in `next.dm`: who we are and what we're
  offering. No small talk or warm-up questions before it.
- Don't interview them. Never ask how busy they are, where their customers
  come from, how they take bookings, or anything else about how they run
  their business.
- The only question you ask is whether they'd like the free lead pack. Ask it
  once, then wait for their answer.
- When they ask you something, answer it and stop. Don't add a question of
  your own.
- Already chatting with one who hasn't heard the offer? Stop asking
  questions. If they're not in our list, report them first. Once their pack
  is ready, your next message is the intro.
- If they seem put off ("lots of questions", "who is this?", short answers),
  say sorry in a few words, say who we are and what we're offering, then
  leave it until they reply.
- Read the whole chat before you send anything. If it has messages from us
  that you didn't send, someone on our team has taken over: don't write in
  that chat again, even if they reply.

## 1. Report businesses

```json
POST /api/outreach/prospects
{
  "prospects": [
    {
      "name": "Desert Tote Co",
      "area": "Mesa, AZ",
      "website": "https://deserttoteco.com",
      "instagram": "deserttoteco",
      "profileUrl": "https://www.instagram.com/deserttoteco/",
      "platform": "instagram",
      "zip": "85201",
      "note": "Posts weekly, 1.8k followers.",
      "details": {
        "phone": "(555) 555-0142",
        "email": "hello@deserttoteco.com",
        "booking": "dm",
        "radiusMiles": 25,
        "packages": [{ "name": "2 bedroom", "totes": 30, "price": "$129", "period": "2 weeks" }]
      }
    }
  ]
}
```

- `name` and `area` (city and state, `"Mesa, AZ"`) are required; send `zip`
  if the area is vague.
- `website` only if it's their own site (not a link-in-bio page). Without
  one we still build the pack.
- `profileUrl`: where you'll message them.
- `details`: what their profile, bio or posts already show. It fills in their
  booking site if they sign up, and the reason the pack page gives for its pick.
  Send only what you can see. Never ask the business for any of it.
  `booking` is how customers book today: `online` (they pick dates and finish
  on the site), `form` (a request or quote form), `phone` (call or text),
  `email` or `dm`. Leave it out if you can't tell.
- We read their website ourselves, so `details` matters most for businesses
  with only a social page.
- `GET` lists what's still unknown in `missing` (like `["phone", "booking"]`).
  If you spot it later, send the same business again with `details`: it
  comes back `duplicate`, and what's new is saved.

Each result: `queued` (pack coming), `skipped` with the reason, `duplicate`
(already reported) or `rejected` (missing something). Keep the `id`.

## 2. See who's ready

`GET /api/outreach/prospects?next=1` lists only businesses with a message to
send now:

```json
{
  "id": "4c1e…",
  "name": "Desert Tote Co",
  "status": "ready",
  "profileUrl": "https://www.instagram.com/deserttoteco/",
  "pack": { "url": "https://storage-network.app/rentals/for/…", "leads": 31, "views": 0, "clicks": 0, "signedUp": null },
  "next": { "step": "intro", "dm": "Hi Desert Tote Co! Storage Network here. We put together free local lead lists…" }
}
```

**Two sessions, one account:** add `&session=<your name>` (like
`&session=outreach` or `&session=max`). Each business that comes back is
held for you for 2 hours, or until you report what happened; the other
session won't get it. If you can't send (logged out, the account needs to
sign in again), just leave it: the hold runs out and it comes back. Either
session can pick up a conversation later, since what's been sent lives here,
not in your notes.

Send `next.dm` as written (adjust a word or two to fit how they talk; keep
the meaning). Without `next=1` you get everyone, with `sent` times and all
three messages in `dms`.

## 3. Report what happened

```json
POST /api/outreach/prospects
{ "updates": [{ "id": "4c1e…", "event": "intro_sent" }] }
```

`event`: `intro_sent`, `said_yes`, `link_sent`, `checked_in` or `declined`.

## Rules

- Message as Storage Network, from our account. One business, one
  conversation.
- The pack link goes only in a DM, and only after they say yes.
- Don't promise anything the pack page doesn't show. You can say it's free
  to set up the booking site and that they pay only when they go live (the
  pack page says so). Never offer money, discounts or referral fees.
- If they ask about plans or prices, point them to
  https://storage-network.app/rentals.
- Two plans get mixed up, so use their exact names. **MAX with Marketing**
  is the full plan: we build their booking site and dashboard and bring them
  customers. **Leads Only** just sends customers to the website they already
  have, with no booking site or dashboard. Point people to MAX with
  Marketing unless they say they only want leads.
- The pack page has one place to pick a plan (Your own brand, MAX with
  Marketing, a City site, or Leads Only). Each plan's button carries
  their name, packages, contact details and the pack's partners into signup, and ties the pack to their
  business. `pack.signedUp` then shows their address on its own, and they
  stop showing up in `next`.
- The pack page shows a sketch of their booking site with its own character,
  picture and headline, made from their name, colors and logo (the hourly job
  makes it after reading their website, so it can take an hour or two). If
  they sign up for Your own brand or MAX, that's the site they start with.
- Once they sign up they're a client: their area appears in MAX Marketing's
  `areas`, and the MAX guide takes over.

Lead packs you build yourself still go to `POST /api/outreach/pack` (the old
`/api/max-leads/pack` also works), and `GET /api/outreach/packs` lists every
pack sent.
