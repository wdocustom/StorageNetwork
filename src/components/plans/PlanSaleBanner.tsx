"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { TOTE_PLAN_ALL_ACCESS, TOTE_PLAN_FLASH_SALE, TOTE_PLAN_MINI, formatPlanPrice, planFlashSaleOn } from "@/lib/tote-plans";

// The flash sale strip across the top of the tote plan storefront. The
// storefront pages are cached HTML with list prices in them, so the sale is
// announced here, from the visitor's clock, and disappears by itself when it
// ends; checkout shows and charges the sale price.

/** Pages that sell tote rack plans (not the jig, the chair or owner pages). */
const SALE_PAGES = /^\/plans(\/(checkout|mini|gift|friend\/[^/]+|r\/[^/]+))?\/?$/;

export default function PlanSaleBanner() {
  const pathname = usePathname() ?? "";
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(planFlashSaleOn());
    // Hide it at the end time if the page is still open.
    const left = Date.parse(TOTE_PLAN_FLASH_SALE.endsAt) - Date.now();
    if (left <= 0 || left > 2 ** 31 - 1) return;
    const t = window.setTimeout(() => setOn(false), left);
    return () => window.clearTimeout(t);
  }, []);
  if (!on || !SALE_PAGES.test(pathname)) return null;

  const sale = formatPlanPrice(TOTE_PLAN_FLASH_SALE.price);
  return (
    <div className="relative z-40 bg-yellow-400 px-4 py-2 text-center text-sm font-bold text-black">
      <span className="uppercase tracking-wide">{TOTE_PLAN_FLASH_SALE.label}:</span> every tote rack plan {sale}, gifts too{" "}
      <span className="font-semibold">
        (full-size <s>{formatPlanPrice(TOTE_PLAN_ALL_ACCESS.price)}</s>, mini <s>{formatPlanPrice(TOTE_PLAN_MINI.price)}</s>)
      </span>{" "}
      · ends {TOTE_PLAN_FLASH_SALE.endsLabel}
    </div>
  );
}
