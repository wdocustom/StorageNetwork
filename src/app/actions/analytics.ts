"use server";

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";

// Counts openings of an installer's designer and booking pages (page_views).
// Read back by lib/server/visits for the Analytics page.

export interface PageViewInput {
  installerId: string;
  page: string; // "/design", "/book"
  referrer?: string;
  userAgent?: string;
  screenWidth?: number;
}

export async function trackPageView(input: PageViewInput): Promise<{ success: boolean }> {
  if (!input.installerId) return { success: false };
  try {
    // Installers checking their own page aren't visitors
    const user = await getAuthenticatedUser().catch(() => null);
    if (user?.id === input.installerId) return { success: true };

    const { error } = await getServiceClient().from("page_views").insert({
      installer_id: input.installerId,
      page: input.page.slice(0, 200),
      referrer: input.referrer?.slice(0, 1000) || null,
      user_agent: input.userAgent?.slice(0, 512) || null,
      screen_width: input.screenWidth || null,
    });
    return { success: !error };
  } catch {
    return { success: false };
  }
}
