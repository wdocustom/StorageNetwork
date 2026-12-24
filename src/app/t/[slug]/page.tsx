// ═══════════════════════════════════════════════════════════════════════════
// Tote rental business storefront — served at <slug>.storage-network.app
// (middleware rewrites the subdomain here) and at /t/<slug>.
// The business's own name and colors; the platform stays in the footer.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getStorefront } from "@/app/actions/tote-business";
import { isDemoSlug, storefrontUrl, titleCase } from "@/lib/tote-business";
import { ldJson, storefrontJsonLd } from "@/lib/schema/tote-rentals";
import StorefrontView from "./StorefrontView";
import ClosedView from "./ClosedView";
import { closedStorefront } from "@/lib/server/storefront-closed";
import { recordBusinessStep } from "@/lib/server/rentals-funnel";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ preview?: string }> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const s = await getStorefront(slug, (await searchParams).preview);
  if (!s) {
    const closed = await closedStorefront(slug).catch(() => null);
    return { title: closed ? `${closed.name} | Moving tote rentals` : "Not found", robots: { index: false } };
  }
  const where = [s.business.city ? titleCase(s.business.city) : null, s.business.state].filter(Boolean).join(", ");
  const title = `${s.business.name} — Moving tote rentals${where ? ` in ${where}` : ""}`;
  const description = s.business.tagline ?? `Rent reusable moving totes from ${s.business.name}. Delivered to your door and picked up when you're done.`;
  const url = storefrontUrl(s.business.slug, s.business.custom_domain);
  return {
    title,
    description,
    // One address for search and AI engines: their own domain if
    // they connected one, else the subdomain, not the /t/<slug> fallback.
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", siteName: s.business.name },
    // Previews and our demo businesses stay out of search
    robots: s.preview || isDemoSlug(s.business.slug) ? { index: false, follow: false } : undefined,
  };
}

export default async function StorefrontPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const s = await getStorefront(slug, (await searchParams).preview);
  if (!s) {
    const closed = await closedStorefront(slug);
    if (!closed) notFound();
    return <ClosedView site={closed} />;
  }
  const b = s.business;
  if (s.preview) await recordBusinessStep(s.businessId, "preview_opened");
  const schema = s.preview || isDemoSlug(b.slug)
    ? []
    : storefrontJsonLd({
        url: storefrontUrl(b.slug, b.custom_domain),
        name: b.name,
        description: b.tagline,
        logoUrl: b.plan === "own_brand" ? b.logo_url : null,
        phone: b.contact_phone,
        email: b.contact_email,
        city: b.city ? titleCase(b.city) : null,
        state: b.state,
        areaServed: s.cities,
        packages: s.packages,
        reviews: s.reviews,
        faqs: s.faqs,
        sameAs: [`https://storage-network.app/providers/${b.slug}`, s.links.google, s.links.instagram, s.links.facebook, b.website_url].filter((x): x is string => !!x),
      });
  return (
    <>
      {schema.map((x, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(x) }} />
      ))}
      <StorefrontView storefront={s} />
    </>
  );
}
