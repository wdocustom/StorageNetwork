import Image from "next/image";
import { legible } from "@/app/fonts/legible";
import { displayFamily } from "@/app/fonts/display";
import { ToteStacks } from "@/components/totes/ToteArt";
import { contrast, DISPLAY, lookVars, type SiteLook } from "@/lib/site-look";

// The top of a rental site: the business's character on one side, its words on
// the other, on one color. Also used for its profile and our guides.

/** CSS variables for everything inside a site: colors, corners, headline face */
export function siteStyle(look: Pick<SiteLook, "font" | "shape" | "ground" | "deep">, brand: string): React.CSSProperties {
  return { ...lookVars(look, brand), "--display": displayFamily(look.font), "--display-w": look.font === "network" || look.font === "modern" ? 800 : 400 } as React.CSSProperties;
}

/** Wide faces run smaller, narrow ones larger, so headlines feel the same size */
const SIZE: Record<SiteLook["font"], string> = {
  slab: "text-[36px] sm:text-[50px] xl:text-[58px] leading-[1.06]",
  chunky: "text-[40px] sm:text-[56px] xl:text-[66px] leading-[1]",
  retro: "text-[38px] sm:text-[52px] xl:text-[62px] leading-[1.06]",
  storybook: "text-[38px] sm:text-[54px] xl:text-[62px] leading-[1.04]",
  racing: "text-[42px] sm:text-[60px] xl:text-[72px] leading-[0.98]",
  poster: "text-[46px] sm:text-[66px] xl:text-[80px] leading-[1.02]",
  classic: "text-[38px] sm:text-[54px] xl:text-[62px] leading-[1.06]",
  modern: "text-[31px] sm:text-[42px] xl:text-[48px] leading-[1.08]",
  network: "text-[50px] sm:text-[70px] xl:text-[84px] leading-[0.94]",
};

export default function SiteHero({
  look,
  brand,
  bar,
  headline,
  line,
  children,
}: {
  look: SiteLook;
  brand: string;
  /** The site's name and links, across the top */
  bar: React.ReactNode;
  headline: string;
  line?: string | null;
  children?: React.ReactNode;
}) {
  return (
    <header className={`${legible.className} relative overflow-hidden bg-[var(--ground)] text-[var(--ground-ink)]`}>
      <div className="relative z-10">{bar}</div>
      <div className="relative mx-auto max-w-6xl lg:min-h-[500px]">
        {/* Bleeds off the right edge on wide screens; sits on top on phones */}
        <div className="pointer-events-none relative h-[250px] sm:h-[340px] lg:absolute lg:-top-10 lg:bottom-0 lg:left-[42%] lg:h-auto lg:w-[max(660px,58vw)]">
          {look.art ? (
            <Image
              src={look.art}
              alt={look.artAlt}
              fill
              priority
              sizes="(min-width: 1024px) 58vw, 100vw"
              className="object-cover [mask-image:linear-gradient(to_bottom,black_82%,transparent)] lg:object-left lg:[mask-image:linear-gradient(to_right,transparent,black_16%)]"
            />
          ) : (
            <ToteStacks lid={brand} className="absolute bottom-0 left-1/2 h-[92%] -translate-x-1/2 lg:left-[46%]" />
          )}
        </div>
        <div className="relative px-4 pb-10 pt-3 lg:flex lg:min-h-[500px] lg:w-[46%] lg:flex-col lg:justify-center lg:pb-16 lg:pt-6">
          <h1 className={`text-balance ${SIZE[look.font]}`} style={DISPLAY}>
            {headline}
          </h1>
          {line && <p className="mt-4 max-w-lg text-lg leading-relaxed sm:text-xl">{line}</p>}
          {children}
        </div>
      </div>
    </header>
  );
}

/** Three steps in the business's own voice, right under the hero */
export function SiteSteps({ steps }: { steps: SiteLook["steps"] }) {
  return (
    <ol className="bg-[var(--deep)] text-white" aria-label="How it works">
      <div className="mx-auto grid max-w-6xl grid-cols-3 px-4">
        {steps.map((s, i) => (
          <li key={s} className="flex flex-col gap-1 border-l border-white/20 py-4 pl-3 pr-2 first:border-l-0 first:pl-0 sm:flex-row sm:items-center sm:gap-3 sm:py-5 sm:pl-6 sm:first:pl-0">
            <span className="text-[28px] leading-none sm:text-[36px]" style={DISPLAY} aria-hidden>
              {i + 1}
            </span>
            <span className="text-[15px] font-semibold leading-snug sm:text-lg">{s}</span>
          </li>
        ))}
      </div>
    </ol>
  );
}

/** The hero's button: their color when it stands out on the background, else the ink color */
export function SiteButton({ href, look, brand, children }: { href: string; look: SiteLook; brand: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="mt-7 inline-flex min-h-14 items-center justify-center self-start rounded-[var(--r-btn)] px-7 py-2 text-xl font-extrabold shadow-[0_3px_0_rgba(0,0,0,0.25)] hover:brightness-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-current"
      style={contrast(brand, look.ground) >= 1.9 ? { background: "var(--brand)", color: "var(--brand-ink)" } : { background: "var(--ground-ink)", color: "var(--ground)" }}
    >
      {children}
    </a>
  );
}
