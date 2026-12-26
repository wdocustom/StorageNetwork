import { DM_ASK, greetingName, noLinks } from "@/lib/max-leads";

// ═══════════════════════════════════════════════════════════════════════════
// MAX Marketing audiences: who might book moving totes soon, including people
// who don't know they need them yet, and the people who send them.
//
// Our finder (Grokbot) reads this catalog from GET /api/max-leads/areas and
// sends what it finds as kind "audience" with one of these keys. Each lead
// gets a draft in the owner's voice; the owner posts it themselves. We never
// post, comment or DM for anyone, and never email realtors for MAX clients.
//
// Approaches:
//   reply    answer their own post or question (they asked in public)
//   comment  a friendly comment on a public post (a listing, a move-in vlog)
//   dm       a direct message, only to businesses and people who invited it
//            (asked for recommendations, said "DM me")
//   partner  an organization that could send customers: the owner reaches
//            out through its public contact, once
// ═══════════════════════════════════════════════════════════════════════════

export type Approach = "reply" | "comment" | "dm" | "partner";
export type AudienceGroup = "moving" | "hidden" | "partner";

export interface Audience {
  key: string;
  group: AudienceGroup;
  label: string;
  /** Who they are, for the owner */
  who: string;
  /** Phrases and signals the finder looks for */
  lookFor: string[];
  /** Where to look */
  where: string[];
  /** Months it peaks (1-12); empty = all year */
  peakMonths: number[];
  approach: Approach;
  /** Handle with care: grief, damage, divorce. Reply only when they ask for help. */
  sensitive?: boolean;
  /** Why totes help them, in one line, in the business's own voice ("we drop off…"): the owner's own outreach */
  angle: string;
  /** The same idea in a neutral voice: Storage Network's comments for the business */
  hook: string;
  /** Partners: Storage Network's note after naming the business, about them ("They'd love to…") */
  pitch?: string;
}

export const APPROACH_LABEL: Record<Approach, string> = {
  reply: "Reply to their post",
  comment: "Comment on their post",
  dm: "Send a direct message",
  partner: "Reach out as a partner",
};

export const GROUP_LABEL: Record<AudienceGroup, string> = {
  moving: "Moving soon",
  hidden: "Need it and don't know yet",
  partner: "Could send you customers",
};

export const AUDIENCES: Audience[] = [
  // ── Moving soon ──────────────────────────────────────────────────────────
  {
    key: "box_seekers",
    group: "moving",
    label: "Looking for boxes",
    who: "People asking where to get moving boxes, or for free ones.",
    lookFor: ["need moving boxes", "free boxes", "ISO boxes", "where to get boxes", "anyone have boxes", "packing supplies"],
    where: ["Town and county Facebook groups", "Facebook Marketplace ISO posts", "Craigslist wanted", "City subreddits", "r/moving"],
    peakMonths: [5, 6, 7, 8, 9],
    approach: "reply",
    angle: "Instead of hunting for boxes, we drop off sturdy moving totes before the move and pick them up after. Nothing to tape or break down.",
    hook: "Instead of hunting for boxes, you can rent sturdy moving totes.",
  },
  {
    key: "moving_sales",
    group: "moving",
    label: "Moving sales",
    who: "People holding a moving or relocation sale: they're packing up the rest soon.",
    lookFor: ["moving sale", "relocation sale", "everything must go", "moving out of state sale", "downsizing sale"],
    where: ["Facebook Marketplace", "Craigslist garage sales", "Yard sale Facebook groups", "EstateSales.net listings"],
    peakMonths: [4, 5, 6, 7, 8, 9, 10],
    approach: "comment",
    angle: "Whatever doesn't sell has to get packed, and we can help with that part: moving totes dropped off and picked up.",
    hook: "Whatever doesn't sell still has to get packed, and moving totes make that part easier.",
  },
  {
    key: "under_contract",
    group: "moving",
    label: "Under contract or just closed",
    who: "Buyers and sellers celebrating an accepted offer, closing day or new keys.",
    lookFor: ["under contract", "offer accepted", "closing day", "we got the keys", "first home", "SOLD sign", "#closingday", "#undercontract"],
    where: ["Instagram and TikTok location tags", "Hashtags like #closingday and #newhomeowner", "r/FirstTimeHomeBuyer (local)", "Town Facebook groups"],
    peakMonths: [3, 4, 5, 6, 7, 8],
    approach: "comment",
    angle: "Congrats! When packing day comes, we rent moving totes that stack and don't collapse, dropped off and picked up.",
    hook: "Congrats! When packing day comes, moving totes stack and don't collapse like boxes.",
  },
  {
    key: "lease_ending",
    group: "moving",
    label: "Leases ending",
    who: "Renters apartment hunting, subletting or with a lease that's about to end.",
    lookFor: ["lease is up", "lease ends", "apartment hunting", "looking for a 2 bedroom", "sublet", "roommate wanted", "moving out end of the month"],
    where: ["City subreddits", "Apartment and housing Facebook groups", "Roommate groups", "Craigslist housing wanted"],
    peakMonths: [4, 5, 6, 7, 8],
    approach: "reply",
    angle: "When the move date is set, we rent moving totes: dropped off at the old place, picked up at the new one.",
    hook: "Once the move date is set, renting moving totes saves the box hunt.",
  },
  {
    key: "college_moves",
    group: "moving",
    label: "College move-in and move-out",
    who: "Students moving in or out of dorms and off-campus housing, or heading abroad for a semester.",
    lookFor: ["move out day", "move-in day", "summer storage", "dorm", "subletting for summer", "study abroad storage", "off campus housing"],
    where: ["University subreddits", "Class-of Facebook groups", "Off-campus housing groups", "Student housing Instagram comments"],
    peakMonths: [4, 5, 8, 12],
    approach: "reply",
    angle: "Totes beat trash bags and broken boxes for dorm moves. We drop them off and pick them up, so there's nothing to haul home after.",
    hook: "Totes beat trash bags and broken boxes for dorm moves, and renting means nothing to haul home after.",
  },
  {
    key: "college_parents",
    group: "moving",
    label: "Parents of college students",
    who: "Parents planning a student's move-in or move-out, often in class-of parent groups.",
    lookFor: ["what to bring to the dorm", "move-in day tips", "move out help", "parents of class of", "dorm packing list"],
    where: ["Parent Facebook groups for local universities (Parents of [school] Class of [year])"],
    peakMonths: [4, 5, 7, 8],
    approach: "reply",
    angle: "We rent moving totes near campus: they stack in the car, survive the stairs, and we pick them up after, so they don't end up in the garage.",
    hook: "Renting moving totes near campus helps: they stack in the car, survive the stairs, and don't end up in your garage after.",
  },
  {
    key: "military_pcs",
    group: "moving",
    label: "Military families on PCS orders",
    who: "Service members and spouses moving on orders, including do-it-yourself moves.",
    lookFor: ["PCS", "got orders", "PPM move", "DITY move", "base housing", "moving to [base]", "PCS season"],
    where: ["Base spouse Facebook groups", "r/PCS and r/MilitarySpouse (local posts)", "Base community pages"],
    peakMonths: [5, 6, 7, 8],
    approach: "reply",
    angle: "For the boxes you pack yourself, we rent sturdy moving totes, dropped off and picked up on your schedule.",
    hook: "For the boxes you pack yourself, rented moving totes are sturdier and there's nothing to throw out after.",
  },
  {
    key: "travel_workers",
    group: "moving",
    label: "Travel nurses and contract workers",
    who: "People who move every few months for contracts: travel nurses, techs, contractors.",
    lookFor: ["travel nurse housing", "13 week contract", "travel assignment", "furnished rental for contract", "new assignment at [hospital]"],
    where: ["Travel nurse housing Facebook groups", "r/TravelNursing (local)", "Furnished Finder area groups"],
    peakMonths: [],
    approach: "reply",
    angle: "Between assignments, totes are easier than boxes: we drop them off and pick them up locally.",
    hook: "Between assignments, rented totes are easier than boxes.",
  },
  {
    key: "relocating_in",
    group: "moving",
    label: "Relocating to the area",
    who: "People about to move here asking about towns, schools or neighborhoods.",
    lookFor: ["moving to [town] next month", "relocating to", "which town should we move to", "new job in [city]", "moving here from"],
    where: ["Town and county Facebook groups", "City subreddits", "r/[state] relocation threads"],
    peakMonths: [],
    approach: "reply",
    angle: "Welcome in advance! If it helps on the local end, we rent moving totes and can have them waiting when you arrive.",
    hook: "Welcome in advance! On the local end, you can rent moving totes and have them waiting when you arrive.",
  },
  {
    key: "downsizing",
    group: "moving",
    label: "Downsizing and senior moves",
    who: "Older adults downsizing, and adult children moving a parent to a smaller home or senior living.",
    lookFor: ["downsizing", "moving mom to assisted living", "moving my parents", "senior living move", "smaller house"],
    where: ["Town Facebook groups", "Caregiver groups", "55+ community pages"],
    peakMonths: [],
    approach: "reply",
    sensitive: true,
    angle: "Totes are easier to lift and label than boxes, and we drop them off and pick them up, which helps when there's a lot to sort.",
    hook: "Totes are easier to lift and label than boxes, which helps when there's a lot to sort.",
  },
  {
    key: "moving_in_together",
    group: "moving",
    label: "Couples moving in together",
    who: "Couples and newlyweds combining two homes into one.",
    lookFor: ["moving in together", "combining households", "moving in with my boyfriend", "moving in with my girlfriend", "after the wedding we're moving"],
    where: ["Local wedding Facebook groups", "Town groups", "Instagram location tags"],
    peakMonths: [],
    approach: "comment",
    angle: "Two homes into one is a lot of packing. We rent moving totes, dropped off and picked up, so there are no boxes left over.",
    hook: "Two homes into one is a lot of packing. Rented moving totes mean no boxes left over.",
  },
  // ── Need it and don't know yet ───────────────────────────────────────────
  {
    key: "renovating",
    group: "hidden",
    label: "Renovating a room",
    who: "People emptying a kitchen, basement or bedroom for a remodel, new floors or paint.",
    lookFor: ["kitchen remodel", "floors refinished", "where do I put everything during renovation", "emptying the basement", "remodel starts next week", "painting the whole house"],
    where: ["Town Facebook groups", "Local home improvement groups", "r/HomeImprovement (local)", "Instagram reno accounts in the area"],
    peakMonths: [3, 4, 5, 6, 9, 10],
    approach: "reply",
    angle: "Totes are handy for clearing a room during a reno: everything stays packed and stacked, and we pick them up when the work is done.",
    hook: "Totes are handy for clearing a room during a reno: everything stays packed and stacked until the work is done.",
  },
  {
    key: "water_damage",
    group: "hidden",
    label: "Flood, leak or storm cleanup",
    who: "People dealing with a flooded basement, burst pipe or storm damage who need to get things off the floor.",
    lookFor: ["basement flooded", "pipe burst", "water damage", "storm damage", "mold remediation", "restoration company coming"],
    where: ["Town Facebook groups after storms", "Local news comment threads", "Neighborhood groups"],
    peakMonths: [],
    approach: "reply",
    sensitive: true,
    angle: "Sorry you're dealing with this. Plastic totes keep things dry and off the floor while the work gets done, and we can drop some off.",
    hook: "Sorry you're dealing with this. Plastic totes keep things dry and off the floor while the work gets done.",
  },
  {
    key: "declutter_to_sell",
    group: "hidden",
    label: "Decluttering before selling",
    who: "Homeowners clearing out and staging before listing their home.",
    lookFor: ["getting the house ready to sell", "decluttering before listing", "staging tips", "listing next month", "need to clear out before photos"],
    where: ["Town Facebook groups", "r/declutter and r/RealEstate (local)", "Instagram home staging posts in the area"],
    peakMonths: [2, 3, 4, 5],
    approach: "reply",
    angle: "Packing the extra stuff into totes before listing photos makes rooms look bigger, and it's already packed for the move.",
    hook: "Packing the extra stuff into totes before listing photos makes rooms look bigger, and it's already packed for the move.",
  },
  {
    key: "storage_unit_shoppers",
    group: "hidden",
    label: "Shopping for short-term storage",
    who: "People pricing storage units for a few weeks between homes or during a project.",
    lookFor: ["storage unit prices", "need storage for a month", "short term storage", "between leases storage", "where to store my stuff"],
    where: ["City subreddits", "Town Facebook groups"],
    peakMonths: [],
    approach: "reply",
    angle: "If it's only a few weeks between places, renting moving totes can be simpler than a unit: everything stays packed and ready to move.",
    hook: "If it's only a few weeks between places, renting moving totes can be simpler than a unit: everything stays packed and ready to move.",
  },
  {
    key: "estate_clearing",
    group: "hidden",
    label: "Clearing out a family home",
    who: "Families sorting a loved one's home, often while grieving.",
    lookFor: ["cleaning out my dad's house", "settling my mom's estate", "clearing out grandma's house", "executor", "estate cleanout help"],
    where: ["Town Facebook groups", "Caregiver and grief support groups (only if they ask for help)"],
    peakMonths: [],
    approach: "reply",
    sensitive: true,
    angle: "So sorry for your loss. If it helps, totes make sorting easier: keep, donate and family piles that stack, and we pick them up after.",
    hook: "So sorry for your loss. If it helps, totes make sorting easier: keep, donate and family piles that stack.",
  },
  {
    key: "seasonal_homes",
    group: "hidden",
    label: "Seasonal homes and snowbirds",
    who: "Snowbirds heading south for winter, and families opening or closing a summer or shore house.",
    lookFor: ["heading to Florida for the winter", "snowbird", "opening the shore house", "closing up the summer house", "summer rental packing"],
    where: ["Town and shore Facebook groups", "55+ community groups", "Vacation-home owner groups"],
    peakMonths: [4, 5, 9, 10, 11],
    approach: "reply",
    angle: "For the seasonal back-and-forth, totes beat boxes: we drop them off for packing and pick them up after.",
    hook: "For the seasonal back-and-forth, rented totes beat boxes.",
  },
  {
    key: "office_moves",
    group: "hidden",
    label: "Offices, practices and nonprofits moving",
    who: "Small businesses, medical and dental practices, churches and nonprofits announcing a new location.",
    lookFor: ["we're moving to a new location", "new office opening", "relocating our practice", "new building", "grand opening at our new location"],
    where: ["Business Facebook and Instagram pages in the area", "LinkedIn posts", "Chamber of commerce news", "Local news"],
    peakMonths: [],
    approach: "dm",
    angle: "Office moves go faster with totes: they stack on carts, lock shut, and we pick them up after, so there are no boxes to recycle.",
    hook: "Office moves go faster with totes: they stack on carts and lock shut, with no boxes to recycle after.",
  },
  {
    key: "classroom_moves",
    group: "hidden",
    label: "Teachers packing up classrooms",
    who: "Teachers switching rooms or schools, and schools moving buildings.",
    lookFor: ["packing up my classroom", "changing classrooms", "moving rooms next year", "new school building", "classroom move"],
    where: ["Teacher Facebook groups for the district", "Local teacher Instagram accounts", "School district news"],
    peakMonths: [5, 6, 8],
    approach: "reply",
    angle: "For a classroom move, totes hold up better than boxes. We drop them off and pick them up after.",
    hook: "For a classroom move, totes hold up much better than boxes.",
  },
  // ── Could send you customers ─────────────────────────────────────────────
  {
    key: "realtors",
    group: "partner",
    label: "Realtors with new listings",
    who: "Agents posting new listings and closings. Their clients are about to pack.",
    lookFor: ["just listed", "just sold", "under contract", "new listing", "open house"],
    where: ["Agent Instagram and Facebook pages", "Brokerage pages", "Local real estate groups"],
    peakMonths: [],
    approach: "comment",
    angle: "Congrats on the listing! When your clients start packing, we rent moving totes, dropped off and picked up.",
    hook: "Congrats on the listing! When your clients start packing, there's a local moving tote rental that drops off and picks up.",
    pitch: "When your clients start packing, they rent moving totes, dropped off and picked up.",
  },
  {
    key: "property_managers",
    group: "partner",
    label: "Apartment communities and property managers",
    who: "Leasing offices and property managers, especially new buildings leasing up.",
    lookFor: ["now leasing", "move-in specials", "grand opening apartments", "new apartment community", "property management company"],
    where: ["Apartment community Instagram and Facebook pages", "Google listings", "Apartments.com new listings"],
    peakMonths: [],
    approach: "partner",
    angle: "We rent moving totes locally and would love to be a move-in resource for your residents, or a perk for new leases.",
    hook: "A local moving tote rental could be a handy move-in resource for your residents, or a perk for new leases.",
    pitch: "They'd love to be a move-in resource for your residents, or a perk for new leases.",
  },
  {
    key: "student_housing",
    group: "partner",
    label: "Student housing staff and ambassadors",
    who: "Student apartment complexes, their student ambassadors and RAs, off-campus housing offices, and fraternity and sorority house managers.",
    lookFor: ["student ambassador", "community assistant", "off-campus housing office", "student living", "now leasing for fall", "house manager"],
    where: ["Student apartment Instagram pages", "University housing office pages", "Greek life chapter pages"],
    peakMonths: [3, 4, 7, 8],
    approach: "partner",
    angle: "We rent moving totes near campus and could make move-out and move-in easier for your residents. Happy to set up a code or a table at move-in.",
    hook: "A local moving tote rental near campus could make move-out and move-in easier for your residents, with a code or a table at move-in.",
    pitch: "They could make move-out and move-in easier for your residents, with a code or a table at move-in.",
  },
  {
    key: "moving_crews",
    group: "partner",
    label: "Moving crews and labor-only movers",
    who: "Local movers, labor-only crews and junk haulers whose customers pack themselves.",
    lookFor: ["moving company", "labor only movers", "we load and unload", "two men and a truck style", "junk removal"],
    where: ["Mover Facebook and Instagram pages", "Google listings", "Local business groups"],
    peakMonths: [],
    approach: "partner",
    angle: "Your customers pack faster with totes than boxes, and they stack better on the truck. Want to send people our way, and we'll send movers yours?",
    hook: "Customers pack faster with totes than boxes, and totes stack better on the truck. There's a local tote rental that would love to send work your way too.",
    pitch: "Your customers pack faster with totes than boxes, and totes stack better on the truck. They'd love to send movers your way too.",
  },
  {
    key: "organizers_stagers",
    group: "partner",
    label: "Professional organizers and home stagers",
    who: "Organizers, declutter coaches and stagers who clear homes before sales and moves.",
    lookFor: ["professional organizer", "home organizing", "home staging", "declutter coach", "move manager"],
    where: ["Instagram accounts in the area", "Local business groups", "Google listings"],
    peakMonths: [],
    approach: "partner",
    angle: "Your clients often need somewhere to put things while you work. We rent totes that drop off and pick up. Could we be a resource for you?",
    hook: "Your clients often need somewhere to put things while you work, and a local tote rental can drop off and pick up.",
    pitch: "Your clients often need somewhere to put things while you work. They drop off totes and pick them up after.",
  },
  {
    key: "senior_move_managers",
    group: "partner",
    label: "Senior move managers and senior living",
    who: "Senior move managers, assisted living and 55+ communities with residents moving in.",
    lookFor: ["senior move manager", "assisted living", "55+ community", "senior living move-in", "downsizing services"],
    where: ["Community pages", "Google listings", "Local caregiver directories"],
    peakMonths: [],
    approach: "partner",
    angle: "Totes are easier to lift and label than boxes for residents moving in. We drop them off and pick them up, and would love to help your families.",
    hook: "Totes are easier to lift and label than boxes for residents moving in, and a local rental drops them off and picks them up.",
    pitch: "Totes are easier to lift and label than boxes for residents moving in. They drop them off and pick them up, and would love to help your families.",
  },
  {
    key: "restoration_remodelers",
    group: "partner",
    label: "Restoration companies and remodelers",
    who: "Water and fire restoration, kitchen and bath remodelers, flooring installers and painters.",
    lookFor: ["water damage restoration", "kitchen remodel company", "flooring installation", "interior painting", "pack-out services"],
    where: ["Contractor Facebook and Instagram pages", "Google listings", "Home show vendor lists"],
    peakMonths: [],
    approach: "partner",
    angle: "When your customers need a room emptied, we can drop off totes so their things are packed and out of the way. Happy to be your go-to.",
    hook: "When your customers need a room emptied, a local tote rental can drop off totes so their things are packed and out of the way.",
    pitch: "When your customers need a room emptied, they can drop off totes so everything is packed and out of the way.",
  },
  {
    key: "military_support",
    group: "partner",
    label: "Base relocation offices and spouse clubs",
    who: "Military relocation assistance offices, spouse clubs and family readiness groups.",
    lookFor: ["relocation assistance program", "spouses club", "family readiness group", "PCS resources"],
    where: ["Base pages", "Spouse club Facebook pages"],
    peakMonths: [3, 4, 5, 6],
    approach: "partner",
    angle: "We rent moving totes near base and would love to be a PCS resource for families. Happy to offer something for members.",
    hook: "A local moving tote rental near base would love to be a PCS resource for families, with something special for members.",
    pitch: "They'd love to be a PCS resource for families near base, with something special for members.",
  },
  {
    key: "relocating_employers",
    group: "partner",
    label: "Employers hiring from out of town",
    who: "Hospitals, universities and big local employers with relocation coordinators or new-hire programs.",
    lookFor: ["relocation coordinator", "relocation assistance", "now hiring travel", "new hire housing", "residency program"],
    where: ["Employer career pages", "LinkedIn", "Hospital residency program pages"],
    peakMonths: [3, 4, 5, 6],
    approach: "partner",
    angle: "For new hires moving here, we rent moving totes, dropped off and picked up. Could we be on your relocation resource list?",
    hook: "For new hires moving here, a local moving tote rental drops off and picks up. It could be a nice addition to your relocation resources.",
    pitch: "For new hires moving here, they drop off moving totes and pick them up. It could be a nice addition to your relocation resources.",
  },
  {
    key: "home_pros",
    group: "partner",
    label: "Lenders, title companies and home inspectors",
    who: "Mortgage loan officers, title and escrow companies and inspectors who see every closing.",
    lookFor: ["loan officer", "title company", "home inspector", "closing gift"],
    where: ["Instagram and LinkedIn in the area", "Local real estate groups"],
    peakMonths: [],
    approach: "partner",
    angle: "Your clients are about to move. A tote rental makes a closing gift they'll actually use, and we can set that up for you.",
    hook: "Your clients are about to move, and a tote rental makes a closing gift they'll actually use.",
    pitch: "Your clients are about to move. A tote rental makes a closing gift they'll actually use, and they can set that up for you.",
  },
  {
    key: "local_voices",
    group: "partner",
    label: "Local community pages and creators",
    who: "Town news pages, local moms groups admins, and local creators people trust.",
    lookFor: ["local news page", "community page", "things to do in [town]", "local mom blogger", "town admin"],
    where: ["Instagram and Facebook pages in the area", "TikTok local creators"],
    peakMonths: [],
    approach: "partner",
    angle: "We're a local moving tote rental. Would you be open to a feature or a giveaway for your followers who are moving?",
    hook: "A local moving tote rental would love to do a feature or a giveaway for your followers who are moving.",
    pitch: "They'd love to do a feature or a giveaway for your followers who are moving.",
  },
];

export const AUDIENCE_BY_KEY = new Map(AUDIENCES.map((a) => [a.key, a]));
export const isAudienceKey = (k: unknown): k is string => typeof k === "string" && AUDIENCE_BY_KEY.has(k);

/** Is this audience in season? (All-year audiences always are.) */
export const inSeason = (a: Audience, month: number) => !a.peakMonths.length || a.peakMonths.includes(month);

// ── Drafts ───────────────────────────────────────────────────────────────

export interface DraftContext {
  businessName: string;
  city: string | null;
  /** How the comment names the business (operatorMention); its name when not given */
  mention?: string;
  /** Organization or person's name, when known */
  name?: string | null;
  /** The name is an organization's: greet it by its full name */
  org?: boolean;
}

/**
 * The owner's message for one lead. Help first, one short pitch, the link
 * on its own line so it's easy to drop where groups don't allow links.
 */
export function audienceDraft(a: Audience, ctx: DraftContext, approach: Approach = a.approach): string {
  const where = ctx.city ? ` in ${ctx.city}` : "";
  const who = greetingName(ctx.name, { org: ctx.org });
  const hi = who ? `Hi ${who}! ` : "Hi there! ";
  const op = ctx.mention ?? ctx.businessName;
  if (approach === "partner" || approach === "dm") {
    return noLinks(
      `${hi}I'm with Storage Network. We work with ${op}, a local moving tote rental${where}. ${a.pitch ?? a.hook}\n\nIf that would help, reply here${approach === "partner" ? ". We'll share your reply with them so they can set it up" : " and we'll set it up with them"}. No pressure at all.`
    );
  }
  if (a.sensitive) return noLinks(`${a.hook} ${op} rents moving totes${where}. Message us any time if it would help.`);
  return noLinks(`${a.hook} Storage Network here: we work with ${op}${where}. ${DM_ASK}`);
}

/**
 * The same lead in the owner's own voice, for when they reach out
 * themselves from their dashboard ("I'm with WDO Custom… we drop off…").
 * No links: it's a comment or a message.
 */
export function ownAudienceDraft(a: Audience, ctx: DraftContext, approach: Approach = a.approach): string {
  const where = ctx.city ? ` in ${ctx.city}` : "";
  const who = greetingName(ctx.name, { org: ctx.org });
  const hi = who ? `Hi ${who}! ` : "Hi there! ";
  if (approach === "partner" || approach === "dm") {
    return noLinks(`${hi}I'm with ${ctx.businessName}, a local moving tote rental${where}. ${a.angle}\n\nNo pressure at all. Happy to answer any questions.`);
  }
  if (a.sensitive) return noLinks(`${a.angle} (${ctx.businessName}${where})`);
  return noLinks(`${a.angle} We're ${ctx.businessName}${where}, happy to help if it's useful. Send us a message any time.`);
}

// ── Post ideas for the owner's own pages ─────────────────────────────────

export interface PostIdea {
  key: string;
  /** Months it fits; empty = any time */
  months: number[];
  idea: string;
}

export const POST_IDEAS: PostIdea[] = [
  { key: "cost", months: [], idea: "Do the math in a post: 40 boxes, tape and markers vs. a tote rental. Show the receipt-style breakdown." },
  { key: "clean", months: [], idea: "Show how totes are cleaned between rentals. People worry about used bins; a 20-second video fixes that." },
  { key: "rain", months: [3, 4, 5, 6, 9, 10], idea: "When rain is in the forecast for a weekend: \"Moving this weekend? Wet cardboard falls apart. Totes don't.\"" },
  { key: "month_end", months: [], idea: "In the last week of the month: \"Lease ends on the 31st? It's not too late to get totes.\"" },
  { key: "college_out", months: [4, 5], idea: "College move-out: a quick dorm packing list, and that you can drop totes off near campus." },
  { key: "college_in", months: [7, 8], idea: "College move-in: \"What fits in 6 totes\" packed with a real dorm list. Tag local parent groups only where allowed." },
  { key: "pcs", months: [4, 5, 6, 7], idea: "PCS season: a thank-you post for military families moving through the area, with how totes help with do-it-yourself moves." },
  { key: "declutter", months: [2, 3, 4], idea: "Spring listing season: \"Pack the extra stuff before listing photos. Rooms look bigger, and you're already half packed.\"" },
  { key: "reno", months: [3, 4, 5, 9, 10], idea: "Renovation season: show a room cleared into totes for new floors, then put back." },
  { key: "teachers", months: [5, 6, 8], idea: "Teachers packing up classrooms: a shout-out post and an offer to help schools in the area." },
  { key: "local", months: [], idea: "A \"moving to our town\" post: the 5 things you wish you knew when you moved here. People share these." },
  { key: "review", months: [], idea: "Share a customer's photo or review (with their OK) and what they moved." },
];

export const ideasFor = (month: number) => POST_IDEAS.filter((p) => !p.months.length || p.months.includes(month));
