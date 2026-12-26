import { CONTACT_EMAIL } from "@/lib/plan-library";
import { escapeHtml } from "@/utils/escapeHtml";
import { sendTransactionalEmail, type SendEmailResult } from "./core";
import { checkList, ctaButton, marketingShell, marketingTextFooter, marketingUnsubscribeUrl, paragraph, unsubscribeHeaders } from "./marketingLayout";

// The lead pack someone asked for on /rentals. They asked for it, so it isn't
// marketing, but the footer lets a wrong address say so.

export interface LeadPackEmail {
  requestId: string;
  business: string;
  area: string;
  url: string;
  leads: number;
  /** When the link stops working (ISO) */
  expires: string | null;
  /** "Listing agents and real estate teams", 5 */
  groups: { title: string; leads: number }[];
}

export function buildLeadPackEmail(d: LeadPackEmail): { subject: string; html: string; text: string } {
  const place = d.area.split(",")[0].trim() || "your area";
  const has = d.groups.filter((g) => g.leads > 0).map((g) => `${g.title}: ${g.leads}`);
  const more = ["A message to send each kind of partner", "A sketch of your own booking site"];
  const headline = `${d.leads} local leads for ${d.business}`;
  const intro = `Your lead pack is ready. These are ${place} businesses whose customers need moving totes, and we checked every website.`;
  const until = d.expires && new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "America/Chicago" }).format(new Date(d.expires));
  const note = `${until ? `Your link works until ${until}` : "Save your link"}, and only people you share it with can find it. It's one free pack per business, so keep the leads you like.`;
  const footer = {
    reason: "You're getting this because someone entered this email on storage-network.app/rentals to get a lead pack. If it wasn't you, you can ignore it.",
    stillGet: "You can still ask for a lead pack any time.",
    unsubscribe: { url: marketingUnsubscribeUrl(d.requestId, "pack"), label: "Don't email me about Storage Network" },
  };
  return {
    subject: `Your ${d.leads} local leads are ready`,
    html: marketingShell({
      preheader: `Picked for ${d.business}, with a message to send each one.`,
      headline,
      bodyHtml: `${paragraph(escapeHtml(intro))}<div style="margin:0 0 24px;">${checkList([...has, ...more].map(escapeHtml))}</div>${ctaButton({ href: d.url, label: "Open my lead pack", image: "/email/cta-open-my-lead-pack.png" })}<p style="margin:20px 0 0;color:#a3a3a3;font-size:14px;line-height:1.6;text-align:center;">${escapeHtml(note)}</p>`,
      ...footer,
    }),
    text: [headline, intro, [...has, ...more].map((x) => `- ${x}`).join("\n"), `Open my lead pack: ${d.url}`, note, marketingTextFooter(footer)].join("\n\n"),
  };
}

export async function sendLeadPackEmail(to: string, d: LeadPackEmail): Promise<SendEmailResult> {
  return sendTransactionalEmail({ to, ...buildLeadPackEmail(d), replyTo: CONTACT_EMAIL, headers: unsubscribeHeaders(marketingUnsubscribeUrl(d.requestId, "pack")) });
}
