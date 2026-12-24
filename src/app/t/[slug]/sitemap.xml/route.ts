import { getStorefront } from "@/app/actions/tote-business";
import { isDemoSlug, storefrontUrl } from "@/lib/tote-business";

// A booking site's sitemap: its home page and its rental agreement.

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s = await getStorefront(slug).catch(() => null);
  if (!s || s.preview || isDemoSlug(s.business.slug)) return new Response("Not found", { status: 404 });
  const base = storefrontUrl(s.business.slug, s.business.custom_domain);
  const urls = [
    { loc: base, freq: "weekly", priority: "1.0" },
    { loc: `${base}/agreement`, freq: "monthly", priority: "0.3" },
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `<url><loc>${u.loc}</loc><changefreq>${u.freq}</changefreq><priority>${u.priority}</priority></url>`).join("\n")}
</urlset>
`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
