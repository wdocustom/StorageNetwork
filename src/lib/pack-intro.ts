import type { LeadPackLead } from "@/lib/lead-pack";

// A first message the owner can send to each partner in their lead pack, by
// the kind of partner. Theirs to edit and send: we never send it. Nothing in
// it offers to pay for customers.

const KINDS: { match: RegExp; clients: string; ask: string }[] = [
  { match: /agent|realt|real estate/i, clients: "your sellers", ask: "Could we be the tote rental you mention when someone goes under contract?" },
  { match: /organizer|stager|staging/i, clients: "your clients", ask: "Do you have a project coming up where a set of totes would help?" },
  { match: /apartment|student|housing|property/i, clients: "your residents", ask: "Could we leave you a few flyers for people moving in or out?" },
  { match: /mover|moving|junk|remodel|senior|cleanout|restoration/i, clients: "your customers", ask: "Next time a customer asks about boxes, could you send them our way?" },
];

export function packIntro(kind: string, business: { name: string; area: string; site: string | null }, lead?: Pick<LeadPackLead, "name">): { subject: string; body: string } {
  const k = KINDS.find((x) => x.match.test(kind)) ?? { clients: "your customers", ask: "Is there someone you'd like us to help first?" };
  return {
    subject: `Moving totes for ${k.clients}`,
    body: [
      `Hi${lead ? ` ${lead.name}` : ""}, this is ${business.name}. We rent moving totes in ${business.area}.`,
      `We drop off clean, sturdy totes before the move and pick them up after, so ${k.clients} don't have to hunt for boxes or break them down.`,
      `${k.ask}${business.site ? ` Here's our site: ${business.site}` : ""}`,
      "Thank you!",
    ].join("\n\n"),
  };
}

export const mailto = (email: string, m: { subject: string; body: string }) => `mailto:${email}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;

/** Site builders and social pages, where the address isn't the business's own to move */
const NOT_THEIRS = /(^|\.)(facebook|instagram|tiktok|linktr|linktree|beacons|yelp|google|youtube|square|wixsite|weebly|godaddysites|myshopify|squarespace|webflow|wordpress|blogspot|canva|carrd|netlify|vercel|booqable|business|storage-network)\.[a-z]+$/i;

/** The domain to show their booking site on: "acmetotes.com" from their website, or null */
export function ownDomain(website: string | null): string | null {
  if (!website) return null;
  let host: string;
  try {
    host = new URL(website).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  const labels = host.split(".").length;
  return labels === 2 && !NOT_THEIRS.test(host) ? host : null;
}
