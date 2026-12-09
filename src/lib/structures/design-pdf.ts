// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the design PDF a homeowner gets with an unlocked design
//
//   Cover      name, what it is, the design in 3D
//   Design     every choice, section by section (the design summary)
//   Materials  the full list, grouped, with quantities and prices, the
//              total, where the prices came from, and the counting notes
//
// Not construction drawings or a cut list: those come with the plans.
// Runs in the browser; jsPDF only. US Letter, millimeters.
// ═══════════════════════════════════════════════════════════════════════════

import jsPDF from "jspdf";
import { pdfText } from "@/lib/diy-pdf-generator";
import type { SummarySection } from "@/lib/structures/summary";

const W = 215.9;
const H = 279.4;
const M = 16;
const CW = W - 2 * M;
const BOTTOM = H - 18;

type RGB = [number, number, number];
const INK: RGB = [28, 25, 23];
const BODY: RGB = [68, 64, 60];
const MUTED: RGB = [120, 113, 108];
const LINE: RGB = [231, 226, 214];
const BLUE: RGB = [29, 78, 216];
const PAPER: RGB = [251, 250, 247];
const TAN: RGB = [230, 207, 166];

export interface DesignPdfLine {
  qty: number;
  label: string;
  detail: string;
  total?: number;
}

export interface DesignPdfInput {
  name: string;
  headline: string;
  /** PNG or JPEG data URL of the 3D view, or null */
  image: string | null;
  imageRatio?: number;
  sections: SummarySection[];
  groups: { label: string; subtotal: number; lines: DesignPdfLine[] }[];
  total: number;
  priceSource: string;
  notes: string[];
  link: string;
}

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const lh = (pt: number) => pt * 0.3528 * 1.35;

function font(doc: jsPDF, size: number, color: RGB, style: "normal" | "bold" = "normal") {
  doc.setFont("helvetica", style);
  doc.setFontSize(size);
  doc.setTextColor(...color);
}

function wrap(doc: jsPDF, text: string, width: number): string[] {
  return doc.splitTextToSize(pdfText(text), width) as string[];
}

export function generateDesignPdf(input: DesignPdfInput): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "letter" });
  let page = 1;
  const footer = () => {
    font(doc, 8, MUTED);
    doc.text(pdfText(`${input.name} | Storage Network`), M, H - 9);
    doc.text(String(page), W - M, H - 9, { align: "right" });
  };
  const newPage = () => {
    footer();
    doc.addPage();
    page += 1;
    doc.setFillColor(...PAPER);
    doc.rect(0, 0, W, H, "F");
    return 22;
  };

  // ── Cover ──────────────────────────────────────────────────────────────
  doc.setFillColor(...TAN);
  doc.rect(0, 0, W, 92, "F");
  font(doc, 10, BODY, "bold");
  doc.text("STORAGE NETWORK", M, 20);
  font(doc, 28, INK, "bold");
  const title = wrap(doc, input.name, CW);
  doc.text(title, M, 38);
  let y = 38 + title.length * lh(28);
  font(doc, 13, BODY);
  doc.text(pdfText(input.headline), M, y + 2);
  font(doc, 10, BODY);
  doc.text(pdfText(`Materials ${money(input.total)} before tax`), M, y + 10);

  y = 104;
  if (input.image) {
    const ratio = input.imageRatio ?? 0.62;
    const h = Math.min(CW * ratio, 130);
    const w = h / ratio;
    doc.addImage(input.image, input.image.startsWith("data:image/png") ? "PNG" : "JPEG", M + (CW - w) / 2, y, w, h);
    y += h + 8;
  }
  font(doc, 9, MUTED);
  const linkLines = wrap(doc, `See it in 3D: ${input.link}`, CW);
  doc.text(linkLines, M, Math.min(y, BOTTOM - 20));
  font(doc, 8, MUTED);
  doc.text(
    wrap(doc, "This is a design summary and materials list, not construction drawings. Check your local building rules before you build.", CW),
    M,
    BOTTOM - 6,
  );

  // ── Design ─────────────────────────────────────────────────────────────
  y = newPage();
  font(doc, 18, INK, "bold");
  doc.text("Your design", M, y);
  y += 10;
  const labelW = 52;
  for (const s of input.sections) {
    if (y > BOTTOM - 24) y = newPage();
    font(doc, 12, BLUE, "bold");
    doc.text(pdfText(s.title), M, y);
    y += 2.5;
    doc.setDrawColor(...LINE);
    doc.line(M, y, W - M, y);
    y += 5;
    for (const r of s.rows) {
      font(doc, 9.5, BODY);
      const v = wrap(doc, r.value, CW - labelW);
      const h = v.length * lh(9.5) + 1.6;
      if (y + h > BOTTOM) y = newPage();
      font(doc, 9.5, MUTED);
      doc.text(wrap(doc, r.label, labelW - 4), M, y);
      font(doc, 9.5, INK);
      doc.text(v, M + labelW, y);
      y += h;
    }
    y += 5;
  }

  // ── Materials ──────────────────────────────────────────────────────────
  y = newPage();
  font(doc, 18, INK, "bold");
  doc.text("Materials", M, y);
  font(doc, 18, INK, "bold");
  doc.text(money(input.total), W - M, y, { align: "right" });
  y += 6;
  font(doc, 8.5, MUTED);
  const src = wrap(doc, `${input.priceSource}. Before tax and delivery.`, CW);
  doc.text(src, M, y);
  y += src.length * lh(8.5) + 5;
  for (const g of input.groups) {
    if (y > BOTTOM - 20) y = newPage();
    font(doc, 11, INK, "bold");
    doc.text(pdfText(g.label), M, y);
    if (g.subtotal > 0) doc.text(money(g.subtotal), W - M, y, { align: "right" });
    y += 2.5;
    doc.setDrawColor(...LINE);
    doc.line(M, y, W - M, y);
    y += 4.5;
    for (const l of g.lines) {
      font(doc, 9.5, INK);
      const main = wrap(doc, `${l.qty.toLocaleString("en-US")}  ${l.label}`, CW - 34);
      font(doc, 8, MUTED);
      const det = l.detail ? wrap(doc, l.detail, CW - 34) : [];
      const h = main.length * lh(9.5) + det.length * lh(8) + 1.8;
      if (y + h > BOTTOM) y = newPage();
      doc.setDrawColor(...MUTED);
      doc.rect(M, y - 2.8, 3, 3);
      font(doc, 9.5, INK);
      doc.text(main, M + 6, y);
      doc.text(l.total !== undefined ? money(l.total) : "-", W - M, y, { align: "right" });
      if (det.length) {
        font(doc, 8, MUTED);
        doc.text(det, M + 6, y + main.length * lh(9.5));
      }
      y += h;
    }
    y += 4;
  }
  if (input.notes.length) {
    if (y > BOTTOM - 24) y = newPage();
    font(doc, 11, INK, "bold");
    doc.text("Notes", M, y);
    y += 5;
    for (const n of input.notes) {
      font(doc, 8.5, BODY);
      const t = wrap(doc, n, CW);
      if (y + t.length * lh(8.5) > BOTTOM) y = newPage();
      doc.text(t, M, y);
      y += t.length * lh(8.5) + 2;
    }
  }
  footer();
  return doc;
}
