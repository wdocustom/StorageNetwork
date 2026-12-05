// ═══════════════════════════════════════════════════════════════════════════
// Tote rental business storefront — served at <slug>.storage-network.app
// (middleware rewrites the subdomain here) and at /t/<slug>.
// The business's own name and colors; the platform stays in the footer.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getStorefront } from "@/app/actions/tote-business";
import StorefrontView from "./StorefrontView";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ preview?: string }> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const s = await getStorefront(slug, (await searchParams).preview);
  if (!s) return { title: "Not found", robots: { index: false } };
  const where = [s.business.city, s.business.state].filter(Boolean).join(", ");
  return {
    title: `${s.business.name} — Moving tote rentals${where ? ` in ${where}` : ""}`,
    description: s.business.tagline ?? `Rent reusable moving totes from ${s.business.name}. Delivered to your door and picked up when you're done.`,
    robots: s.preview ? { index: false } : undefined,
  };
}

export default async function StorefrontPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const s = await getStorefront(slug, (await searchParams).preview);
  if (!s) notFound();
  return <StorefrontView storefront={s} />;
}
