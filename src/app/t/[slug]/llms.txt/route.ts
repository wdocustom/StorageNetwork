import { getStorefront } from "@/app/actions/tote-business";
import { formatCents, storefrontUrl, titleCase } from "@/lib/tote-business";

// ═══════════════════════════════════════════════════════════════════════════
// llms.txt for a tote rental business's booking site (llmstxt.org): a plain
// summary AI assistants can read and cite: what it rents, where, for how
// much, how booking works, and its FAQ. Built from the live storefront, so
// it never drifts from what customers see.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

const span = (days: number) => (days % 7 === 0 ? `${days / 7} week${days === 7 ? "" : "s"}` : `${days} days`);

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s = await getStorefront(slug).catch(() => null);
  if (!s || s.preview) return new Response("Not found", { status: 404 });
  const b = s.business;
  const url = storefrontUrl(b.slug, b.custom_domain);
  const home = [b.city ? titleCase(b.city) : null, b.state].filter(Boolean).join(", ");
  const rated = s.reviews.filter((r) => r.rating >= 1);
  const avg = rated.length ? (rated.reduce((n, r) => n + r.rating, 0) / rated.length).toFixed(1) : null;

  const lines = [
    `# ${b.name}`,
    "",
    `> ${b.name} rents reusable plastic moving totes${home ? ` in ${home}` : ""}: delivered to your door before your move and picked up after. No boxes, no tape. Book online at ${url}.`,
    "",
    "## Packages and prices",
    "",
    ...s.packages.map(
      (p) =>
        `- ${p.name}: ${p.tote_count} totes. ${p.pricing_tiers.map((t) => `${formatCents(t.price_cents)} for ${span(t.duration_days)}`).join(", ")}.${
          p.features?.length ? ` Includes ${p.features.join(", ")}.` : ""
        }`,
    ),
    ...(s.extras.length ? ["", "Add-ons: " + s.extras.map((x) => `${x.name} (${formatCents(x.price_cents)})`).join(", ") + "."] : []),
    "",
    "## How booking works",
    "",
    `1. Pick a package and rental length at ${url}, enter your name and email, agree to the rental agreement${b.paysOnline ? " and pay by card" : ""}.`,
    "2. Add your delivery date, addresses and phone from the link in your confirmation email.",
    "3. Totes are delivered, you pack and move, and they're picked up when you're done.",
    ...(s.cities.length ? ["", "## Where it delivers", "", s.cities.map((c) => `${c.city}, ${c.stateCode}`).join("; ") + "."] : []),
    ...(avg ? ["", "## Reviews", "", `${avg} out of 5 from ${rated.length} customer review${rated.length === 1 ? "" : "s"}.`] : []),
    ...(s.faqs.length ? ["", "## FAQ", "", ...s.faqs.flatMap((f) => [`### ${f.q}`, f.a, ""])] : []),
    "## Contact",
    "",
    `- Book online: ${url}`,
    ...(b.contact_phone ? [`- Phone: ${b.contact_phone}`] : []),
    ...(b.contact_email ? [`- Email: ${b.contact_email}`] : []),
    `- Rental agreement: ${url}/agreement`,
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
