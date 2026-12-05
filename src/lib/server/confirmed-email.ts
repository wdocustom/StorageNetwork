import "server-only";
import { getServiceClient } from "@/lib/supabase-server";

/**
 * The account's email, lowercased, only once the user has confirmed it.
 * Purchases on the public plans store are keyed by email, so this is what
 * ties them to a signed-in account. (getAuthenticatedUser's JWT claims carry
 * the email but not whether it's confirmed, so ask Auth.)
 */
export async function confirmedAccountEmail(userId: string): Promise<string | null> {
  const { data, error } = await getServiceClient().auth.admin.getUserById(userId);
  const user = data?.user;
  if (error || !user?.email || !user.email_confirmed_at) return null;
  return user.email.trim().toLowerCase();
}
