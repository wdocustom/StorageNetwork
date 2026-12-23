import Image from "next/image";
import Link from "next/link";
import { generateBreadcrumbJsonLd } from "@/lib/schema/breadcrumb";
import { PLANS_HUB_PATH } from "@/lib/catalog";

// ═══════════════════════════════════════════════════════════════════════════
// What the plans hub, category pages and plan pages share: the header, the
// visible breadcrumb (with its structured data), the footer, and the look
// of the tote rack page (navy, tote-lid yellow for actions, one legible
// sans at 18px+, 48px tap targets), since that's the page most buyers
// already know.
// ═══════════════════════════════════════════════════════════════════════════

export const ui = {
  page: "min-h-screen bg-[#0E1A2B] text-lg leading-relaxed text-[#F4F6F9] antialiased",
  // The same column as the sheds & coops sections (parts.tsx), so shared sections line up
  wrap: "mx-auto max-w-[1200px] px-4 sm:px-[5vw]",
  muted: "text-[#C3CEDD]",
  faint: "text-[#8FA0B8]",
  line: "border-[#2A3D5E]",
  panel: "rounded-2xl border border-[#2A3D5E] bg-[#13233A]",
  h1: "text-[clamp(32px,5vw,52px)] font-extrabold leading-[1.05]",
  h2: "text-[28px] font-extrabold leading-tight sm:text-[32px]",
  primary:
    "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#FFC42E] px-6 text-lg font-bold text-[#0E1A2B] hover:bg-[#FFD35C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFC42E]",
  secondary:
    "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-[#2A3D5E] px-5 text-lg font-bold text-white hover:bg-[#13233A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFC42E]",
} as const;

export function PlansHeader() {
  return (
    <header className={`${ui.wrap} flex items-center justify-between py-2 sm:py-4`}>
      <Link href="/" aria-label="Storage Network home" className="flex min-h-12 items-center">
        <Image src="/landing_page_logo.png" alt="Storage Network" width={96} height={36} className="h-9 w-auto" priority />
      </Link>
      <nav aria-label="Plans" className="flex items-center gap-6 text-lg font-semibold text-[#C3CEDD]">
        <Link href={PLANS_HUB_PATH} className="flex min-h-12 items-center hover:text-white">
          All plans
        </Link>
        <Link href="/plans/library" className="flex min-h-12 items-center hover:text-white">
          My plans
        </Link>
      </nav>
    </header>
  );
}

export interface Crumb {
  name: string;
  path: string;
}

/** The trail on the page and in structured data. The last crumb is the page itself. */
export function Breadcrumbs({ trail }: { trail: Crumb[] }) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(generateBreadcrumbJsonLd(trail)) }} />
      <nav aria-label="Breadcrumb" className={`text-base ${ui.faint}`}>
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {trail.map((c, i) => (
            <li key={c.path} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden>›</span>}
              {i === trail.length - 1 ? (
                <span aria-current="page" className="text-[#C3CEDD]">
                  {c.name}
                </span>
              ) : (
                <Link href={c.path} className="hover:text-white hover:underline">
                  {c.name}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}

export function PlansFooter() {
  return (
    <footer className={`${ui.wrap} mt-16 border-t ${ui.line} pb-16 pt-8 text-base ${ui.muted}`}>
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        <span className="font-bold text-white">Storage Network</span>
        <Link href={PLANS_HUB_PATH} className="hover:text-white hover:underline">
          DIY plans
        </Link>
        <Link href="/plans/library" className="hover:text-white hover:underline">
          My plans
        </Link>
        <Link href="/pro" className="hover:text-white hover:underline">
          For installers
        </Link>
        <Link href="/legal/refunds" className="hover:text-white hover:underline">
          Refunds
        </Link>
        <Link href="/legal/terms" className="hover:text-white hover:underline">
          Terms
        </Link>
        <Link href="/legal/privacy" className="hover:text-white hover:underline">
          Privacy
        </Link>
      </div>
    </footer>
  );
}
