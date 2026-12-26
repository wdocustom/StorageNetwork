import "server-only";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";

/** The signed-in admin's id, or null for anyone else. Always from the session. */
export async function adminId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const { data } = await getServiceClient().from("profiles").select("is_admin").eq("id", user.id).single();
  return data?.is_admin === true ? user.id : null;
}

/** For admin pages: sign in first, and everyone else goes home. */
export async function requireAdminPage(path: string): Promise<string> {
  if (!(await getAuthenticatedUser())) redirect(`/login?redirect=${encodeURIComponent(path)}`);
  const id = await adminId();
  if (!id) redirect("/dashboard");
  return id;
}
