// A QR code's dark squares, and drawing them into a jsPDF page as vector boxes
// (sharp at any print size, no image to embed).
import qrcode from "qr.js";
import type { jsPDF } from "jspdf";

/** Rows of dark (true) and light modules, without the quiet zone */
export function qrModules(text: string): boolean[][] {
  return qrcode(text, { errorCorrectLevel: qrcode.ErrorCorrectLevel.M }).modules;
}

/** Draws the code `size` mm square at (x, y), the top-left corner; leave a 4-module margin around it */
export function drawQr(doc: jsPDF, text: string, x: number, y: number, size: number) {
  const rows = qrModules(text);
  const cell = size / rows.length;
  doc.setFillColor(0, 0, 0);
  rows.forEach((row, r) => {
    // One box per run of dark modules, so the PDF stays small
    let c = 0;
    while (c < row.length) {
      if (!row[c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < row.length && row[c]) c++;
      doc.rect(x + start * cell, y + r * cell, (c - start) * cell, cell, "F");
    }
  });
}
