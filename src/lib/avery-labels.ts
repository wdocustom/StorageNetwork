// ═══════════════════════════════════════════════════════════════════════════
// Avery label sheets the branding kit prints on (US Letter, 8.5″ × 11″).
// All sizes in inches, taken from Avery's template specs: label size, the
// page margin to the first label, and the gaps between labels. Each one
// tiles the page exactly (avery-labels.test.ts checks this).
// ═══════════════════════════════════════════════════════════════════════════

export interface AveryTemplate {
  id: string;
  /** Product numbers that share this layout */
  skus: string;
  /** Label size as Avery lists it */
  size: string;
  w: number;
  h: number;
  cols: number;
  rows: number;
  top: number;
  left: number;
  colGap: number;
  rowGap: number;
}

export const PAGE_W = 8.5;
export const PAGE_H = 11;

export const AVERY_TEMPLATES: AveryTemplate[] = [
  { id: "5163", skus: "5163 / 8163 / 5263", size: "2″ × 4″", w: 4, h: 2, cols: 2, rows: 5, top: 0.5, left: 0.15625, colGap: 0.1875, rowGap: 0 },
  { id: "5164", skus: "5164 / 8164", size: "3⅓″ × 4″", w: 4, h: 10 / 3, cols: 2, rows: 3, top: 0.5, left: 0.15625, colGap: 0.1875, rowGap: 0 },
  { id: "5168", skus: "5168 / 8168", size: "3½″ × 5″", w: 3.5, h: 5, cols: 2, rows: 2, top: 0.5, left: 0.5, colGap: 0.5, rowGap: 0 },
  { id: "5126", skus: "5126 / 8126", size: "5½″ × 8½″ half sheet", w: 8.5, h: 5.5, cols: 1, rows: 2, top: 0, left: 0, colGap: 0, rowGap: 0 },
  { id: "5165", skus: "5165 / 8165", size: "8½″ × 11″ full sheet", w: 8.5, h: 11, cols: 1, rows: 1, top: 0, left: 0, colGap: 0, rowGap: 0 },
  { id: "5162", skus: "5162 / 8162", size: "1⅓″ × 4″", w: 4, h: 4 / 3, cols: 2, rows: 7, top: 5 / 6, left: 0.15625, colGap: 0.1875, rowGap: 0 },
  { id: "5161", skus: "5161 / 8161", size: "1″ × 4″", w: 4, h: 1, cols: 2, rows: 10, top: 0.5, left: 0.15625, colGap: 0.1875, rowGap: 0 },
  { id: "5160", skus: "5160 / 8160 / 5960", size: "1″ × 2⅝″", w: 2.625, h: 1, cols: 3, rows: 10, top: 0.5, left: 0.1875, colGap: 0.125, rowGap: 0 },
];

export const DEFAULT_AVERY = "5163";

export function averyTemplate(id: string | null | undefined): AveryTemplate {
  return AVERY_TEMPLATES.find((t) => t.id === id) ?? AVERY_TEMPLATES.find((t) => t.id === DEFAULT_AVERY)!;
}

export const perSheet = (t: AveryTemplate) => t.cols * t.rows;

export const averyLabel = (t: AveryTemplate) => `${t.size}, ${perSheet(t)} per sheet (Avery ${t.skus})`;
