export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getMyToteBusiness } from "@/app/actions/tote-business";
import { listMyTotes } from "@/app/actions/tote-manager";
import { getAppUrl } from "@/lib/url-helper";
import { billingAllowsLive, displayName, storefrontUrl, titleCase } from "@/lib/tote-business";
import { storefrontPreviewUrl } from "@/lib/server/storefront-preview";
import BrandingKit from "./BrandingKit";

export const metadata: Metadata = { title: "Branding kit | Storage Network", robots: { index: false } };

export default async function KitPage() {
  const biz = await getMyToteBusiness();
  if (!biz) redirect("/rentals/join");
  const { addonActive, totes } = await listMyTotes();
  return (
    <BrandingKit
      brand={{
        plan: biz.plan,
        name: displayName(biz),
        city: biz.city ? titleCase(biz.city) : "",
        logoUrl: biz.plan === "own_brand" ? biz.logo_url : null,
        color: biz.brand_color,
        phone: biz.contact_phone,
        bookingUrl: storefrontUrl(biz.slug, biz.custom_domain),
      }}
      totes={addonActive ? totes.filter((t) => t.status !== "retired").map((t) => ({ code: t.code, label: t.label, added: t.created_at })) : null}
      appUrl={getAppUrl()}
      draftPreviewUrl={biz.status === "live" && billingAllowsLive(biz) ? null : storefrontPreviewUrl(getAppUrl(), biz)}
    />
  );
}
