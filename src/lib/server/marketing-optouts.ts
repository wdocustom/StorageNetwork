import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Which of these customers unsubscribed from promotional email (lower-case).
 * Check right before sending. Throws on a failed lookup: never email on a guess.
 */
export async function optedOutEmails(db: SupabaseClient, emails: (string | null | undefined)[]): Promise<Set<string>> {
  const wanted = [...new Set(emails.map((e) => (e ?? "").trim().toLowerCase()).filter(Boolean))];
  const out = new Set<string>();
  for (let i = 0; i < wanted.length; i += 100) {
    const { data, error } = await db.from("customer_marketing_optouts").select("email").in("email", wanted.slice(i, i + 100));
    if (error) throw new Error(`Opt-out lookup failed: ${error.message}`);
    for (const r of data ?? []) out.add(String(r.email).toLowerCase());
  }
  return out;
}
