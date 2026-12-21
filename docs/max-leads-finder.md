# MAX Marketing finder: setup

Our outside finder (Grokbot) reads public social posts and sends what it finds
to Storage Network. Each find goes to the tote rental business that delivers
there, lands in that business's Sales under **MAX leads**, and comes with
outreach drafted for the owner to send.

Two addresses, one key. Send the key either way:

```
Authorization: Bearer <MAX_LEADS_INGEST_SECRET>
X-API-Key: <MAX_LEADS_INGEST_SECRET>
```

## 1. Where to look

`GET https://storage-network.app/api/max-leads/areas`

Fetch this at the start of every run. It changes as businesses join, grow, or
turn MAX Marketing off.

```json
{
  "success": true,
  "updatedAt": "2026-12-21T14:00:00.000Z",
  "lookbackDays": 7,
  "markets": [
    { "city": "Omaha", "state": "NE", "zips": ["68102", "68105", "68106"] }
  ]
}
```

Only look in these cities. Anything outside them is thrown away.

## 2. Send what you find

`POST https://storage-network.app/api/max-leads/ingest`

Send up to 100 posts per call. Add `?dry=1` to test: we check everything and
tell you what would happen, but save nothing.

```json
{
  "posts": [
    {
      "kind": "listing_agent",
      "source": "instagram",
      "url": "https://www.instagram.com/p/...",
      "postedAt": "2026-12-20T15:00:00Z",
      "agentName": "Jamie Rivera",
      "brokerage": "Prairie Realty",
      "profileUrl": "https://www.instagram.com/jamierivera.realtor",
      "email": null,
      "phone": "402-555-0100",
      "address": "4821 Leavenworth St",
      "city": "Omaha", "state": "NE", "zip": "68106"
    },
    {
      "kind": "moving_post",
      "source": "facebook",
      "url": "https://www.facebook.com/groups/.../posts/...",
      "postedAt": "2026-12-20T09:00:00Z",
      "title": "Omaha Moms group",
      "body": "We're moving next month, where can I get boxes?",
      "author": "Sarah K.",
      "city": "Omaha", "state": "NE", "zip": null
    }
  ]
}
```

| Field | Needed | Notes |
|---|---|---|
| `kind` | Yes | `listing_agent` or `moving_post` |
| `url` | Yes | The post itself. One lead per post. |
| `postedAt` | Yes | ISO time. Older than 7 days is dropped. |
| `source` | Yes | `instagram`, `facebook`, `tiktok`, `reddit`, `web` |
| `zip`, or `city` and `state` | Yes, one of them | A ZIP wins, and it must be one we cover. |
| `agentName` | Listing agents | Without it, the find is rejected. |
| `brokerage`, `profileUrl`, `email`, `phone`, `address` | If shown publicly | `null` when not shown. Never guess. |
| `title`, `body`, `author` | Moving posts | `body` is what we score: someone asking, not selling. |

## What comes back

Every post gets a result, so you can see why something wasn't added:

```json
{
  "success": true,
  "received": 2,
  "summary": { "added": 1, "outside_area": 1 },
  "results": [
    { "url": "https://instagram.com/p/...", "kind": "listing_agent", "result": "added" },
    { "url": "https://facebook.com/groups/.../posts/...", "kind": "moving_post", "result": "outside_area" }
  ]
}
```

| Result | Meaning |
|---|---|
| `added` | In the business's Sales now. |
| `would_add` | Dry run: it would have been added. |
| `duplicate` | We already have this post. Fine to ignore. |
| `outside_area` | No business delivers to that ZIP or city. |
| `not_a_lead` | Older than 7 days, an ad or offer, or not asking for moving help (`reason` says which). |
| `agent_cooldown` | This agent was already sent to that business in the last 30 days. |
| `opted_out` | The agent asked not to be emailed. |
| `over_cap` | That business got 30 of this kind today. Send it again tomorrow if it's still fresh. |
| `bad_input` | Missing `kind`, `url`, `postedAt` or `agentName` (`reason` says which). |

A `401` means the key is wrong. A `500` means try that batch again later;
resending is safe because duplicates are ignored.

## Ground rules

- Read only: no likes, comments, follows or messages. The owner does the outreach.
- Public information only, `null` when it isn't shown, never guessed.
- Last 7 days only.
- Each post once (we also dedupe by URL).
- One or two runs a day is plenty.
