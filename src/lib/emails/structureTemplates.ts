import { sendTransactionalEmail, type SendEmailResult } from "./core";
import { masterEmailLayout } from "./components/masterEmailLayout";
import { escapeHtml } from "./giftTemplates";
import { promoFooter, unsubscribeHeaders } from "./marketingLayout";
import { getAppUrl } from "@/lib/url-helper";
import { libraryHref } from "@/lib/plan-library";
import { DESIGNER_ADDON, dollars } from "@/lib/structures/designer-offer";

// ═══════════════════════════════════════════════════════════════════════════
// Shed and coop emails
//
// Homeowners:
//   • design unlocked ($29 receipt, the link, getting it built)
//   • build request sent (to a network builder, or to someone they know)
//   • the builder they invited joined Storage Network
// Builders:
//   • a homeowner's build request (network builder: it's in their projects)
//   • a homeowner's invitation to build it (not on the network yet: what
//     Storage Network is, and an invitation to join), plus one reminder
// Designer add-on ($79/month):
//   • welcome, renewal receipt, payment failed, canceled
//
// Same look as every Storage Network email: black, yellow, the logo.
// Anything a person typed is escaped.
// ═══════════════════════════════════════════════════════════════════════════

const esc = (s: string | null | undefined) => escapeHtml(s ?? "");

function eyebrow(text: string): string {
  return `<p style="margin:0 0 12px;color:#facc15;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1.5px;">${text}</p>`;
}

function ctaButton(url: string, label: string): string {
  return `<a href="${url}" style="display:inline-block;background-color:#facc15;color:#000000;padding:14px 32px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:15px;">${label}</a>`;
}

function ghostButton(href: string, label: string): string {
  return `<a href="${href}" style="display:inline-block;color:#ffffff;padding:10px 24px;border-radius:8px;text-decoration:none;font-weight:600;font-size:13px;border:1px solid #333;">${label}</a>`;
}

function detailRow(label: string, value: string, opts: { highlight?: boolean } = {}): string {
  const valueColor = opts.highlight ? "#facc15" : "#ffffff";
  return `<tr><td style="padding:10px 0;color:#a3a3a3;font-size:14px;border-bottom:1px solid #1a1a1a;">${label}</td><td style="padding:10px 0;color:${valueColor};font-size:14px;font-weight:700;text-align:right;border-bottom:1px solid #1a1a1a;">${value}</td></tr>`;
}

const greeting = (name: string | null | undefined) =>
  `<p style="margin:0 0 8px;color:#ffffff;font-size:16px;">${name?.trim() ? `Hi ${esc(name.trim().split(/\s+/)[0])},` : "Hi there,"}</p>`;

const lead = (html: string) => `<p style="margin:0 0 28px;color:#a3a3a3;font-size:15px;line-height:1.7;">${html}</p>`;

const panel = (title: string, text: string, cta: string) => `
    <div style="background-color:#111111;border:1px solid #222;border-radius:12px;padding:28px;text-align:center;margin:0 0 24px;">
      <p style="margin:0 0 6px;color:#facc15;font-size:18px;font-weight:800;">${title}</p>
      <p style="margin:0 0 20px;color:#a3a3a3;font-size:13px;line-height:1.6;">${text}</p>
      ${cta}
    </div>`;

const quote = (message: string | null | undefined, from: string) =>
  message?.trim()
    ? `<div style="border-left:3px solid #facc15;padding:4px 0 4px 16px;margin:0 0 28px;">
      <p style="margin:0;color:#ffffff;font-size:15px;line-height:1.7;white-space:pre-line;">${esc(message.trim())}</p>
      <p style="margin:8px 0 0;color:#737373;font-size:12px;">${esc(from)}</p>
    </div>`
    : "";

const featureRows = (rows: { title: string; text: string }[]) => `
    <table style="width:100%;border-collapse:collapse;margin:0 0 28px;">
      ${rows
        .map(
          (r) => `<tr><td style="padding:14px 0;border-bottom:1px solid #222;font-size:14px;line-height:1.6;vertical-align:top;">
          <p style="margin:0;color:#facc15;font-weight:700;">${r.title}</p>
          <p style="margin:4px 0 0;color:#a3a3a3;">${r.text}</p>
        </td></tr>`,
        )
        .join("")}
    </table>`;

const kindWord = (kind: "shed" | "coop") => (kind === "coop" ? "coop" : "shed");

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** What the network is, in the words a builder who's never heard of it needs */
const NETWORK_ROWS = [
  { title: "Free to join", text: "No sign-up fee. Your account, your service area and your own booking page in a few minutes." },
  { title: "Jobs come to you", text: "Homeowners near you find builders by ZIP. Their design, their details and a deposit come with the job." },
  { title: "Deposits before you drive out", text: "Customers pay a deposit through Stripe when they book. Paid out to your bank when the job is done." },
  { title: "The shed and coop designer", text: `Price and send designs like this one yourself: 3D, framing and a priced materials list. ${dollars(DESIGNER_ADDON.priceCents)}/month, ${DESIGNER_ADDON.intro.percentOff}% off your first ${DESIGNER_ADDON.intro.months} months.` },
];

// ── Homeowners ─────────────────────────────────────────────────────────────

/** Receipt for the $29 unlock, with the design's link and how to get it built */
export async function sendDesignUnlockedEmail(
  email: string,
  data: { name: string; kind: "shed" | "coop"; headline: string; token: string; amountCents: number; paidAt: string },
): Promise<SendEmailResult> {
  const designUrl = `${getAppUrl()}/designs/${data.token}`;
  const html = masterEmailLayout(
    "Your design is unlocked",
    `
    ${greeting(null)}
    ${lead(`Thanks for your order. Your ${kindWord(data.kind)} design is saved at its own link: follow the interactive 3D build guide step by step, download the printable building plans with the cut list, and shop the priced materials list. Share the link with anyone to show them the design in 3D. It&rsquo;s yours to keep.`)}

    ${eyebrow("Receipt")}
    <table style="width:100%;border-collapse:collapse;margin:0 0 28px;">
      ${detailRow("Design", esc(data.name))}
      ${detailRow("Size", esc(data.headline))}
      ${detailRow("Date", fmtDate(data.paidAt))}
      ${detailRow("Paid", dollars(data.amountCents), { highlight: true })}
    </table>

    ${panel("Open your design", "The 3D build guide, the building plans and a link to send anyone.", ctaButton(designUrl, "Open my design"))}

    ${eyebrow("Getting it built")}
    ${lead(`Building it yourself? Everything is in the 3D build guide and the plans. Want a builder? Search Storage Network builders by ZIP from your design page, or send it to someone you know who builds. They get the design and a price goes back to you.`)}
    <div style="text-align:center;margin:0 0 28px;">${ghostButton(`${designUrl}#build`, "Find a builder")}</div>

    <p style="margin:0 0 8px;color:#888;font-size:12px;text-align:center;">All your plans in one place: <a href="${getAppUrl()}${libraryHref(data.token)}" style="color:#facc15;text-decoration:none;">My Builds</a></p>
    <p style="margin:0;color:#555;font-size:12px;text-align:center;">Keep this email: it has your design&rsquo;s link.</p>
    `,
  );
  return sendTransactionalEmail({ to: email, subject: `Your ${kindWord(data.kind)} design is unlocked`, html });
}

/** Confirmation that their design went to a builder */
export async function sendBuildRequestConfirmation(
  email: string,
  data: { homeownerName: string; kind: "shed" | "coop"; designName: string; to: "network" | "invite"; builderName: string; designUrl: string | null },
): Promise<SendEmailResult> {
  const who = esc(data.builderName);
  const next =
    data.to === "network"
      ? `${who} builds with Storage Network near you. They have your design and your details, and they&rsquo;ll be in touch with a price. When you&rsquo;re happy with it, you book and pay the deposit from the link they send.`
      : `We sent ${who} your design and a link to see it in 3D. They can join Storage Network free to price it and send you a booking link. We&rsquo;ll email you when they join.`;
  const html = masterEmailLayout(
    "Your design is on its way",
    `
    ${greeting(data.homeownerName)}
    ${lead(`Your ${kindWord(data.kind)} design, <strong style="color:#ffffff;">${esc(data.designName)}</strong>, was sent to ${who}.`)}

    ${eyebrow("What happens next")}
    ${lead(next)}

    ${data.designUrl ? panel("Your design", "Open it any time in 3D.", ctaButton(data.designUrl, "Open my design")) : ""}

    <p style="margin:0;color:#555;font-size:12px;text-align:center;">Reply to this email if anything looks wrong.</p>
    `,
  );
  return sendTransactionalEmail({ to: email, toName: data.homeownerName, subject: `Your ${kindWord(data.kind)} design was sent to ${data.builderName}`, html });
}

/** The builder they invited made an account: the design is in their projects */
export async function sendBuilderJoinedEmail(
  email: string,
  data: { homeownerName: string; kind: "shed" | "coop"; designName: string; builderName: string },
): Promise<SendEmailResult> {
  const who = esc(data.builderName);
  const html = masterEmailLayout(
    `${who} joined Storage Network`,
    `
    ${greeting(data.homeownerName)}
    ${lead(`${who} took you up on it: they joined Storage Network from your invitation, and your ${kindWord(data.kind)} design, <strong style="color:#ffffff;">${esc(data.designName)}</strong>, is in their projects.`)}

    ${eyebrow("What happens next")}
    ${featureRows([
      { title: "They price it", text: "Your builder sets a price for the design, with any changes you talk through." },
      { title: "You get a link", text: "It opens your design in 3D with their price. Book from it when you&rsquo;re ready." },
      { title: "A deposit holds your spot", text: "Paid securely through Stripe. The rest is due when the job is done." },
    ])}

    <p style="margin:0;color:#555;font-size:12px;text-align:center;">Thanks for bringing a builder to the network.</p>
    `,
  );
  return sendTransactionalEmail({ to: email, toName: data.homeownerName, subject: `${data.builderName} joined Storage Network to build your ${kindWord(data.kind)}`, html });
}

// ── Builders ───────────────────────────────────────────────────────────────

/** A homeowner found this network builder by ZIP and sent their design */
export async function sendBuildRequestToInstaller(
  email: string,
  data: {
    installerName: string;
    kind: "shed" | "coop";
    designName: string;
    headline: string;
    homeownerName: string;
    homeownerEmail: string;
    homeownerPhone: string | null;
    zip: string | null;
    message: string | null;
    projectId: string;
    paid: boolean;
    /** Without the designer they can't open projects yet: the button goes to the add-on */
    hasDesigner: boolean;
  },
): Promise<SendEmailResult> {
  const projectUrl = `${getAppUrl()}/plans/structures?project=${data.projectId}`;
  const html = masterEmailLayout(
    `New ${kindWord(data.kind)} request`,
    `
    ${greeting(data.installerName)}
    ${lead(`${esc(data.homeownerName)} designed a ${kindWord(data.kind)} and wants you to build it. It&rsquo;s saved in your projects with their details: set your price and send them the link to book.`)}

    ${quote(data.message, data.homeownerName)}

    ${eyebrow("The job")}
    <table style="width:100%;border-collapse:collapse;margin:0 0 28px;">
      ${detailRow("Design", esc(data.designName))}
      ${detailRow("Size", esc(data.headline))}
      ${detailRow("Customer", esc(data.homeownerName))}
      ${detailRow("Email", `<a href="mailto:${esc(data.homeownerEmail)}" style="color:#ffffff;">${esc(data.homeownerEmail)}</a>`)}
      ${data.homeownerPhone ? detailRow("Phone", `<a href="tel:${esc(data.homeownerPhone)}" style="color:#ffffff;">${esc(data.homeownerPhone)}</a>`) : ""}
      ${data.zip ? detailRow("ZIP", esc(data.zip)) : ""}
      ${detailRow("Plans", data.paid ? "Unlocked: they have the PDF" : "Not unlocked")}
    </table>

    ${
      data.hasDesigner
        ? panel("Price it and send it", "Open the project, check the materials list for your local prices, set your price and send the link.", ctaButton(projectUrl, "Open the project"))
        : panel(
            "Turn on the designer to open it",
            `The shed and coop designer opens customer designs like this one, prices them from the materials list and sends a link that books with a deposit. ${dollars(DESIGNER_ADDON.priceCents)}/month, ${DESIGNER_ADDON.intro.percentOff}% off your first ${DESIGNER_ADDON.intro.months} months.`,
            ctaButton(`${getAppUrl()}/dashboard/designer`, "Turn on the designer"),
          )
    }

    <p style="margin:0;color:#555;font-size:12px;text-align:center;">Reply straight to this email to reach ${esc(data.homeownerName)}.</p>
    `,
  );
  return sendTransactionalEmail({
    to: email,
    toName: data.installerName,
    subject: `New ${kindWord(data.kind)} request from ${data.homeownerName}`,
    html,
    replyTo: data.homeownerEmail,
  });
}

/** A homeowner invited someone they know to build their design: the recruiting email */
export async function sendBuildInviteEmail(
  email: string,
  data: {
    builderName: string | null;
    homeownerName: string;
    homeownerEmail: string;
    kind: "shed" | "coop";
    designName: string;
    headline: string;
    message: string | null;
    token: string;
    unsubscribeUrl: string;
    reminder?: boolean;
  },
): Promise<SendEmailResult> {
  const buildUrl = `${getAppUrl()}/build/${data.token}`;
  const joinUrl = `${getAppUrl()}/join?build=${data.token}&next=designer`;
  const who = esc(data.homeownerName);
  const kind = kindWord(data.kind);
  const html = masterEmailLayout(
    data.reminder ? `${who}&rsquo;s ${kind} is still waiting` : `${who} wants you to build their ${kind}`,
    `
    ${greeting(data.builderName)}
    ${lead(
      data.reminder
        ? `A few days ago ${who} sent you the ${kind} they designed and asked if you&rsquo;d build it. It&rsquo;s still waiting for you, with the framing, the 3D views and the materials list.`
        : `${who} designed a ${kind} on Storage Network and thinks you&rsquo;re the one to build it. The design is ready to look at: 3D views, every size and choice they made, and the framing behind it.`,
    )}

    ${quote(data.message, data.homeownerName)}

    ${eyebrow("The design")}
    <table style="width:100%;border-collapse:collapse;margin:0 0 28px;">
      ${detailRow("Design", esc(data.designName))}
      ${detailRow("Size", esc(data.headline))}
      ${detailRow("From", who)}
    </table>

    ${panel("See the design", "Opens in your browser. No account needed to look.", ctaButton(buildUrl, `See the ${kind}`))}

    ${eyebrow("Price it and get booked on Storage Network")}
    ${lead(`Join free and the design lands in your projects. Set your price, send ${who} a link, and they book and pay the deposit through Stripe. After that, homeowners near you can find you by ZIP for the next one.`)}
    ${featureRows(NETWORK_ROWS)}

    <div style="text-align:center;margin:0 0 28px;">${ctaButton(joinUrl, "Join free and price it")}</div>

    <p style="margin:0;color:#555;font-size:12px;text-align:center;">
      ${who} sent you this from Storage Network. Reply to reach them directly. Not interested? Ignore this email and we won&rsquo;t send another${data.reminder ? "" : " after one reminder"}.
    </p>
    ${promoFooter({
      reason: `${data.homeownerName} gave us your email so we could send you their design.`,
      unsubscribeUrl: data.unsubscribeUrl,
      label: "Don't let anyone send me these",
    })}
    `,
  );
  return sendTransactionalEmail({
    to: email,
    ...(data.builderName ? { toName: data.builderName } : {}),
    subject: data.reminder ? `${data.homeownerName}'s ${kind} design is still waiting for you` : `${data.homeownerName} wants you to build their ${kind}`,
    html,
    headers: unsubscribeHeaders(data.unsubscribeUrl),
    replyTo: data.homeownerEmail,
  });
}

// ── Designer add-on ($79/month) ────────────────────────────────────────────

export async function sendDesignerWelcomeEmail(email: string, data: { name: string; waiting: number }): Promise<SendEmailResult> {
  const base = getAppUrl();
  const html = masterEmailLayout(
    "The designer is on",
    `
    ${greeting(data.name)}
    ${lead(`The shed and coop designer is on for your account. Design with your customer in 3D, price it from the materials list, and send them a link that books the job with a deposit.`)}

    ${
      data.waiting > 0
        ? panel(
            `${data.waiting} customer ${data.waiting === 1 ? "design is" : "designs are"} waiting`,
            "Homeowners sent you their designs. They&rsquo;re in your projects: set a price and send the link.",
            ctaButton(`${base}/plans/structures`, "Open my projects"),
          )
        : ""
    }

    ${eyebrow("What you can do now")}
    ${featureRows([
      { title: "Design it with your customer", text: "Size, roof, doors, windows, siding and colors in 3D. For coops, nests, roosts and vents size themselves from the flock." },
      { title: "Price it from real numbers", text: "Framing and a priced materials list for your ZIP. Your price is yours to set." },
      { title: "Send a link that books", text: "Your customer sees it in 3D with your price and books with a deposit through Stripe." },
      { title: "Requests from homeowners", text: "Homeowners near you who design their own can find you by ZIP and send it straight to your projects." },
    ])}

    ${panel("Open the designer", "Start a new project or open a customer&rsquo;s.", ctaButton(`${base}/plans/structures`, "Open the designer"))}

    <p style="margin:0;color:#555;font-size:12px;text-align:center;">Manage or cancel any time from <a href="${base}/dashboard/designer" style="color:#737373;">your designer page</a>.</p>
    `,
  );
  return sendTransactionalEmail({ to: email, toName: data.name, subject: "The shed and coop designer is on", html });
}

export async function sendDesignerRenewalReceipt(
  email: string,
  data: { name: string; amountCents: number; periodStart: string | null; periodEnd: string | null; invoiceUrl: string | null },
): Promise<SendEmailResult> {
  const base = getAppUrl();
  const html = masterEmailLayout(
    "Designer receipt",
    `
    ${greeting(data.name)}
    ${lead("Thanks. Your shed and coop designer renewed.")}

    ${eyebrow("Receipt")}
    <table style="width:100%;border-collapse:collapse;margin:0 0 28px;">
      ${detailRow("Plan", "Shed and coop designer")}
      ${data.periodStart && data.periodEnd ? detailRow("Period", `${fmtDate(data.periodStart)} to ${fmtDate(data.periodEnd)}`) : ""}
      ${detailRow("Paid", dollars(data.amountCents), { highlight: true })}
    </table>

    <div style="text-align:center;margin:0 0 28px;">
      ${ctaButton(`${base}/plans/structures`, "Open the designer")}
      ${data.invoiceUrl ? `<span style="display:inline-block;width:8px;"></span>${ghostButton(data.invoiceUrl, "View invoice")}` : ""}
    </div>

    <p style="margin:0;color:#555;font-size:12px;text-align:center;">Manage or cancel any time from <a href="${base}/dashboard/designer" style="color:#737373;">your designer page</a>.</p>
    `,
  );
  return sendTransactionalEmail({ to: email, toName: data.name, subject: `Receipt: shed and coop designer, ${dollars(data.amountCents)}`, html });
}

export async function sendDesignerPaymentFailedEmail(
  email: string,
  data: { name: string; amountCents: number; nextAttemptAt: string | null; invoiceUrl: string | null; portalUrl: string },
): Promise<SendEmailResult> {
  const retry = data.nextAttemptAt
    ? `Stripe will try again on ${fmtDate(data.nextAttemptAt)}. Pay now or update your card and you won&rsquo;t lose a day.`
    : "That was the last automatic try. Pay the invoice or update your card to keep the designer on.";
  const html = masterEmailLayout(
    "Designer payment didn't go through",
    `
    ${greeting(data.name)}
    ${lead(`Your shed and coop designer payment of <strong style="color:#facc15;">${dollars(data.amountCents)}</strong> didn&rsquo;t go through. Usually the card was declined or has expired.`)}
    ${lead(`${retry} Your projects and customer links stay as they are.`)}

    <div style="text-align:center;margin:0 0 28px;">
      ${data.invoiceUrl ? `${ctaButton(data.invoiceUrl, "Pay invoice")}<span style="display:inline-block;width:8px;"></span>${ghostButton(data.portalUrl, "Update card")}` : ctaButton(data.portalUrl, "Update card")}
    </div>
    `,
  );
  return sendTransactionalEmail({ to: email, toName: data.name, subject: "Your designer payment didn't go through", html });
}

export async function sendDesignerCanceledEmail(email: string, data: { name: string; projects: number }): Promise<SendEmailResult> {
  const base = getAppUrl();
  const html = masterEmailLayout(
    "The designer is off",
    `
    ${greeting(data.name)}
    ${lead(`Your shed and coop designer subscription has ended. ${
      data.projects > 0
        ? `Your ${data.projects} ${data.projects === 1 ? "project is" : "projects are"} saved, and links you sent customers keep working.`
        : "Nothing else on your Storage Network account changes."
    }`)}
    ${lead(`Come back any time and pick up where you left off: ${dollars(DESIGNER_ADDON.priceCents)}/month, cancel any time.`)}

    <div style="text-align:center;margin:0 0 28px;">${ctaButton(`${base}/dashboard/designer`, "Turn it back on")}</div>

    <p style="margin:0;color:#555;font-size:12px;text-align:center;">Didn&rsquo;t mean to cancel? Reply and we&rsquo;ll sort it out.</p>
    `,
  );
  return sendTransactionalEmail({ to: email, toName: data.name, subject: "Your shed and coop designer has ended", html });
}
