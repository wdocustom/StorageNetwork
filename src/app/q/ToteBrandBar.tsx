import { NETWORK_BRAND, brandInk } from "@/lib/tote-business";
import type { ScanBrand } from "@/app/actions/tote-moves";

/** The rental business's mark at the top of a tote page. */
export default function ToteBrandBar({ brand }: { brand: ScanBrand | null }) {
  if (!brand || brand.plan === "network") {
    return (
      <header style={{ background: NETWORK_BRAND.navy }}>
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand-wordmark.png" alt="Storage Network" className="h-9 w-auto" />
          {brand?.city && (
            <span className="rounded-full px-3 py-0.5 text-sm font-extrabold" style={{ background: NETWORK_BRAND.color, color: NETWORK_BRAND.navy }}>
              {brand.city}
            </span>
          )}
        </div>
      </header>
    );
  }
  return (
    <header className="border-b border-stone-200 bg-white">
      <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
        {brand.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={brand.logoUrl} alt="" className="h-9 w-9 rounded-lg object-contain" />
        ) : (
          <span className="flex h-9 w-9 items-center justify-center rounded-lg font-black" style={{ background: brand.color, color: brandInk(brand.color) }}>
            {brand.name.charAt(0).toUpperCase()}
          </span>
        )}
        <span className="truncate text-lg font-extrabold">{brand.name}</span>
      </div>
    </header>
  );
}
