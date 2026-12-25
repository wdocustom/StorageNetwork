// Following up on a quote that isn't booked: what the customer did with it,
// and a message to match. Today and Marketing both use this. Nothing is ever
// sent for the installer; the text opens in their own messages app.

import type { OpenQuote } from "@/lib/server/marketing";

const firstName = (name: string) => name.trim().split(/\s+/)[0] || "there";

/** "today", "yesterday", "5 days ago" */
export function daysAgo(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

export function quoteStanding(q: Pick<OpenQuote, "heat" | "views" | "sentAt">): string {
  if (q.heat === "payment") return "Got as far as paying";
  if (q.heat === "review") return "Started booking";
  if (q.heat === "opened") return q.views > 1 ? `Opened ${q.views} times` : "Opened it";
  return `Not opened, sent ${daysAgo(q.sentAt)}`;
}

export function messageFor(q: OpenQuote, me: string, link: string): string {
  const hi = `Hi ${firstName(q.customerName)}, it's ${me}.`;
  switch (q.heat) {
    case "payment":
    case "review":
      return `${hi} Looks like you were almost done booking. Did anything hold you up? Happy to adjust the design or answer any questions. Here's your link to finish: ${link}`;
    case "opened":
      return `${hi} Any questions about your quote, or anything you'd like changed? When you're ready, here's your link to lock in an install date: ${link}`;
    case "sent":
      return `${hi} Just making sure your quote${q.built ? ` for the ${q.built}` : ""} came through. Here it is: ${link} You can see the design and pick an install date right from there.`;
  }
}

/** Opens the installer's own messages app with the text filled in */
export const smsHref = (phone: string, body: string) => `sms:${phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(body)}`;
