# Storage Network: tote rental businesses — outreach brief

For whoever runs outreach (human or bot). Part 1 is what to say. Part 2 is what exists, so claims stay true. Part 3 is the rules.

---

## Part 1 — Marketing

### The one-line pitch
**A tote rental business in a box.** A prospect brings moving totes and a vehicle. Storage Network gives them the booking site, payments, scheduling, customer emails, printed marketing, and a network that sends them customers. Live the same day, from $89/month, no contract.

### Who we're recruiting
People who could rent out reusable moving totes in their city:
- Existing tote and crate rental companies running on spreadsheets, texts and Venmo
- Moving helpers, junk haulers, small movers and handymen with a truck or van
- Side-hustlers and stay-at-home parents looking for a local, low-capital business
- College-town operators (dorm move-in and move-out) and people near military bases (PCS moves). Both have high turnover and repeat demand.
- Rack installers already on Storage Network. They're in homes on move day and can add totes as a second income stream.

### The core message: a network that feeds itself
Storage Network isn't a single tool; it's four groups serving the same moves. Each group sends customers to the others:

| Who | What they do on the platform | What they hand to the next |
|---|---|---|
| **Homeowners** | Move, then organize with 27-gallon tote racks | Need moving totes before the move, and racks after it |
| **Rack installers/builders** | Build and install tote racks in garages, basements and closets | Meet people who are moving in |
| **Realtors** | Send closing gifts (moving totes, racks) to their buyers | Bring buyers at the exact moment they move |
| **Tote rental businesses** | Deliver and pick up moving totes | Customers who'll want a rack when the totes go back |

Say it simply: *"Every move touches all four. Whoever meets the customer first, the rest of the network gets the next job. That keeps going after the move."*

### Key selling points (in priority order)
1. **Customers come to you.** Every city a business serves gets an automatic "Moving totes in {City}" page that lists it. Realtor closing gifts in its area are routed to it, and it's paid for delivering them: $20 + $2 per tote, so a 30-tote gift pays $80.
2. **Nothing to build.** Booking site live at signup (`yourcity.storage-network.app` or `yourname.storage-network.app`).
3. **Paid up front, straight to you.** Customers pay by card when they book; money goes to the business's own Stripe account. Storage Network takes **no cut** of bookings (only Stripe's card fee).
4. **Back office runs itself.** Bookings, drop-offs and pickups on one dashboard; confirmation emails sent automatically in the business's name.
5. **Marketing printed on day one.** Flyer with a booking QR code, tote labels and a QR code for the truck, generated from the business's name/city and ready to print.
6. **Optional tote manager ($25/mo):** every tote gets a unique QR label. The business tracks where each tote is, and scans totes out on each order (12/30…). Their customers can photo what's inside and search their whole move ("where's the coffee maker?").

### Plans (month to month, no setup fee, cancel any time)
| | **Storage Network city site** — $119/mo | **Your own brand** — $89/mo |
|---|---|---|
| Booking site | `dallas.storage-network.app` | `yourname.storage-network.app` |
| Name customers see | "Storage Network Dallas" | Their business name |
| Logo/colors | Storage Network's | Their own + link to their website |
| Bookings, payments, dashboard, kit, referrals | ✓ | ✓ |

Add-on: Tote manager, $25/mo, either plan.

**Positioning the city plan:** a borrowed established brand. Pick it if you're starting from zero and want instant credibility. **Own brand:** for existing businesses that want to keep their name.

### Sample economics to quote (starter prices, which businesses can change)
- Studio (15 totes): $79/week, $99/2 weeks
- Home (30 totes): $129/week, $159/2 weeks
- Large home (50 totes): $189/week, $229/2 weeks

*Example:* two "Home" bookings a month cover the $89 plan.

### Links to use (the calls to action)
- Sales page: **https://storage-network.app/rentals**
- Sign up: **https://storage-network.app/rentals/join** (`?city=Omaha` pre-fills the city; `?plan=network` or `?plan=own_brand` pre-selects a plan)
- City recruiting page (great for local outreach): **https://storage-network.app/tote-rentals/{city}-{st}**, e.g. `/tote-rentals/omaha-ne`. If nobody serves the city yet it reads "Omaha needs a tote rental business" with a signup button.

### Message templates (short; adapt per channel)

**Cold DM / email to an existing tote rental company**
> Saw you rent moving totes in {City}. We built a full booking system for exactly this: online booking + card payments straight to you, drop-off/pickup scheduling, automatic customer emails, printable flyers and tote labels, and we route realtor closing-gift jobs in your area to you (paid per delivery). $89/mo, keep your own brand, no contract. Takes an afternoon to set up: storage-network.app/rentals

**Side-hustle / truck owner**
> Got a truck and a garage? Rent moving totes in {City}. We give you the booking site, payments, scheduling and marketing; you deliver and pick up. Starter packages run $79–$229 a booking. storage-network.app/tote-rentals/{city}-{st}

**Existing Storage Network installer**
> You're already in homes on move day. Add tote rentals: same account area, booking site ready today, and realtor gift deliveries in your service area come to you. storage-network.app/rentals

**College town / military**
> Move-in, move-out, PCS: {City} moves every semester. Rent totes to them with a booking site that's ready today. storage-network.app/rentals/join?city={City}

---

## Part 2 — What exists (technical, so claims stay accurate)

### Live in production
- **/rentals**: sales page (packing-slip hero, network loop, back office, branding-kit preview, plans, tote manager, FAQ).
- **/rentals/join**: signup. A business can build its site and preview it before paying.
- **Business storefronts**: `{slug}.storage-network.app` (also `/t/{slug}`). These show packages, a date picker, booking and card payment.
- **/tote-rentals/{city-st}**: city pages generated automatically from every live business's service ZIPs.
  - Served cities list each business (logo, "from $X", Book button) and cross-sell to local rack installers (`/installers/{city-st}`) and the rack designer (`/plans`).
  - Unserved cities show a recruiting page, kept out of Google until someone serves them.
  - Served city pages are in the sitemap.
- **Rental dashboard** (`/rentals/dashboard`): bookings with status flow (requested → confirmed → delivered → returned), packages and pricing tiers, service area (home ZIP + radius, auto-filled from an installer's area), Stripe Connect payments, subscription billing, realtor-gift opt-in and jobs, booking QR, and "Your city pages" (in review as PR #321).
- **Branding kit** (`/rentals/kit`): printable flyer (booking QR), tote labels, truck QR.
- **Tote manager add-on** (Totes tab): platform-unique tote codes (e.g. `W1YS-E5A`), add/edit/retire/swap, QR labels, and required scan-out per order with an n/N counter.
- **Customer tote pages** (`/q/{code}`): with the add-on, customers record contents (AI photo scan aware of room names), keep them private to themselves, search by room/category/item, and sign back in by email to see past moves after the totes are returned.

### Under the hood
- Next.js on Cloudflare Workers. Supabase (Postgres) with migrations 171–174 for rentals, with RLS on.
- Bookings are paid through **Stripe Connect direct charges** to the business's own account, with no platform fee. The plans are Stripe subscriptions.
- Realtor gift routing sends a gift to an opted-in rental business whose service area covers the buyer's ZIP. Delivery pays $20 + $2/tote.

### Not built yet (don't promise as automatic)
- Automatic referrals from installers or movers to rental businesses. Today the cross-promotion is the city pages' links to installers and the rack designer, plus realtor gift routing. Say "the network promotes you", not "installers will send you X jobs".
- Custom domains (`www.theirbusiness.com`). Own-brand businesses get a subdomain plus a link to their existing website.
- None of the payment flows has been run end to end with real money yet: Stripe Connect payouts, subscriptions or the AI scan. Pilot the first businesses closely.

---

## Part 3 — Outreach rules
- **Never mention** that homeowners pay $5 per move for the inventory feature. That's not a business-facing price.
- Don't say Storage Network takes a percentage of bookings; it doesn't.
- Don't promise booking volumes or income. Use "can", "starter prices", and "for example".
- Without the $25 tote manager, there are no per-tote QR codes or customer inventory, just simple branded labels.
- Keep messages short; lead with one benefit and one link. The page does the selling.
- Brand: Storage Network, navy #0E1A2B + yellow #FFC42E. Product name in copy: "Storage Network".
