import { getServiceClient } from "@/lib/supabase-server";

// ═══════════════════════════════════════════════════════════════════════════
// The do-not-email list (email_suppressions, migration 219)
//
// Addresses that bounced, or whose mailbox is gone. Every send checks here
// first, so a dead address never reaches Cloudflare (where each bounce
// counts against the domain's sending reputation) or the Resend fallback.
//
// A lookup that fails lets the email through: a database hiccup shouldn't
// stop a customer's receipt. To add an address:
//   insert into email_suppressions (email, note) values ('name@example.com', 'why');
// ═══════════════════════════════════════════════════════════════════════════

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export async function isSuppressedEmail(email: string): Promise<boolean> {
  try {
    const { data, error } = await getServiceClient()
      .from("email_suppressions")
      .select("email")
      .eq("email", normalizeEmail(email))
      .maybeSingle();
    if (error) {
      console.warn("[Email] Suppression check failed, sending anyway:", error.message);
      return false;
    }
    return !!data;
  } catch (err) {
    console.warn("[Email] Suppression check failed, sending anyway:", err instanceof Error ? err.message : err);
    return false;
  }
}
