# Customer psychology for marketing emails

Read this before writing any marketing email. The email standards (format,
sending, approval) are in `CLAUDE.md` under "Marketing emails".

Lines marked **(seen)** come from our own data or reviews as of December
2026. Everything else is a working assumption: test it, and update this file
when results prove it right or wrong.

Prices here are for orientation only. In code, always read them from the
constant named beside them, so an email can't go out with an old price.

## Voice (all segments)

Emails come from the founder, first person, signed with their first name (read from
`MARKETING_SENDER_NAME`, never written in the repo).

- One builder talking to another. Say what it is, what it costs, what to do.
- Short sentences. "I" and "you". Contractions are fine.
- Be specific: tote sizes, lumber, minutes, dollars. Skip adjectives.
- One idea per email. If a paragraph doesn't help the click, cut it.
- Give an honest way out: "If you don't need one, ignore this."
- Never invent a personal story, customer, number, deadline or scarcity.
  First person makes a made-up detail worse, not better.

Avoid: "unlock", "elevate", "game-changer", "supercharge", "don't miss out",
stacked exclamation points, fake "Re:" subjects, guilt.

---

## 1. DIY Customers

People who bought tote rack build plans, usually for their own garage.

**Core motivations**
- A garage that finally works, and the pride of having built it.
- Spending on lumber instead of paying for an install.
- Certainty: the right cuts, one trip to the store, no wasted boards.
- A next project while the tools are still out.

**What we know**
- Most open their plans, and many come back to the 3D guide. (seen)
- First-time builders finish and are proud of it. (seen)
- Almost none own the Mini plans yet: 3 of 63 tote plan buyers. (seen)

**Objections, and the honest answer**

| They think | We say |
|---|---|
| "I already have plans." | Those are for 27-gallon totes. These fit small 6.5 qt ones, with a different frame. |
| "I haven't built the first one." | No rush. Pay once, keep it for life. |
| "Can I actually build it?" | Step-by-step 3D guide, cut list, shopping list. |
| "Is it another subscription?" | One payment. Every size you design after is free. |

**Proof points we can use**
- A published 5-star review from a first-time builder: "They were easy to
  follow, and the 3-D portion really made it clear what I needed to do."
  Credit it to "Verified buyer", and label it as being about the full-size
  tote rack plans. Leave the quote out of the email to its own author.
- Their own history: name the design they already bought.
- Three of our four reviews earned free jig plans. Quoting one of those
  requires saying so next to the quote.

**Cross-sell bridges, in order**

| Offer | Price source | Why it follows |
|---|---|---|
| 1. Mini Tote Rack Plans, $9 for owners | `TOTE_PLAN_MINI.ownerPrice` | Same way of building, for the small stuff: hardware, crafts, kids' toys. |
| 2. Shed or coop design, $25 (sale) | `DESIGN_UNLOCK_CENTS` | The garage is sorted; the yard is next. Designing is free. |
| 3. Start a tote rental business, from $89/mo | `TOTE_BUSINESS_PLANS` | They think in totes already. Only for people showing real interest. |

Don't sell the Ladder Building Jig plans to someone who can still get them
free by leaving a review.

**Tone:** a friend in the garage. Practical, a bit proud of them, no pressure.
**CTA style:** the project. "Design my mini rack", not "Buy now".

---

## 2. Installers

Pros who build and install tote racks for clients.

**Core motivations**
- A full calendar without spending evenings on quotes and messages.
- More from each customer they already won.
- Looking established next to bigger outfits.
- Steadier income between installs.

**What we know**
- About half signed in during the last 30 days. (seen)
- Few have a paid job through the platform: 7 of 42. For the rest, a first
  job matters more than an add-on. (seen)
- The tote rentals email went to 32 installers; none has a rental business
  today. It led with features and dashboard screenshots. Lead with the
  customer and the money instead. (seen)

**Objections, and the honest answer**

| They think | We say |
|---|---|
| "I don't have time for another business." | Bookings, payments and scheduling are handled. You drop off and pick up. |
| "Another monthly bill." | Setup and preview are free. You pay when you go live. Cancel anytime. |
| "My customers don't ask for that." | They're organizing or moving. That's when people need totes. |
| "I'm not getting jobs yet." | Fair. Help with the first job; don't pitch an add-on. |

**Proof points we can use**
- Their own numbers: finished jobs, past customers, service area.
- Installer rate of $59/mo against the regular $89 or $119.
- Never an income claim or typical earnings. We don't have the data.

**Cross-sell bridges, in order**

| Offer | Price source | Why it follows |
|---|---|---|
| 1. Tote rentals, $59/mo | `INSTALLER_TOTE_PRICE_CENTS` | Same customers, same truck, income between installs. |
| 2. Shed and coop designer, $79/mo (first 3 months half off) | `DESIGNER_ADDON` | A bigger ticket using skills they have. |

Don't upsell Pro while `PRO_FREE_PROMO` is on; it's free.

**Tone:** respectful, direct, money and time first. They know the trade
better than we do, so never explain building to them.
**CTA style:** a look, not a commitment. "Preview my rental site".

---

## 3. Tote Rental Businesses

Operators renting moving and storage totes.

**Core motivations**
- Booked totes. Idle totes earn nothing.
- Being found by local movers and realtors.
- Less back-and-forth by text.
- Looking like a real company from day one.

**What we know**
- It's a small group: 8 businesses, 5 of them live. Write as if to one
  person, because it nearly is. (seen)
- Most have no bookings through the platform yet. Never imply that they
  should, and never quote an average. (seen)
- Some signed up and stopped before going live. The first job is finishing
  setup, not a bigger plan. (seen)

**Objections, and the honest answer**

| They think | We say |
|---|---|
| "I'm not ready to go live." | Name the one step left. Offer to finish it together. |
| "I need bookings before I pay more." | That's what MAX is for: finding people nearby who may need totes. No promised number. |
| "$249 is a lot." | It includes the plan they already pay for, and the first month is half off. |
| "Will it annoy people under my name?" | Say plainly what is sent, and when they approve it. |

**Proof points we can use**
- Their own numbers: leads found nearby, page visits, bookings, days live.
- Named results only from a published success story, with that owner's OK.

**Cross-sell bridges, in order**

| Offer | Price source | Why it follows |
|---|---|---|
| 1. Finish setup and go live | none | Nothing else pays off until the site is live. |
| 2. MAX with Marketing, $249/mo (first month half off) | `MAX_MARKETING_MONTHLY_CENTS`, `maxFirstMonthEligible()` | The site works; now fill it. Only for live businesses without MAX. |

**Tone:** a partner who knows their business. Calm, numbers first.
**CTA style:** the next step. "Finish my site", "See leads near me".
