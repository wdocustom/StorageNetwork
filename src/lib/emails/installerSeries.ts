import { sendTransactionalEmail, type SendEmailResult } from "./core";
import { ctaButton, marketingShell, marketingTextFooter, paragraph, unsubscribeHeaders } from "./marketingLayout";
import { founderFrom, founderSignature, founderSignatureText } from "./founderSignature";
import { getAppUrl } from "@/lib/url-helper";
import { escapeHtml } from "@/utils/escapeHtml";
import { INSTALLER_TOTE_PRICE_CENTS, TOTE_BUSINESS_PLANS, formatCents } from "@/lib/tote-business";

// ═══════════════════════════════════════════════════════════════════════════
// The installer series: one story, from signing up to a first job.
//
//   day 0   welcome    connect Stripe, so deposits can reach them
//   (when)  connected  Stripe is on; look at your page
//   day 2   page       see your page, send it to one person, QR code
//   day 4   post       a post to copy
//   day 7   quote      send one quote
//   day 10  prices     no job yet: check your prices
//           bigger     has a job: overhead storage and add-ons
//   day 14  help       no job yet: reply, or book a call
//           repeat     has a job: inventory labels and reviews
//   day 18  rentals    tote rentals, once they've quoted or booked a job
//
// Who and when: onboarding-drip.ts (days 2 to 7), /api/cron/installer-tour
// (days 10 and 14), /api/cron/tote-rentals-addon-announcement (day 18).
// Copy rules: psychology.md, segment 2.
// ═══════════════════════════════════════════════════════════════════════════

export type SeriesStep = "welcome" | "connected" | "page" | "post" | "quote" | "prices" | "bigger" | "help" | "repeat" | "rentals";

export interface SeriesData {
  profileId: string;
  /** First name, or the business name; null for neither */
  name: string | null;
  slug?: string | null;
  /** Deposits can reach their bank */
  stripeConnected?: boolean;
  /** Jobs with a paid deposit, as checkout counts them */
  jobsBooked?: number;
  /** Pays for Pro: checkout stops waiving the platform fee */
  subscribed?: boolean;
}

/** Jobs with no platform fee (FREE_JOBS_LIMIT in actions/payments.ts) */
const FEE_FREE_JOBS = 3;

/** Subject and preview text options per email; the first is the one that sends. */
export const SERIES_SUBJECTS: Record<SeriesStep, readonly { subject: string; preheader: string }[]> = {
  welcome: [
    { subject: "Welcome. Start with this one step", preheader: "Connect Stripe so customer deposits go to your bank. The rest can wait." },
    { subject: "Your page is ready. Can it pay you?", preheader: "One setup step stands between you and your first deposit." },
    { subject: "First step: getting you paid", preheader: "Before you share your page, make sure deposits can reach you." },
  ],
  connected: [
    { subject: "Stripe's connected. Here's what's next", preheader: "Customers can pay you a deposit now. Take a look at the page they'll use." },
    { subject: "You're ready to take deposits", preheader: "Payouts are set up. Next, see your page the way a customer does." },
    { subject: "That's the setup done", preheader: "Your page can take a deposit today. All it needs is a visitor." },
  ],
  page: [
    { subject: "See your page the way customers do", preheader: "Open it on your phone, design a rack, then send it to one person you know." },
    { subject: "Try your own page for two minutes", preheader: "It's the quickest way to know what your customers will see." },
    { subject: "Who would you send this to first?", preheader: "Your page is up. One friend with a messy garage is a good start." },
  ],
  post: [
    { subject: "A post you can copy and paste", preheader: "Four sentences for your local groups, with your link already in it." },
    { subject: "Your first post is already written", preheader: "Copy it, add a photo of your work and put it in one local group." },
    { subject: "Where local garage jobs come from", preheader: "One post in the right group, and here it is, ready to go." },
  ],
  quote: [
    { subject: "Know someone with a messy garage?", preheader: "Send them one quote this week. It takes a couple of minutes." },
    { subject: "One quote could be your next job", preheader: "Pick a size, add the totes and send a price they can say yes to." },
    { subject: "Send one quote this week", preheader: "A neighbor, a past customer, a friend. Start with whoever asked last." },
  ],
  prices: [
    { subject: "Are these prices right for your area?", preheader: "Your page starts with our default prices. You can change every one." },
    { subject: "Two minutes on your prices", preheader: "Make sure the price a customer sees is a job you'd want to take." },
    { subject: "Would you take the job at this price?", preheader: "Your page quotes for you, so it's worth checking what it says." },
  ],
  bigger: [
    { subject: "Make the next job a bigger one", preheader: "Overhead storage and add-ons are already in your designer." },
    { subject: "They want the wall. What about the ceiling?", preheader: "Three things customers can add to the same visit, already priced." },
    { subject: "More from the same install", preheader: "One visit, one customer, a few more things worth offering." },
  ],
  help: [
    { subject: "Want a hand landing the first one?", preheader: "Tell me where you're stuck, or pick a time and we'll go through it." },
    { subject: "What's in the way?", preheader: "Reply with one line. I read these, and it helps me fix things." },
    { subject: "Two weeks in. How's it going?", preheader: "If your first job hasn't come yet, let's work out why together." },
  ],
  repeat: [
    { subject: "Before you call that job finished", preheader: "Two small things after an install that help bring in the next one." },
    { subject: "Get the next job from the last one", preheader: "A label on the rack and a review on your page. Both take a minute." },
    { subject: "Your last customer can help you", preheader: "Ask for a review while the garage still looks brand new." },
  ],
  rentals: [
    { subject: "Same customers, one more thing to offer", preheader: "People who are organizing or moving need totes. You could rent them out." },
    { subject: "Income for the weeks between installs", preheader: "Rent out moving totes with the vehicle you already drive." },
    { subject: "Would you rent out totes?", preheader: "Set up a booking site and preview it free. You pay only if you go live." },
  ],
};

type Block = string | { post: string } | { box: string; body: string } | { list: [string, string][] } | { after: string; link: { href: string; label: string } };

interface SeriesEmail {
  kicker: string;
  headline: string;
  /** Before the button (plain text) */
  before: Block[];
  cta: { label: string; href: string; image: string };
  after: Block[];
}

const dollars = (cents: number) => formatCents(cents).replace(/\.00$/, "");

function copyFor(step: SeriesStep, d: SeriesData): SeriesEmail {
  const app = getAppUrl();
  const dash = `${app}/dashboard`;
  const page = d.slug ? `${app}/p/${encodeURIComponent(d.slug)}` : null;
  const cta = (label: string, href: string, image: string) => ({ label, href, image: `/email/installer/cta-${image}.png` });
  const connect = cta("Connect Stripe", `${dash}/profile?tab=account`, "connect-stripe");
  const seePage = page ? cta("See my page", page, "see-my-page") : cta("Open my dashboard", dash, "open-my-dashboard");

  const booked = d.jobsBooked ?? 0;
  const feeFree = d.subscribed ? 0 : Math.max(0, FEE_FREE_JOBS - booked);
  const jobs = feeFree === 1 ? "job" : `${feeFree} jobs`;
  const feeBox: Block[] = feeFree
    ? [
        {
          box: `No platform fee on your ${booked ? "next" : "first"} ${jobs}`,
          body: `${d.stripeConnected ? "There's no deadline" : "It starts once Stripe is connected, and there's no deadline"}. Stripe's card processing fee still applies.`,
        },
      ]
    : [];
  // Until Stripe is on, no deposit reaches them: say so wherever we ask them to share
  const stripeNote: Block[] = d.stripeConnected
    ? []
    : [{ after: "One more thing: Stripe isn't connected yet, so customer deposits can't reach your bank.", link: { href: connect.href, label: "Connect it here" } }];

  switch (step) {
    case "welcome":
      return {
        kicker: "Step 1",
        headline: "First, let's get you paid.",
        before: [
          "Thanks for joining. You now have a page where customers can design a tote rack, see your price and pay a deposit to book you.",
          "Over the next couple of weeks I'll send a few short emails, one step at a time, to help you book a job with it.",
          "Step one is connecting Stripe. That's how customer deposits get to your bank. Until it's connected, they can't.",
          ...feeBox,
        ],
        cta: connect,
        after: ["Questions about any of it? Just reply."],
      };
    case "connected":
      return {
        kicker: "Step 1 done",
        headline: "You're ready to take deposits.",
        before: ["Stripe is connected, so deposits from your customers can now go to your bank.", "Next, look at your page the way a customer will. Design a rack on it and check the price at the end.", ...feeBox],
        cta: seePage,
        after: ["Something look off? Reply and tell me."],
      };
    case "page":
      return {
        kicker: "Step 2",
        headline: "See what your customers see.",
        before: [
          "Before you share your page widely, spend two minutes on it yourself. Open it on your phone, design a rack and look at the price.",
          "Then send it to one person who has mentioned their garage. One real visitor will teach you more than a week of setup.",
        ],
        cta: seePage,
        after: [
          ...stripeNote,
          ...(page ? [{ after: "Out on jobs? Your page has a QR code you can print for your truck, cards and invoices.", link: { href: `${dash}/profile`, label: "Get it in Settings" } }] : []),
        ],
      };
    case "post":
      return {
        kicker: "Step 3",
        headline: "Here's your first post.",
        before: [
          "You don't need a website or ads to start. One post in a local group is enough. Copy this and change whatever doesn't sound like you:",
          { post: `Hi neighbors! I build garage racks for storage totes, sized to fit your wall. You can design yours in 3D and see the price before we ever talk: ${page ?? "[your link]"} Happy to answer questions here.` },
          "A photo of something you've built helps more than any wording. Good places to put it: Facebook Marketplace, your town's buy and sell groups, and Nextdoor.",
        ],
        cta: cta("Get my link", `${dash}/marketing`, "get-my-link"),
        after: stripeNote,
      };
    case "quote":
      return {
        kicker: booked ? "Keep it going" : "Step 4",
        headline: "Send one quote this week.",
        before: [
          booked ? "You've already booked work here. Nice start. The quickest way to the next job is another quote." : "If you haven't booked a job yet, that's normal this early. The quickest way to get one moving is to send a single quote.",
          "Think of one person who has mentioned a messy garage: a neighbor, a past customer, a friend. Pick a rack size, add the totes and send it. They get the price and a link to pay the deposit.",
          ...feeBox,
        ],
        cta: cta("Build a quote", `${dash}/build`, "build-a-quote"),
        after: stripeNote,
      };
    case "prices":
      return {
        kicker: "Your prices",
        headline: "Would you take the job at this price?",
        before: [
          "Your page quotes customers for you, and it starts with our default prices. Those may be too low or too high where you work.",
          "It's worth a quick look:",
          {
            list: [
              ["Custom Pricing", "What customers pay for each size and add-on."],
              ["Material Costs", "What you pay for lumber and totes, so each job shows your real profit."],
            ],
          },
        ],
        cta: cta("Check my prices", `${dash}/profile?tab=pricing`, "check-my-prices"),
        after: ["Not sure what to charge? Reply with your city and I'll tell you what I'd look at."],
      };
    case "bigger":
      return {
        kicker: "More per job",
        headline: "Sell more on the same visit.",
        before: [
          "You've booked work here, so you know how it goes. These are already in your designer, and customers can add them to the same order:",
          {
            list: [
              ["Overhead storage", "Ceiling racks for the space above the car."],
              ["Open shelving", "For the things that don't fit in a tote."],
              ["Doors, shelves and paint", "For customers who want it to look finished."],
            ],
          },
          "Set the prices you want for each one, so the total still works for you.",
        ],
        cta: cta("Check my prices", `${dash}/profile?tab=pricing`, "check-my-prices"),
        after: ["If there's something customers keep asking for that isn't there, reply and tell me."],
      };
    case "help":
      return {
        kicker: "Two weeks in",
        headline: "Want a hand landing the first one?",
        before: [
          "You've been set up for two weeks and haven't booked a job through your page yet. That's common, and it's usually one small thing.",
          "Reply and tell me where it's stuck: nobody's seeing your page, people look but don't book, or you just haven't had time. I'll tell you what I'd try next.",
          "Rather talk it through? Pick a time for a free 30-minute call and we'll look at your page together.",
        ],
        cta: cta("Pick a time", `${app}/demo`, "pick-a-time"),
        after: ["And if now isn't the right season, no problem. Your page stays up."],
      };
    case "repeat":
      return {
        kicker: "After the install",
        headline: "Two things before you call it done.",
        before: [
          "A finished rack is the best ad you have. Two small things help it bring in the next job, both from the finished job in your dashboard:",
          {
            list: [
              ["Ask for a review", "It shows on your page, where the next customer is deciding."],
              ["Set up the inventory QR", "Stick the label on the rack. Customers scan it to see what's in each tote."],
            ],
          },
        ],
        cta: cta("Open my jobs", `${dash}/leads`, "open-my-jobs"),
        after: ["Ask for the review the same day if you can, while the garage still looks brand new."],
      };
    case "rentals": {
      const rate = dollars(INSTALLER_TOTE_PRICE_CENTS);
      const regular = Object.values(TOTE_BUSINESS_PLANS)
        .map((p) => p.priceCents)
        .sort((a, b) => a - b)
        .map(dollars)
        .join(" or ");
      return {
        kicker: "For installers",
        headline: "Your customers need totes, too.",
        before: [
          "People call you when they're organizing, moving in or clearing out. That's also when they need totes, for a week or two.",
          "You could rent them out. Customers book and pay on your own booking site. You drop the totes off and pick them up, with the vehicle you already drive.",
          { box: `${rate}/month for installers`, body: `The regular price is ${regular}. Set it up and preview it free, no card needed. Billing starts when you go live, and you can cancel any time.` },
        ],
        cta: cta("Preview my rental site", `${dash}/tote-rentals`, "preview-my-rental-site"),
        after: ["You'd need a set of totes to start. If installs keep you busy enough, ignore this one."],
      };
    }
  }
}

function blockHtml(b: Block): string {
  if (typeof b === "string") return paragraph(escapeHtml(b));
  if ("post" in b)
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;"><tr><td style="border-left:3px solid #facc15;padding:2px 0 2px 16px;color:#ffffff;font-size:16px;line-height:1.65;word-break:break-word;">${escapeHtml(b.post)}</td></tr></table>`;
  if ("box" in b)
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;"><tr><td bgcolor="#141414" style="background-color:#141414;border:1px solid #2e2e2e;border-radius:14px;padding:20px;">
<p style="margin:0 0 6px;color:#facc15;font-size:20px;font-weight:800;line-height:1.3;">${escapeHtml(b.box)}</p>
<p style="margin:0;color:#e5e5e5;font-size:15px;line-height:1.6;">${escapeHtml(b.body)}</p>
</td></tr></table>`;
  if ("list" in b)
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">${b.list
      .map(
        ([t, body]) =>
          `<tr><td style="padding:12px 0;border-top:1px solid #2e2e2e;"><p style="margin:0 0 2px;color:#ffffff;font-size:16px;font-weight:700;line-height:1.5;">${escapeHtml(t)}</p><p style="margin:0;color:#d4d4d4;font-size:15px;line-height:1.55;">${escapeHtml(body)}</p></td></tr>`,
      )
      .join("")}</table>`;
  return paragraph(`${escapeHtml(b.after)} <a href="${escapeHtml(b.link.href)}" style="color:#facc15;text-decoration:underline;">${escapeHtml(b.link.label)}</a>.`);
}

function blockText(b: Block): string {
  if (typeof b === "string") return b;
  if ("post" in b) return `"${b.post}"`;
  if ("box" in b) return `${b.box}\n${b.body}`;
  if ("list" in b) return b.list.map(([t, body]) => `- ${t}: ${body}`).join("\n");
  return `${b.after} ${b.link.label}: ${b.link.href}`;
}

/** Stops the series, the weekly scorecard and win-back (weekly_digest_opted_out). */
export const installerUnsubscribeUrl = (profileId: string) => `${getAppUrl()}/api/unsubscribe-digest?id=${encodeURIComponent(profileId)}`;

export function buildSeriesEmail(step: SeriesStep, d: SeriesData, variant = 0): { subject: string; html: string; text: string } {
  const pick = SERIES_SUBJECTS[step][variant] ?? SERIES_SUBJECTS[step][0];
  const c = copyFor(step, d);
  const hello = `Hi ${d.name?.trim() || "there"},`;
  const footer = {
    reason: "You're getting this because you're an installer on Storage Network.",
    stillGet: "You'll still get emails about your jobs and payments.",
    unsubscribe: { url: installerUnsubscribeUrl(d.profileId), label: "Unsubscribe from these emails" },
  };
  return {
    subject: pick.subject,
    html: marketingShell({
      preheader: pick.preheader,
      kicker: c.kicker,
      headline: c.headline,
      bodyHtml: `${paragraph(escapeHtml(hello))}${c.before.map(blockHtml).join("")}${ctaButton(c.cta)}<div style="height:24px;line-height:24px;font-size:24px;">&nbsp;</div>${c.after.map(blockHtml).join("")}${founderSignature()}`,
      ...footer,
    }),
    text: [hello, ...c.before.map(blockText), `${c.cta.label}: ${c.cta.href}`, ...c.after.map(blockText), founderSignatureText(), marketingTextFooter(footer)].join("\n\n"),
  };
}

export async function sendSeriesEmail(step: SeriesStep, to: string, d: SeriesData): Promise<SendEmailResult> {
  return sendTransactionalEmail({
    to,
    ...buildSeriesEmail(step, d),
    ...founderFrom(),
    headers: unsubscribeHeaders(installerUnsubscribeUrl(d.profileId)),
  });
}
