import Image from "next/image";
import { siteStyle } from "@/components/sites/SiteHero";
import { DISPLAY, type SiteLook } from "@/lib/site-look";

// A small picture of a booking site in its own look, in a phone: for the sales
// pages and lead packs. Not interactive; whoever places it links it.

const SIZE: Partial<Record<SiteLook["font"], string>> = { modern: "text-[19px]", slab: "text-[22px]", network: "text-[31px]", racing: "text-[27px]", poster: "text-[28px]" };

export interface MockPackage {
  name: string;
  what: string;
  price: string;
}

export default function SiteMock({
  look,
  brand,
  name,
  logoUrl,
  address,
  packages,
  className = "w-[270px]",
}: {
  look: SiteLook;
  brand: string;
  name: string;
  logoUrl?: string | null;
  address: string;
  packages: MockPackage[];
  className?: string;
}) {
  return (
    <div className={`shrink-0 rounded-[36px] bg-[#05090F] p-2 shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)] ring-1 ring-white/15 ${className}`} style={siteStyle(look, brand)}>
      <div className="overflow-hidden rounded-[29px] bg-[var(--page)] text-left text-[#0E1A2B]">
        <div className="bg-[var(--ground)] pb-3 text-[var(--ground-ink)]">
          <p className="flex items-center gap-1.5 px-3.5 pb-1 pt-3 text-[12px] font-extrabold">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {logoUrl && <img src={logoUrl} alt="" className="h-6 w-6 rounded bg-white object-contain" />}
            <span className="truncate">{name}</span>
          </p>
          {look.art && (
            <div className="relative aspect-[4/3] w-full">
              <Image src={look.art} alt="" fill sizes="300px" className="object-cover [mask-image:linear-gradient(to_bottom,black_85%,transparent)]" />
            </div>
          )}
          <p className={`text-balance px-3.5 pt-1 leading-[1.05] ${SIZE[look.font] ?? "text-[24px]"}`} style={DISPLAY}>
            {look.headline}
          </p>
        </div>
        <div className="space-y-1.5 p-3">
          {packages.slice(0, 2).map((p, i) => (
            <div key={p.name} className={`flex items-center justify-between gap-2 rounded-[calc(var(--r)*0.6)] bg-white px-3 py-2 ${i === 0 ? "ring-2 ring-[var(--deep)]" : "ring-1 ring-[var(--line)]"}`}>
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-extrabold leading-tight">{p.name}</span>
                <span className="block truncate text-[11px] text-[#56657B]">{p.what}</span>
              </span>
              <span className="text-[15px] font-extrabold tabular-nums">{p.price}</span>
            </div>
          ))}
          <p className="rounded-[var(--r-btn)] bg-[var(--brand)] py-2.5 text-center text-[13px] font-extrabold text-[var(--brand-ink)]">Book now</p>
          <p className="truncate pt-0.5 text-center text-[10px] text-[#56657B]">{address}</p>
        </div>
      </div>
    </div>
  );
}
