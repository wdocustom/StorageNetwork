"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Which product the tote designer is on, 27-gallon or Mini, for the header
// above it. They're separate parts of a prerendered page, and the design is
// only known in the browser, so the designer says and the header listens:
// the price in the header is always the price on the buy button's product.
// ═══════════════════════════════════════════════════════════════════════════

import { useSyncExternalStore } from "react";

export type DesignerProduct = "full" | "mini";

let current: DesignerProduct = "full";
const listeners = new Set<() => void>();

export function setDesignerProduct(product: DesignerProduct): void {
  if (product === current) return;
  current = product;
  listeners.forEach((l) => l());
}

export function designerProduct(): DesignerProduct {
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useDesignerProduct(): DesignerProduct {
  return useSyncExternalStore(subscribe, designerProduct, () => "full");
}
