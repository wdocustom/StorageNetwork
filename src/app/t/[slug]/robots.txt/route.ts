import { isDemoSlug, storefrontUrl } from "@/lib/tote-business";

// ═══════════════════════════════════════════════════════════════════════════
// robots.txt for a tote rental business's booking site
// (<slug>.storage-network.app/robots.txt; middleware rewrites it here).
// Everything public is open to search engines and every AI crawler, answer
// and training alike: a rental business wants to be found and recommended.
// Customers' own pages (by private link) stay out.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-static";
export const dynamicParams = true;

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const base = storefrontUrl(slug.toLowerCase());
  // A demo business (ours) stays crawlable on purpose: its pages say
  // noindex (meta and X-Robots-Tag), and a crawler blocked here could never
  // read that, so already-indexed demo pages would linger. No sitemap for it.
  if (isDemoSlug(slug.toLowerCase())) {
    return new Response("User-Agent: *\nAllow: /\n", { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
  }
  const body = `User-Agent: *
Allow: /
Disallow: /booking/
Disallow: /review/

User-Agent: Bytespider
User-Agent: Diffbot
User-Agent: Omgilibot
Disallow: /

Sitemap: ${base}/sitemap.xml
Sitemap: https://storage-network.app/sitemap.xml
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
