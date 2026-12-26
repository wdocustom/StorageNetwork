import { marketingSenderName } from "@/lib/server/marketing-campaigns";
import { CONTACT_EMAIL } from "@/lib/plan-library";
import { escapeHtml } from "@/utils/escapeHtml";

// ═══════════════════════════════════════════════════════════════════════════
// Installer emails are signed by the founder. The name is a Worker variable
// (MARKETING_SENDER_NAME), so it stays out of the repo; without it, they're
// signed by the team.
// ═══════════════════════════════════════════════════════════════════════════

/** The sign-off at the end of an installer email. */
export function founderSignature(color = "#e5e5e5"): string {
  const name = marketingSenderName();
  return `<p style="margin:0 0 24px;color:${color};font-size:16px;line-height:1.6;">${
    name ? `${escapeHtml(name)}<br>Founder, Storage Network` : "The Storage Network team"
  }</p>`;
}

/** From name and reply address to match. */
export function founderFrom(): { senderName?: string; replyTo: string } {
  const name = marketingSenderName();
  return { ...(name && { senderName: `${name} at Storage Network` }), replyTo: CONTACT_EMAIL };
}

/** The same sign-off for a plain-text version. */
export function founderSignatureText(): string {
  const name = marketingSenderName();
  return name ? `${name}\nFounder, Storage Network` : "The Storage Network team";
}
