import { getServiceClient } from "@/lib/supabase-server";
import { TOTE_BUSINESS_ROOT_DOMAIN } from "@/lib/tote-business";
import { SITE_HOST_HEADER, hostsFor } from "@/lib/site-domain";

/** Where Stripe sends the customer back: the storefront they booked on. */
export async function storefrontReturnBase(slug: string): Promise<string> {
  const { headers } = await import("next/headers");
  const h = await headers();
  // On their own domain (the worker entry sets this header, and drops any a visitor sends)
  const own = h.get(SITE_HOST_HEADER);
  if (own) {
    const { data } = await getServiceClient().from("tote_businesses").select("custom_domain").eq("slug", slug).maybeSingle();
    if (data?.custom_domain && hostsFor(own).includes(data.custom_domain as string)) return `https://${own}`;
  }
  const host = h.get("host")?.toLowerCase() ?? "";
  if (host === `${slug}.${TOTE_BUSINESS_ROOT_DOMAIN}`) return `https://${host}`;
  const { getAppUrl } = await import("@/lib/url-helper");
  return `${getAppUrl()}/t/${slug}`;
}

